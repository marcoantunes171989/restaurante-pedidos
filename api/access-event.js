// ------------------------------------------------------------
//  GET  /api/access-event — ex-/api/session-meta: IP do cliente
//       (headers Vercel/proxy) e localização aproximada. Sem
//       secrets, sem autenticação — só metadados de rede.
//  POST /api/access-event — registra eventos de acesso que
//       ocorrem ANTES da autenticação (ex.: LOGIN_DENIED), usando
//       service role no servidor.
//  POST /api/access-event?scope=qz-sign { toSign } — assina o resumo
//       SHA-256 que o QZ Tray pede, com a chave privada do certificado
//       deste site (env QZ_PRIVATE_KEY_PEM). Só para usuário logado e
//       ativo (Authorization: Bearer <token>). Com isso o QZ Tray imprime
//       sem abrir o diálogo manual "Action Required" a cada impressão:
//       o site passa a ser assinado/confiável e nenhum segredo vai ao
//       navegador (lá só fica a chave pública).
//  As três rotas ficam no mesmo arquivo para caber no limite de
//  funções serverless do plano Vercel (Hobby: no máximo 12).
// ------------------------------------------------------------
import forge from "node-forge";

// ── utilitários ──────────────────────────────────────────────

const lerEnv = (...nomes) => nomes.map((n) => process.env[n]).find(Boolean) || "";
const supabaseUrl = () => lerEnv("SUPABASE_URL", "VITE_SUPABASE_URL");
const serviceKey = () => lerEnv("SUPABASE_SERVICE_ROLE_KEY");

// Toda resposta é JSON e não pode ficar em cache.
const CABECALHOS_DA_RESPOSTA = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function responder(res, status, corpo) {
  Object.assign(res, { statusCode: status });
  for (const [nome, valor] of Object.entries(CABECALHOS_DA_RESPOSTA)) res.setHeader(nome, valor);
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

// IP do cliente, na ordem: x-forwarded-for, x-real-ip, x-vercel-forwarded-for e, por
// fim, o endereço do próprio socket.
function obterIpDaRequisicao(req) {
  const encaminhado = req.headers["x-forwarded-for"];
  if (typeof encaminhado === "string" && encaminhado.trim()) return primeiroDaLista(encaminhado);
  if (Array.isArray(encaminhado) && encaminhado[0]) return primeiroDaLista(encaminhado[0]);
  const ipReal = req.headers["x-real-ip"];
  if (ipReal) return String(ipReal).trim();
  const ipVercel = header(req, "x-vercel-forwarded-for");
  if (ipVercel) return primeiroDaLista(ipVercel);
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
// Valor que a edge manda quando não consegue identificar o país.
const PAIS_DESCONHECIDO = "XX";

// Geo imediato dos headers da edge (Vercel / Cloudflare).
function geoFromEdgeHeaders(req) {
  const cidade = primeiroHeader(req, ["x-vercel-ip-city", "cf-ipcity"]);
  const regiao = primeiroHeader(req, ["x-vercel-ip-country-region", "cf-region", "cf-region-code"]);
  const pais = primeiroHeader(req, ["x-vercel-ip-country", "cf-ipcountry"]);
  if (!cidade && !regiao && !pais) return {};
  return {
    city: cidade || null,
    region: regiao || null,
    country: pais && pais !== PAIS_DESCONHECIDO ? pais : null,
  };
}

const PRAZO_GEO_MS = 1600;

// GET com prazo curto; qualquer falha (rede, status, JSON) devolve null.
async function fetchJson(url, prazoMs = PRAZO_GEO_MS) {
  const controle = typeof AbortController !== "undefined" ? new AbortController() : null;
  const relogio = controle ? setTimeout(() => controle.abort(), prazoMs) : null;
  try {
    const resposta = await fetch(url, { signal: controle?.signal, headers: { accept: "application/json" } });
    return resposta.ok ? await resposta.json() : null;
  } catch {
    return null;
  } finally {
    if (relogio) clearTimeout(relogio);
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
  const semLocalizacao = {};
  if (isPrivateIp(ip)) return semLocalizacao;
  for (const provedor of PROVEDORES_GEO) {
    const resposta = await fetchJson(provedor.url(ip));
    const local = provedor.ler(resposta);
    if (local) return local;
  }
  return semLocalizacao;
}

async function handleSessionMeta(req, res) {
  const edge = geoFromEdgeHeaders(req);
  const ip = obterIpDaRequisicao(req);
  const consultado = !edge.city && !edge.region ? await geoFromIp(ip) : {};
  const region = edge.region || consultado.region || null;
  const city = edge.city || consultado.city || null;
  const country = edge.country || consultado.country || null;
  return responder(res, 200, { ip: ip || null, city, region, state: region, country });
}

// ── POST: evento de acesso pré-login ─────────────────────────

const cabecalhosDeServico = (chave) => ({ apikey: chave, authorization: `Bearer ${chave}` });

async function restInsert(tabela, linha) {
  const chave = serviceKey();
  const url = supabaseUrl();
  if (!url || !chave) return { ok: false, error: "missing_config" };
  const cabecalhos = { ...cabecalhosDeServico(chave), "content-type": "application/json", prefer: "return=minimal" };
  const resposta = await fetch(`${url}/rest/v1/${tabela}`, { method: "POST", headers: cabecalhos, body: JSON.stringify(linha) });
  if (resposta.ok) return { ok: true };
  const detalhe = await resposta.text().catch(() => "");
  // O detalhe do banco fica só no log do servidor: a rota é aberta a quem não fez login.
  console.error(`[access-event] insert ${resposta.status}:`, detalhe.slice(0, 300));
  return { ok: false, error: "insert_failed" };
}

// Apenas eventos pré-auth são aceitos neste endpoint.
const EVENTOS_PERMITIDOS = new Set(["LOGIN_DENIED"]);

// Rota sem login: tudo o que vem de fora tem tamanho máximo e só as chaves conhecidas entram.
// `loja_id` fica sempre nulo: quem chama não escolhe a empresa em cuja auditoria o registro aparece.
function montarEvento(body, eventType, ip) {
  const dispositivo = body.metadata;
  const metadata = {
    os: texto(dispositivo?.os, 80),
    browser: texto(dispositivo?.browser, 80),
    deviceType: texto(dispositivo?.deviceType, 40),
    email: texto(body.email, 120)?.toLowerCase() || null,
    ip: texto(ip, 64),
    user_agent: texto(body.userAgent, 500),
  };
  const vinculosVazios = { session_id: null, user_id: null, loja_id: null };
  return {
    ...vinculosVazios,
    event_type: eventType,
    route: texto(body.route, 200) || "/login",
    description: texto(body.description, 300) || "Tentativa de login negada",
    metadata,
  };
}

async function handleAccessEvent(req, res) {
  const corpo = lerCorpo(req);
  const eventType = String(corpo.eventType || "").trim().toUpperCase();
  if (eventType === "") return responder(res, 400, { error: "event_type_required" });
  if (!EVENTOS_PERMITIDOS.has(eventType)) return responder(res, 403, { error: "event_not_allowed" });

  const evento = montarEvento(corpo, eventType, obterIpDaRequisicao(req));
  const gravacao = await restInsert("tab_access_events", evento);
  // A tabela pode não existir ainda neste ambiente; o login não pode quebrar por isso.
  return gravacao.ok
    ? responder(res, 200, { ok: true })
    : responder(res, 200, { ok: false, skipped: true, error: gravacao.error });
}

// ── POST ?scope=qz-sign ──────────────────────────────────────

// Chave privada do QZ em PEM, ou "" se a variável não parece uma chave. Se vier com
// "\n" escapado (CLI ou valor de linha única na Vercel), as quebras reais são refeitas.
function chavePrivadaQzPem() {
  const bruto = process.env.QZ_PRIVATE_KEY_PEM || "";
  return bruto.includes("-----BEGIN") ? bruto.replace(/\\n/g, "\n") : "";
}

// No ilike, "_" e "%" são curingas: sem o escape, um e-mail parecido casaria com o de outra pessoa.
const escaparIlike = (valor) => valor.replace(/[\\%_*]/g, "\\$&");

/** true somente para o token de um usuário que existe no cadastro e não está inativo. */
async function usuarioAtivo(req) {
  const cabecalho = req.headers.authorization || "";
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
  const url = supabaseUrl();
  const chave = serviceKey();
  if (!token || !url || !chave) return false;

  const sessao = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: chave, authorization: `Bearer ${token}` },
  });
  if (!sessao.ok) return false;
  const email = String((await sessao.json())?.email || "").trim().toLowerCase();
  if (!email) return false;

  const filtroEmail = encodeURIComponent(escaparIlike(email));
  const cadastro = await fetch(
    `${url}/rest/v1/tab_usuarios?email=ilike.${filtroEmail}&select=ativo&limit=1`,
    { headers: cabecalhosDeServico(chave) },
  );
  if (!cadastro.ok) return false;
  const operador = (await cadastro.json())?.[0];
  return !!operador && operador.ativo !== false;
}

const SHA256_HEXADECIMAL = /^[0-9a-f]{64}$/i;

async function assinarRequisicaoQz(req, res) {
  const logado = await usuarioAtivo(req).catch(() => false);
  if (!logado) return responder(res, 401, { error: "login_required" });

  const { toSign: pedido } = lerCorpo(req);
  const toSign = typeof pedido === "string" ? pedido : "";
  if (toSign === "") return responder(res, 400, { error: "to_sign_required" });
  // O QZ Tray sempre manda o SHA-256 do pedido em hexadecimal; nada além disso é assinado.
  if (!SHA256_HEXADECIMAL.test(toSign)) return responder(res, 400, { error: "to_sign_invalid" });

  const conteudoPem = chavePrivadaQzPem();
  if (conteudoPem === "") return responder(res, 503, { error: "qz_private_key_not_configured" });
  try {
    const chavePrivada = forge.pki.privateKeyFromPem(conteudoPem);
    const resumo = forge.md.sha512.create();
    resumo.update(toSign, "utf8");
    const signature = forge.util.encode64(chavePrivada.sign(resumo));
    return responder(res, 200, { signature });
  } catch (erro) {
    console.error("[access-event] qz-sign:", erro?.message || erro);
    return responder(res, 500, { error: "sign_failed" });
  }
}

// ── entrada ──────────────────────────────────────────────────
export default async function handler(requisicao, resposta) {
  if (requisicao.method === "GET") return handleSessionMeta(requisicao, resposta);
  if (requisicao.method !== "POST") return responder(resposta, 405, { error: "method_not_allowed" });
  const assinatura = requisicao.query?.scope === "qz-sign";
  return assinatura ? assinarRequisicaoQz(requisicao, resposta) : handleAccessEvent(requisicao, resposta);
}
