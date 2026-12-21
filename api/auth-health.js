// ════════════════════════════════════════════════════════════
//  Vercel Serverless Function: /api/auth-health  (fase 7.2.3, §24)
//  Diagnóstico de saúde da autenticação — SOMENTE booleanos.
//  Protegido: exige JWT de usuário ativo com acesso "admin" (ou super).
//
//  NUNCA retorna: service role key, tokens, usuários, hash, dados pessoais.
//  Retorna apenas:
//    { serviceRoleConfigured, serviceRoleFormat, adminApiReachable,
//      databaseRpcReachable, status }
// ════════════════════════════════════════════════════════════

// Primeira variável de ambiente preenchida (ou texto vazio).
const lerEnv = (...nomes) => nomes.map((n) => process.env[n]).find(Boolean) || "";

const supabaseUrl = () => lerEnv("SUPABASE_URL", "VITE_SUPABASE_URL");
const anonKey = () => lerEnv("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY");
const serviceKey = () => lerEnv("SUPABASE_SERVICE_ROLE_KEY");

// Respostas sempre em JSON e sem cache.
const CABECALHOS_DA_RESPOSTA = [
  ["Content-Type", "application/json; charset=utf-8"],
  ["Cache-Control", "no-store"],
];

function responder(res, status, corpo) {
  res.statusCode = status;
  CABECALHOS_DA_RESPOSTA.forEach(([nome, valor]) => res.setHeader(nome, valor));
  res.end(JSON.stringify(corpo));
}

// Classifica o FORMATO da chave sem revelar o valor.
function serviceRoleFormat() {
  const chave = serviceKey();
  if (!chave) return "ausente";
  if (chave.startsWith("sb_secret_")) return "sb_secret";
  return chave.split(".").length === 3 ? "legacy_jwt" : "desconhecido";
}

const PERFIS_ADMIN = new Set([
  "admin", "administrador", "admin geral", "administrador geral",
  "gestor", "gerente",
]);
const ehPerfilAdmin = (perfil) => PERFIS_ADMIN.has(String(perfil || "").trim().toLowerCase());

function tokenDoBearer(req) {
  const auth = req.headers.authorization || req.headers.Authorization || "";
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
}

// No ilike, "_" e "%" são curingas: sem o escape, um e-mail parecido casaria com o de outra pessoa.
const escaparIlike = (texto) => texto.replace(/[\\%_*]/g, "\\$&");

// GET que devolve o JSON, ou null se o Supabase não respondeu 2xx.
async function lerJson(enderecoRequisicao, headers) {
  const resposta = await fetch(enderecoRequisicao, { headers });
  return resposta.ok ? resposta.json() : null;
}

// O usuário do cadastro pode administrar? Só lê flags de acesso (nada sensível).
function podeAdministrar(linha) {
  if (!linha || linha.ativo === false) return false;
  const ids = Array.isArray(linha.ids_acesso) ? linha.ids_acesso : [];
  return !!linha.super_admin || ids.includes("admin") || ehPerfilAdmin(linha.perfil);
}

async function operadorAdmin(req) {
  const token = tokenDoBearer(req);
  // O apikey só precisa ser válido (quem identifica o usuário é o Bearer); a chave de
  // serviço evita depender da chave anônima no ambiente da função.
  const enderecoSupabase = supabaseUrl();
  const apikey = serviceKey() || anonKey();
  if (!token || !apikey || !enderecoSupabase) return false;
  try {
    const sessao = await lerJson(`${enderecoSupabase}/auth/v1/user`, { apikey, authorization: `Bearer ${token}` });
    if (!sessao) return false;
    const email = String(sessao?.email || "").trim().toLowerCase();
    if (!email) return false;
    const filtroEmail = `email=ilike.${encodeURIComponent(escaparIlike(email))}`;
    const chave = serviceKey();
    const cadastro = await lerJson(
      `${enderecoSupabase}/rest/v1/tab_usuarios?${filtroEmail}&select=ativo,super_admin,ids_acesso,perfil&limit=1`,
      { apikey: chave, authorization: `Bearer ${chave}`, accept: "application/json" },
    );
    if (!cadastro) return false;
    return podeAdministrar(Array.isArray(cadastro) ? cadastro[0] : null);
  } catch {
    return false;
  }
}

// Executa a sonda e responde só true/false (qualquer erro de rede conta como false).
async function sondar(sonda) {
  try {
    return await sonda();
  } catch {
    return false;
  }
}

function adminApiReachable() {
  const enderecoSupabase = supabaseUrl();
  const chave = serviceKey();
  if (!chave || !enderecoSupabase) return false;
  return sondar(async () => {
    const resposta = await fetch(`${enderecoSupabase}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: chave, authorization: `Bearer ${chave}` },
    });
    return resposta.ok; // 401/403 (chave inválida) → false
  });
}

function databaseRpcReachable() {
  // Chama app_validar_login com uma credencial que não existe: a RPC está alcançável se
  // o HTTP vier ok (com {ok:false}). Se crypt ou search_path estiverem quebrados, dá 500.
  const chave = serviceKey() || anonKey();
  const enderecoSupabase = supabaseUrl();
  if (!enderecoSupabase || !chave) return false;
  const credencialInexistente = { p_email: "health-check@invalido.local", p_senha: "x-health-check-x" };
  const cabecalhosDaSonda = {
    apikey: chave,
    authorization: `Bearer ${chave}`,
    "content-type": "application/json",
    accept: "application/json",
  };
  return sondar(async () => {
    const resposta = await fetch(`${enderecoSupabase}/rest/v1/rpc/app_validar_login`, {
      method: "POST",
      headers: cabecalhosDaSonda,
      body: JSON.stringify(credencialInexistente),
    });
    return resposta.ok;
  });
}

function responderPreflight(res) {
  Object.assign(res, { statusCode: 204 });
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  return res.end();
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return responderPreflight(res);
  if (!(await operadorAdmin(req))) {
    return responder(res, 401, { error: "Acesso restrito a administradores." });
  }

  const serviceRoleConfigured = !!serviceKey();
  const [adminApi, dbRpc] = await Promise.all([adminApiReachable(), databaseRpcReachable()]);
  const tudoOk = serviceRoleConfigured && adminApi && dbRpc;

  return responder(res, 200, {
    serviceRoleConfigured,
    serviceRoleFormat: serviceRoleFormat(),
    adminApiReachable: adminApi,
    databaseRpcReachable: dbRpc,
    status: tudoOk ? "healthy" : "degraded",
  });
}
