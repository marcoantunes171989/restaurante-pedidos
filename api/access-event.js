// ════════════════════════════════════════════════════════════
//  GET  /api/access-event — ex-/api/session-meta: IP do cliente
//       (headers Vercel/proxy) e localização aproximada. Sem
//       secrets, sem autenticação — só metadados de rede.
//  POST /api/access-event — registra eventos de acesso que
//       ocorrem ANTES da autenticação (ex.: LOGIN_DENIED), usando
//       service role no servidor.
//  POST /api/access-event?scope=qz-sign { toSign } — assina a string
//       que o QZ Tray pede, com a chave privada do certificado deste
//       site (env QZ_PRIVATE_KEY_PEM). É o que permite o QZ Tray
//       imprimir sem o diálogo manual "Action Required" em toda
//       impressão (site assinado/confiável, sem segredo nenhum no
//       navegador — só a chave pública, que é pública mesmo).
//  Três rotas, mesmo arquivo: consolidado para caber no limite
//  de Serverless Functions do plano Vercel (Hobby, máx. 12).
// ════════════════════════════════════════════════════════════

import forge from "node-forge";

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function header(req, name) {
  const v = req.headers[name];
  if (v == null || v === "") return null;
  const raw = Array.isArray(v) ? String(v[0]) : String(v);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function supabaseUrl() {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
}

function serviceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

function ipFromReq(req) {
  const xf = req.headers["x-forwarded-for"];
  if (typeof xf === "string" && xf.trim()) return xf.split(",")[0].trim();
  if (Array.isArray(xf) && xf[0]) return String(xf[0]).split(",")[0].trim();
  const real = req.headers["x-real-ip"];
  if (real) return String(real).trim();
  const vercel = header(req, "x-vercel-forwarded-for");
  if (vercel) return vercel.split(",")[0].trim();
  return req.socket?.remoteAddress || null;
}

function isPrivateIp(ip) {
  if (!ip) return true;
  const s = String(ip).replace(/^::ffff:/, "");
  if (s === "127.0.0.1" || s === "::1") return true;
  if (s.startsWith("10.") || s.startsWith("192.168.") || s.startsWith("169.254.")) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(s)) return true;
  return false;
}

/** Geo imediato dos headers da edge (Vercel / Cloudflare). */
function geoFromEdgeHeaders(req) {
  const city =
    header(req, "x-vercel-ip-city") ||
    header(req, "cf-ipcity") ||
    null;
  const region =
    header(req, "x-vercel-ip-country-region") ||
    header(req, "cf-region") ||
    header(req, "cf-region-code") ||
    null;
  const country =
    header(req, "x-vercel-ip-country") ||
    header(req, "cf-ipcountry") ||
    null;
  if (!city && !region && !country) return {};
  return {
    city: city || null,
    region: region || null,
    country: country && country !== "XX" ? country : null,
  };
}

async function fetchJson(url, ms = 1600) {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
  try {
    const r = await fetch(url, {
      signal: ctrl?.signal,
      headers: { accept: "application/json" },
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function geoFromIp(ip) {
  if (isPrivateIp(ip)) return {};

  // 1) ipapi.co
  const a = await fetchJson(`https://ipapi.co/${encodeURIComponent(ip)}/json/`);
  if (a && !a.error && (a.city || a.region || a.country_name || a.country)) {
    return {
      city: a.city || null,
      region: a.region || a.region_code || null,
      country: a.country_name || a.country || null,
    };
  }

  // 2) ipwho.is (fallback)
  const b = await fetchJson(`https://ipwho.is/${encodeURIComponent(ip)}`);
  if (b && b.success !== false && (b.city || b.region || b.country)) {
    return {
      city: b.city || null,
      region: b.region || b.region_code || null,
      country: b.country || null,
    };
  }

  return {};
}

async function handleSessionMeta(req, res) {
  const ip = ipFromReq(req);
  const edge = geoFromEdgeHeaders(req);
  const needLookup = !edge.city && !edge.region;
  const lookup = needLookup ? await geoFromIp(ip) : {};
  const city = edge.city || lookup.city || null;
  const region = edge.region || lookup.region || null;
  const country = edge.country || lookup.country || null;
  return json(res, 200, {
    ip: ip || null,
    city,
    region,
    state: region,
    country,
  });
}

async function restInsert(table, row) {
  const url = supabaseUrl();
  const key = serviceKey();
  if (!url || !key) return { ok: false, error: "missing_config" };
  const r = await fetch(`${url}/rest/v1/${table}`, {
    method: "POST",
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      prefer: "return=minimal",
    },
    body: JSON.stringify(row),
  });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    return { ok: false, error: text || `http_${r.status}` };
  }
  return { ok: true };
}

async function handleAccessEvent(req, res) {
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const eventType = String(body.eventType || "").trim().toUpperCase();
  if (!eventType) return json(res, 400, { error: "event_type_required" });

  // Apenas eventos pré-auth permitidos neste endpoint
  const allowed = new Set(["LOGIN_DENIED"]);
  if (!allowed.has(eventType)) return json(res, 403, { error: "event_not_allowed" });

  const ip = ipFromReq(req);
  const row = {
    session_id: null,
    user_id: null,
    // Rota sem login: quem chama não escolhe a empresa em cuja auditoria o registro aparece.
    loja_id: null,
    event_type: eventType,
    route: body.route || "/login",
    description: body.description || "Tentativa de login negada",
    metadata: {
      ...(body.metadata || {}),
      email: body.email ? String(body.email).toLowerCase().slice(0, 120) : null,
      ip: ip || null,
      user_agent: body.userAgent ? String(body.userAgent).slice(0, 500) : null,
    },
  };

  const result = await restInsert("tab_access_events", row);
  if (!result.ok) {
    // Tabela pode ainda não existir no ambiente — não quebra o login
    return json(res, 200, { ok: false, skipped: true, error: result.error });
  }
  return json(res, 200, { ok: true });
}

function qzPrivateKeyPem() {
  const raw = process.env.QZ_PRIVATE_KEY_PEM || "";
  // Na Vercel, colar a chave com quebras de linha reais funciona; se vier
  // com "\n" escapado (ex.: CLI/um único valor de linha), desfaz aqui.
  return raw.includes("-----BEGIN") ? raw.replace(/\\n/g, "\n") : "";
}

async function handleQzSign(req, res) {
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};
  const toSign = typeof body.toSign === "string" ? body.toSign : "";
  if (!toSign) return json(res, 400, { error: "to_sign_required" });

  const pem = qzPrivateKeyPem();
  if (!pem) return json(res, 503, { error: "qz_private_key_not_configured" });

  try {
    const privateKey = forge.pki.privateKeyFromPem(pem);
    const md = forge.md.sha512.create();
    md.update(toSign, "utf8");
    const signature = forge.util.encode64(privateKey.sign(md));
    return json(res, 200, { signature });
  } catch (e) {
    return json(res, 500, { error: e?.message || "sign_failed" });
  }
}

export default async function handler(req, res) {
  if (req.method === "GET") return handleSessionMeta(req, res);
  if (req.method === "POST") {
    if (req.query?.scope === "qz-sign") return handleQzSign(req, res);
    return handleAccessEvent(req, res);
  }
  return json(res, 405, { error: "method_not_allowed" });
}
