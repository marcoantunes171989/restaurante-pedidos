// ════════════════════════════════════════════════════════════
//  GET  /api/access-event — ex-/api/session-meta: IP do cliente
//       (headers Vercel/proxy) e localização aproximada. Sem
//       secrets, sem autenticação — só metadados de rede.
//  POST /api/access-event — registra eventos de acesso que
//       ocorrem ANTES da autenticação (ex.: LOGIN_DENIED), usando
//       service role no servidor.
//  POST /api/access-event?scope=qz-sign { toSign } — assina o resumo
//       SHA-256 que o QZ Tray pede, com a chave privada do certificado
//       deste site (env QZ_PRIVATE_KEY_PEM). Só para usuário logado e
//       ativo (Authorization: Bearer <token>). É o que permite o QZ Tray
//       imprimir sem o diálogo manual "Action Required" em toda
//       impressão (site assinado/confiável, sem segredo nenhum no
//       navegador — só a chave pública, que é pública mesmo).
//  Três rotas, mesmo arquivo: consolidado para caber no limite
//  de Serverless Functions do plano Vercel (Hobby, máx. 12).
// ════════════════════════════════════════════════════════════

import forge from "node-forge";

// ── utilitários ──────────────────────────────────────────────

const lerEnv = (...nomes) => nomes.map((n) => process.env[n]).find(Boolean) || "";
const supabaseUrl = () => lerEnv("SUPABASE_URL", "VITE_SUPABASE_URL");
const serviceKey = () => lerEnv("SUPABASE_SERVICE_ROLE_KEY");

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(corpo));
}

// Corpo da requisição como objeto: aceita objeto já lido ou texto JSON; o resto vira {}.
function lerCorpo(req) {
  let corpo = req.body;
  if (typeof corpo === "string") {
    try { corpo = JSON.parse(corpo); } catch { corpo = {}; }
  }
  return corpo || {};
}

// Texto limitado a `max` caracteres; vazio ou ausente vira null.
const texto = (valor, max) => (valor == null ? null : String(valor).slice(0, max) || null);

// Primeiro item de uma lista separada por vírgula (cadeia de proxies).
const primeiroDaLista = (valor) => String(valor).split(",")[0].trim();

// Valor de um cabeçalho (decodificado quando tem %xx); null se ausente ou vazio.
function header(req, nome) {
  const bruto = req.headers[nome];
  if (bruto == null || bruto === "") return null;
  const valor = Array.isArray(bruto) ? String(bruto[0]) : String(bruto);
  try {
    return decodeURIComponent(valor);
  } catch {
    return valor;
  }
}

// ── IP e localização ─────────────────────────────────────────

function ipFromReq(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return primeiroDaLista(xff);
  if (Array.isArray(xff) && xff[0]) return primeiroDaLista(xff[0]);
  const real = req.headers["x-real-ip"];
  if (real) return String(real).trim();
  const vercel = header(req, "x-vercel-forwarded-for");
  if (vercel) return primeiroDaLista(vercel);
  return req.socket?.remoteAddress || null;
}

const FAIXAS_PRIVADAS = [
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
];

function isPrivateIp(ip) {
  if (!ip) return true;
  const alvo = String(ip).replace(/^::ffff:/, "");
  if (alvo === "127.0.0.1" || alvo === "::1") return true;
  return FAIXAS_PRIVADAS.some((faixa) => faixa.test(alvo));
}

// Primeiro cabeçalho preenchido entre os nomes dados.
const primeiroHeader = (req, nomes) => nomes.map((n) => header(req, n)).find(Boolean) || null;

/** Geo imediato dos headers da edge (Vercel / Cloudflare). */
function geoFromEdgeHeaders(req) {
  const city = primeiroHeader(req, ["x-vercel-ip-city", "cf-ipcity"]);
  const region = primeiroHeader(req, ["x-vercel-ip-country-region", "cf-region", "cf-region-code"]);
  const country = primeiroHeader(req, ["x-vercel-ip-country", "cf-ipcountry"]);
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
    const r = await fetch(url, { signal: ctrl?.signal, headers: { accept: "application/json" } });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Provedores de geolocalização por IP, na ordem de tentativa. `ler` devolve o local
// ou null quando a resposta não serve.
const PROVEDORES_GEO = [
  {
    url: (ip) => `https://ipapi.co/${encodeURIComponent(ip)}/json/`,
    ler: (d) => (d && !d.error && (d.city || d.region || d.country_name || d.country)
      ? { city: d.city || null, region: d.region || d.region_code || null, country: d.country_name || d.country || null }
      : null),
  },
  {
    url: (ip) => `https://ipwho.is/${encodeURIComponent(ip)}`,
    ler: (d) => (d && d.success !== false && (d.city || d.region || d.country)
      ? { city: d.city || null, region: d.region || d.region_code || null, country: d.country || null }
      : null),
  },
];

async function geoFromIp(ip) {
  if (isPrivateIp(ip)) return {};
  for (const provedor of PROVEDORES_GEO) {
    const local = provedor.ler(await fetchJson(provedor.url(ip)));
    if (local) return local;
  }
  return {};
}

async function handleSessionMeta(req, res) {
  const ip = ipFromReq(req);
  const edge = geoFromEdgeHeaders(req);
  const precisaConsultar = !edge.city && !edge.region;
  const consultado = precisaConsultar ? await geoFromIp(ip) : {};
  const region = edge.region || consultado.region || null;
  return responder(res, 200, {
    ip: ip || null,
    city: edge.city || consultado.city || null,
    region,
    state: region,
    country: edge.country || consultado.country || null,
  });
}

// ── POST: evento de acesso pré-login ─────────────────────────

async function restInsert(tabela, linha) {
  const url = supabaseUrl();
  const chave = serviceKey();
  if (!url || !chave) return { ok: false, error: "missing_config" };
  const r = await fetch(`${url}/rest/v1/${tabela}`, {
    method: "POST",
    headers: {
      apikey: chave,
      authorization: `Bearer ${chave}`,
      "content-type": "application/json",
      prefer: "return=minimal",
    },
    body: JSON.stringify(linha),
  });
  if (r.ok) return { ok: true };
  const detalhe = await r.text().catch(() => "");
  // O detalhe do banco fica só no log do servidor: a rota é aberta a quem não fez login.
  console.error(`[access-event] insert ${r.status}:`, detalhe.slice(0, 300));
  return { ok: false, error: "insert_failed" };
}

// Apenas eventos pré-auth são aceitos neste endpoint.
const EVENTOS_PERMITIDOS = new Set(["LOGIN_DENIED"]);

// Rota sem login: tudo o que vem de fora tem tamanho máximo e só as chaves conhecidas entram.
// `loja_id` fica sempre nulo: quem chama não escolhe a empresa em cuja auditoria o registro aparece.
function montarEvento(body, eventType, ip) {
  return {
    session_id: null,
    user_id: null,
    loja_id: null,
    event_type: eventType,
    route: texto(body.route, 200) || "/login",
    description: texto(body.description, 300) || "Tentativa de login negada",
    metadata: {
      os: texto(body.metadata?.os, 80),
      browser: texto(body.metadata?.browser, 80),
      deviceType: texto(body.metadata?.deviceType, 40),
      email: texto(body.email, 120)?.toLowerCase() || null,
      ip: texto(ip, 64),
      user_agent: texto(body.userAgent, 500),
    },
  };
}

async function handleAccessEvent(req, res) {
  const body = lerCorpo(req);
  const eventType = String(body.eventType || "").trim().toUpperCase();
  if (!eventType) return responder(res, 400, { error: "event_type_required" });
  if (!EVENTOS_PERMITIDOS.has(eventType)) return responder(res, 403, { error: "event_not_allowed" });

  const resultado = await restInsert("tab_access_events", montarEvento(body, eventType, ipFromReq(req)));
  // Tabela pode ainda não existir no ambiente — não quebra o login
  if (!resultado.ok) return responder(res, 200, { ok: false, skipped: true, error: resultado.error });
  return responder(res, 200, { ok: true });
}

// ── POST ?scope=qz-sign ──────────────────────────────────────

function qzPrivateKeyPem() {
  const bruto = process.env.QZ_PRIVATE_KEY_PEM || "";
  // Na Vercel, colar a chave com quebras de linha reais funciona; se vier
  // com "\n" escapado (ex.: CLI/um único valor de linha), desfaz aqui.
  return bruto.includes("-----BEGIN") ? bruto.replace(/\\n/g, "\n") : "";
}

// No ilike, "_" e "%" são curingas: sem o escape, um e-mail parecido casaria com o de outra pessoa.
const escaparIlike = (valor) => valor.replace(/[\\%_*]/g, "\\$&");

/** true somente para o token de um usuário que existe no cadastro e não está inativo. */
async function usuarioAtivo(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const url = supabaseUrl();
  const chave = serviceKey();
  if (!token || !url || !chave) return false;

  const respUsuario = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: chave, authorization: `Bearer ${token}` },
  });
  if (!respUsuario.ok) return false;
  const email = String((await respUsuario.json())?.email || "").trim().toLowerCase();
  if (!email) return false;

  const respLinha = await fetch(
    `${url}/rest/v1/tab_usuarios?email=ilike.${encodeURIComponent(escaparIlike(email))}&select=ativo&limit=1`,
    { headers: { apikey: chave, authorization: `Bearer ${chave}` } },
  );
  if (!respLinha.ok) return false;
  const operador = (await respLinha.json())?.[0];
  return !!operador && operador.ativo !== false;
}

async function handleQzSign(req, res) {
  if (!(await usuarioAtivo(req).catch(() => false))) return responder(res, 401, { error: "login_required" });

  const body = lerCorpo(req);
  const toSign = typeof body.toSign === "string" ? body.toSign : "";
  if (!toSign) return responder(res, 400, { error: "to_sign_required" });
  // O QZ Tray sempre manda o SHA-256 do pedido em hexadecimal; nada além disso é assinado.
  if (!/^[0-9a-f]{64}$/i.test(toSign)) return responder(res, 400, { error: "to_sign_invalid" });

  const pem = qzPrivateKeyPem();
  if (!pem) return responder(res, 503, { error: "qz_private_key_not_configured" });

  try {
    const chavePrivada = forge.pki.privateKeyFromPem(pem);
    const resumo = forge.md.sha512.create();
    resumo.update(toSign, "utf8");
    return responder(res, 200, { signature: forge.util.encode64(chavePrivada.sign(resumo)) });
  } catch (e) {
    console.error("[access-event] qz-sign:", e?.message || e);
    return responder(res, 500, { error: "sign_failed" });
  }
}

// ── entrada ──────────────────────────────────────────────────

export default async function handler(req, res) {
  if (req.method === "GET") return handleSessionMeta(req, res);
  if (req.method === "POST") {
    return req.query?.scope === "qz-sign" ? handleQzSign(req, res) : handleAccessEvent(req, res);
  }
  return responder(res, 405, { error: "method_not_allowed" });
}
