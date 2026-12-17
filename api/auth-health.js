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

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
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
async function lerJson(url, headers) {
  const r = await fetch(url, { headers });
  return r.ok ? r.json() : null;
}

// O usuário do cadastro pode administrar? Só lê flags de acesso (nada sensível).
function podeAdministrar(linha) {
  if (!linha || linha.ativo === false) return false;
  const ids = Array.isArray(linha.ids_acesso) ? linha.ids_acesso : [];
  return !!linha.super_admin || ids.includes("admin") || ehPerfilAdmin(linha.perfil);
}

async function operadorAdmin(req) {
  const token = tokenDoBearer(req);
  // apikey só precisa ser válida (o Bearer identifica o usuário) — usa service
  // role para não depender da anon key no runtime da função.
  const apikey = serviceKey() || anonKey();
  const url = supabaseUrl();
  if (!token || !apikey || !url) return false;
  try {
    const usuario = await lerJson(`${url}/auth/v1/user`, { apikey, authorization: `Bearer ${token}` });
    if (!usuario) return false;
    const email = String(usuario?.email || "").trim().toLowerCase();
    if (!email) return false;
    const filtro = `email=ilike.${encodeURIComponent(escaparIlike(email))}`;
    const chave = serviceKey();
    const linhas = await lerJson(
      `${url}/rest/v1/tab_usuarios?${filtro}&select=ativo,super_admin,ids_acesso,perfil&limit=1`,
      { apikey: chave, authorization: `Bearer ${chave}`, accept: "application/json" },
    );
    if (!linhas) return false;
    return podeAdministrar(Array.isArray(linhas) ? linhas[0] : null);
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
  const url = supabaseUrl();
  const chave = serviceKey();
  if (!chave || !url) return false;
  return sondar(async () => {
    const r = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: chave, authorization: `Bearer ${chave}` },
    });
    return r.ok; // 401/403 (chave inválida) → false
  });
}

function databaseRpcReachable() {
  // Chama app_validar_login com credencial inexistente: reachable se HTTP ok
  // (retorna {ok:false}). Se o crypt/search_path estiver quebrado, a RPC dá 500.
  const url = supabaseUrl();
  const chave = serviceKey() || anonKey();
  if (!url || !chave) return false;
  return sondar(async () => {
    const r = await fetch(`${url}/rest/v1/rpc/app_validar_login`, {
      method: "POST",
      headers: {
        apikey: chave,
        authorization: `Bearer ${chave}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ p_email: "health-check@invalido.local", p_senha: "x-health-check-x" }),
    });
    return r.ok;
  });
}

function responderPreflight(res) {
  res.statusCode = 204;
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

  return responder(res, 200, {
    serviceRoleConfigured,
    serviceRoleFormat: serviceRoleFormat(),
    adminApiReachable: adminApi,
    databaseRpcReachable: dbRpc,
    status: serviceRoleConfigured && adminApi && dbRpc ? "healthy" : "degraded",
  });
}
