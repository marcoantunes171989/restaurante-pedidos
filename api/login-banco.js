// ════════════════════════════════════════════════════════════
//  Vercel Serverless Function: /api/login-banco
//  Valida e-mail + senha contra tab_usuarios (fonte da verdade do
//  cadastro no Admin) e alinha o Supabase Auth para o signIn
//  do front funcionar com a mesma senha.
//
//  Fluxo do app:
//    1) POST /api/login-banco { email, senha }
//    2) front chama supabase.auth.signInWithPassword
//
//  Requer SUPABASE_SERVICE_ROLE_KEY na Vercel (Production + Preview).
// ════════════════════════════════════════════════════════════

import { createHash } from "node:crypto";

const SENHA_MIN = 6;
const POR_PAGINA_AUTH = 200;
const MAX_PAGINAS_AUTH = 50;

const lerEnv = (...nomes) => nomes.map((n) => process.env[n]).find(Boolean) || "";
const supabaseUrl = () => lerEnv("SUPABASE_URL", "VITE_SUPABASE_URL");
const serviceKey = () => lerEnv("SUPABASE_SERVICE_ROLE_KEY");

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(corpo));
}

// Respostas de erro fixas (texto e código que o front espera).
const respostaInvalida = (res) =>
  responder(res, 401, { error: "E-mail ou senha incorretos.", code: "INVALID_CREDENTIALS" });

// JSON da resposta, ou null quando vem vazio/inválido.
async function jsonOuNulo(r) {
  try {
    return await r.json();
  } catch {
    return null;
  }
}

const cabecalhosServico = (extra = {}) => ({
  apikey: serviceKey(),
  authorization: `Bearer ${serviceKey()}`,
  ...extra,
});

async function authAdmin(caminho, { method = "GET", body } = {}) {
  const r = await fetch(`${supabaseUrl()}/auth/v1${caminho}`, {
    method,
    headers: cabecalhosServico({ "content-type": "application/json" }),
    body: body ? JSON.stringify(body) : undefined,
  });
  const dados = await jsonOuNulo(r);
  if (!r.ok) {
    const msg = dados?.msg || dados?.error_description || dados?.message || dados?.error || `Auth Admin HTTP ${r.status}`;
    throw Object.assign(new Error(msg), { status: r.status });
  }
  return dados;
}

// Fase 7.2.1: a validação da senha é feita SÓ pela RPC app_validar_login,
// que compara por hash (bcrypt) no servidor. A API nunca lê tab_usuarios.senha
// nem a senha_hash — só recebe o perfil operacional (sem credencial).
async function rpcValidarLogin(email, senha) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/app_validar_login`, {
    method: "POST",
    headers: cabecalhosServico({ "content-type": "application/json", accept: "application/json" }),
    body: JSON.stringify({ p_email: email, p_senha: senha }),
  });
  const dados = await jsonOuNulo(r);
  if (!r.ok) throw new Error((dados && (dados.message || dados.error)) || `RPC HTTP ${r.status}`);
  return dados && typeof dados === "object" ? dados : { ok: false, code: "INVALID_CREDENTIALS" };
}

// ── limite de tentativas (migration 351) ─────────────────────
// O banco conta; aqui só vão os resumos SHA-256, para a tabela não guardar IP nem
// e-mail de quem errou a senha.
const resumo = (valor) => createHash("sha256").update(String(valor)).digest("hex");

function ipDaRequisicao(req) {
  const xff = req.headers["x-forwarded-for"];
  const primeiro = Array.isArray(xff) ? xff[0] : xff;
  const ip = primeiro || req.headers["x-real-ip"] || req.socket?.remoteAddress || "";
  return String(ip).split(",")[0].trim();
}

async function rpcLimite(nome, chaves) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: cabecalhosServico({ "content-type": "application/json" }),
    body: JSON.stringify(chaves),
  });
  if (!r.ok) throw new Error(`${nome} HTTP ${r.status}`);
  return jsonOuNulo(r);
}

// Falha aberta: sem a migration 351 (ou com o banco instável) o login não pode parar.
async function tentativaPermitida(chaves) {
  try {
    return (await rpcLimite("app_login_tentativa", chaves)) !== false;
  } catch (e) {
    console.warn("[login-banco] limite de tentativas indisponível:", e?.message);
    return true;
  }
}

// ── contas do Supabase Auth ──────────────────────────────────

const mesmoEmail = (alvo) => (u) => (u.email || "").toLowerCase() === alvo;

async function encontrarAuthPorEmail(email) {
  const alvo = String(email || "").trim().toLowerCase();
  if (!alvo) return null;
  // Filtro direto (GoTrue); se falhar, pagina a lista inteira.
  try {
    const dados = await authAdmin(`/admin/users?email=${encodeURIComponent(alvo)}`);
    const achado = (dados?.users || (dados?.id ? [dados] : [])).find(mesmoEmail(alvo));
    if (achado) return achado;
  } catch { /* fallback paginado */ }
  for (let pagina = 1; pagina <= MAX_PAGINAS_AUTH; pagina += 1) {
    const dados = await authAdmin(`/admin/users?page=${pagina}&per_page=${POR_PAGINA_AUTH}`);
    const usuarios = dados?.users || [];
    const achado = usuarios.find(mesmoEmail(alvo));
    if (achado) return achado;
    if (usuarios.length < POR_PAGINA_AUTH) return null;
  }
  return null;
}

const JA_EXISTE = /already|registered|exists|duplicate/i;

async function localizarOuCriarAuth(email, senha, meta) {
  const existente = await encontrarAuthPorEmail(email);
  if (existente) return existente;
  try {
    const criado = await authAdmin("/admin/users", {
      method: "POST",
      body: { email, password: senha, email_confirm: true, user_metadata: meta },
    });
    return { id: criado?.id || criado?.user?.id || null, user_metadata: meta };
  } catch (e) {
    if (!JA_EXISTE.test(String(e.message || ""))) throw e;
    // Criada por outra requisição no meio do caminho: usa a que já existe.
    const outra = await encontrarAuthPorEmail(email);
    if (!outra) throw e;
    return outra;
  }
}

// SELF-HEALING FAIL-CLOSED (fase 7.2.3, §3/§6/§7): a sessão do app depende
// do JWT do Supabase Auth. Alinhar o Auth com a senha DIGITADA (nunca lida
// do banco) é OBRIGATÓRIO — se não conseguir, quem chama NÃO retorna ok:true.
//  • Auth ausente        → cria com a senha digitada;
//  • Auth com senha ≠     → atualiza a senha para a digitada;
//  • Auth correto         → confirma metadata.
async function alinharAuth(email, senha, meta) {
  const authUser = await localizarOuCriarAuth(email, senha, meta);
  if (!authUser?.id) throw new Error("Conta Auth não pôde ser criada/localizada.");
  await authAdmin(`/admin/users/${authUser.id}`, {
    method: "PUT",
    body: {
      password: senha,
      email_confirm: true,
      user_metadata: { ...(authUser.user_metadata || {}), ...meta },
    },
  });
  return authUser.id;
}

// Chave service-role inválida vs. falha de sincronização.
const ROLE_INVALIDA = /invalid (jwt|api key|token)|jwt (expired|malformed)|signature|not authorized/i;

function codigoFalhaAuth(erro) {
  const status = erro?.status;
  const invalida = status === 401 || status === 403 || ROLE_INVALIDA.test(String(erro?.message || ""));
  return invalida ? "SERVICE_ROLE_INVALID" : "AUTH_SYNC_FAILED";
}

// ── entrada ──────────────────────────────────────────────────

function responderPreflight(res) {
  res.statusCode = 204;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  return res.end();
}

function lerCorpo(req) {
  let corpo = req.body;
  if (typeof corpo === "string") {
    try { corpo = JSON.parse(corpo); } catch { corpo = {}; }
  }
  return corpo || {};
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return responderPreflight(res);
  if (req.method !== "POST") return responder(res, 405, { error: "Método não permitido." });

  if (!serviceKey() || !supabaseUrl()) {
    return responder(res, 503, {
      error: "Configuração do Supabase ausente na Vercel.",
      code: "SERVICE_ROLE_MISSING",
    });
  }

  const body = lerCorpo(req);
  const email = String(body.email || "").trim().toLowerCase();
  const senha = body.senha != null ? String(body.senha) : "";

  if (!email || !email.includes("@") || !senha) {
    return responder(res, 400, { error: "Informe e-mail e senha.", code: "INVALID_INPUT" });
  }
  if (senha.length < SENHA_MIN) return respostaInvalida(res);

  try {
    const chaves = { p_ip: resumo(ipDaRequisicao(req)), p_email: resumo(email) };
    if (!(await tentativaPermitida(chaves))) {
      res.setHeader("Retry-After", "900");
      return responder(res, 429, { error: "Muitas tentativas. Aguarde 15 minutos e tente de novo.", code: "TOO_MANY_ATTEMPTS" });
    }

    // Validação por hash, server-side (nunca lê a senha armazenada).
    const val = await rpcValidarLogin(email, senha);
    // Senha certa (mesmo de usuário inativo) zera a contagem deste IP + e-mail.
    if (val.ok || val.code === "INACTIVE") await rpcLimite("app_login_acertou", chaves).catch(() => {});
    if (!val.ok) {
      if (val.code === "INACTIVE") {
        return responder(res, 403, {
          error: "Usuário inativo, entre em contato com o administrador do sistema.",
          code: "INACTIVE",
        });
      }
      // Resposta genérica — não revela se o e-mail existe.
      return respostaInvalida(res);
    }
    const linha = val.usuario || {};

    // Credenciais OK no banco → login liberado. Auth é obrigatório (JWT/RLS).
    const meta = { nome: linha.nome || "", loja_id: linha.loja_id ?? null, perfil: linha.perfil || "" };
    let authId;
    try {
      authId = await alinharAuth(email, senha, meta);
    } catch (e) {
      const code = codigoFalhaAuth(e);
      // Log seguro (sem senha, sem chave).
      console.error(`[login-banco] ${code} ao alinhar Auth:`, String(e?.message || ""));
      return responder(res, 503, {
        error: "Não foi possível concluir a autenticação. Tente novamente em instantes.",
        code,
      });
    }

    // Nunca devolver a senha ao cliente — remove-a do payload.
    const { senha: _senha, ...usuarioSemSenha } = linha;
    return responder(res, 200, {
      ok: true,
      email,
      authId,
      authAlinhado: true,
      usuarioId: linha.id,
      usuario: usuarioSemSenha,
    });
  } catch (e) {
    console.error("[login-banco]", e);
    return responder(res, 500, {
      error: "Não foi possível validar o acesso no banco.",
      code: "SERVER_ERROR",
    });
  }
}
