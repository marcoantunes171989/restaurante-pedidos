// ═══════════════════════════════════════════════════
//  Função serverless (Vercel): /api/login-banco
//
//  Confere e-mail e senha contra tab_usuarios (a fonte da verdade do cadastro
//  no Admin) e deixa o Supabase Auth com a mesma senha, para o signIn do
//  front funcionar.
//
//  Passos no app:
//    1) o front envia POST /api/login-banco { email, senha }
//    2) depois disso o front chama supabase.auth.signInWithPassword
//
//  Precisa de SUPABASE_SERVICE_ROLE_KEY na Vercel (Production e Preview).
// ═══════════════════════════════════════════════════

import { createHash } from "node:crypto";

const TAMANHO_MINIMO_SENHA = 6;
const ITENS_POR_PAGINA_AUTH = 200;
const LIMITE_PAGINAS_AUTH = 50;
const ESPERA_APOS_BLOQUEIO_SEGUNDOS = "900";

const primeiraVariavel = (...nomes) => nomes.map((nome) => process.env[nome]).find(Boolean) || "";
const urlSupabase = () => primeiraVariavel("SUPABASE_URL", "VITE_SUPABASE_URL");
const chaveServico = () => primeiraVariavel("SUPABASE_SERVICE_ROLE_KEY");

// Toda resposta é JSON e não pode ficar em cache.
const CABECALHOS_DA_RESPOSTA = [
  ["Content-Type", "application/json; charset=utf-8"],
  ["Cache-Control", "no-store"],
];

function enviarJson(res, status, corpo) {
  Object.assign(res, { statusCode: status });
  for (const [nome, valor] of CABECALHOS_DA_RESPOSTA) res.setHeader(nome, valor);
  res.end(JSON.stringify(corpo));
}

// Credencial recusada: texto e código fixos, que o front espera.
const negarCredenciais = (res) =>
  enviarJson(res, 401, { error: "E-mail ou senha incorretos.", code: "INVALID_CREDENTIALS" });

// JSON da resposta; null quando vem vazia ou inválida.
async function lerJsonOuNulo(resposta) {
  try {
    return await resposta.json();
  } catch {
    return null;
  }
}

const cabecalhosDeServico = (adicionais = {}) => ({
  apikey: chaveServico(),
  authorization: `Bearer ${chaveServico()}`,
  ...adicionais,
});

async function chamarAuthAdmin(caminho, { method = "GET", body } = {}) {
  const resposta = await fetch(`${urlSupabase()}/auth/v1${caminho}`, {
    method,
    headers: cabecalhosDeServico({ "content-type": "application/json" }),
    body: body ? JSON.stringify(body) : undefined,
  });
  const dados = await lerJsonOuNulo(resposta);
  if (!resposta.ok) {
    const mensagem = dados?.msg || dados?.error_description || dados?.message || dados?.error
      || `Auth Admin HTTP ${resposta.status}`;
    throw Object.assign(new Error(mensagem), { status: resposta.status });
  }
  return dados;
}

// A senha é conferida SÓ pela RPC app_validar_login, que compara o hash (bcrypt) no
// banco. A API nunca lê tab_usuarios.senha nem senha_hash: recebe apenas o perfil
// operacional, sem credencial.
async function validarLoginNoBanco(email, senha) {
  const resposta = await fetch(`${urlSupabase()}/rest/v1/rpc/app_validar_login`, {
    method: "POST",
    headers: cabecalhosDeServico({ "content-type": "application/json", accept: "application/json" }),
    body: JSON.stringify({ p_email: email, p_senha: senha }),
  });
  const dados = await lerJsonOuNulo(resposta);
  if (!resposta.ok) throw new Error((dados && (dados.message || dados.error)) || `RPC HTTP ${resposta.status}`);
  return dados && typeof dados === "object" ? dados : { ok: false, code: "INVALID_CREDENTIALS" };
}

// ── limite de tentativas (migration 351) ─────────────────────

// O banco faz a contagem; daqui só seguem resumos SHA-256, para a tabela não guardar
// o IP nem o e-mail de quem errou a senha.
const resumirSha256 = (valor) => createHash("sha256").update(String(valor)).digest("hex");

// Primeiro IP da cadeia x-forwarded-for; sem ela, x-real-ip e depois o socket.
function ipDoCliente(req) {
  const encaminhado = req.headers["x-forwarded-for"];
  const primeiro = Array.isArray(encaminhado) ? encaminhado[0] : encaminhado;
  const ip = primeiro || req.headers["x-real-ip"] || req.socket?.remoteAddress || "";
  return String(ip).split(",")[0].trim();
}

async function chamarRpcDeLimite(nome, chaves) {
  const resposta = await fetch(`${urlSupabase()}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: cabecalhosDeServico({ "content-type": "application/json" }),
    body: JSON.stringify(chaves),
  });
  if (!resposta.ok) throw new Error(`${nome} HTTP ${resposta.status}`);
  return lerJsonOuNulo(resposta);
}

// Falha aberta: sem a migration 351, ou com o banco instável, o login não pode parar.
async function registrarTentativa(chaves) {
  try {
    return (await chamarRpcDeLimite("app_login_tentativa", chaves)) !== false;
  } catch (erro) {
    console.warn("[login-banco] limite de tentativas indisponível:", erro?.message);
    return true;
  }
}

// ── contas do Supabase Auth ──────────────────────────────────

const contaComEmail = (procurado) => (conta) => (conta.email || "").toLowerCase() === procurado;

async function buscarContaAuthPorEmail(email) {
  const procurado = String(email || "").trim().toLowerCase();
  if (!procurado) return null;
  // Primeiro o filtro direto do GoTrue; se falhar, percorre a lista inteira.
  const porFiltro = await chamarAuthAdmin(`/admin/users?email=${encodeURIComponent(procurado)}`)
    .then((dados) => (dados?.users || (dados?.id ? [dados] : [])).find(contaComEmail(procurado)))
    .catch(() => undefined); // segue para a busca paginada
  if (porFiltro) return porFiltro;
  for (let pagina = 1; pagina <= LIMITE_PAGINAS_AUTH; pagina += 1) {
    const dados = await chamarAuthAdmin(`/admin/users?page=${pagina}&per_page=${ITENS_POR_PAGINA_AUTH}`);
    const contas = dados?.users || [];
    const encontrada = contas.find(contaComEmail(procurado));
    if (encontrada) return encontrada;
    if (contas.length < ITENS_POR_PAGINA_AUTH) return null;
  }
  return null;
}

const MENSAGEM_DE_CONTA_JA_EXISTENTE = /already|registered|exists|duplicate/i;

async function buscarOuCriarContaAuth(email, senha, metadados) {
  const existente = await buscarContaAuthPorEmail(email);
  if (existente) return existente;
  try {
    const criada = await chamarAuthAdmin("/admin/users", {
      method: "POST",
      body: { email, password: senha, email_confirm: true, user_metadata: metadados },
    });
    return { id: criada?.id || criada?.user?.id || null, user_metadata: metadados };
  } catch (erro) {
    if (!MENSAGEM_DE_CONTA_JA_EXISTENTE.test(String(erro.message || ""))) throw erro;
    // Outra requisição criou a conta no meio do caminho: aproveita a que já existe.
    const criadaPorOutra = await buscarContaAuthPorEmail(email);
    if (!criadaPorOutra) throw erro;
    return criadaPorOutra;
  }
}

// Auto-correção com falha fechada (fase 7.2.3): a sessão do app depende do JWT do
// Supabase Auth, então alinhar o Auth com a senha DIGITADA (nunca lida do banco) é
// obrigatório. Se não der, quem chama NÃO responde ok:true.
//  - conta ausente            → cria com a senha digitada;
//  - conta com senha diferente → troca pela digitada;
//  - conta correta            → só confirma os metadados.
async function alinharContaAuth(email, senha, metadados) {
  const conta = await buscarOuCriarContaAuth(email, senha, metadados);
  if (!conta?.id) throw new Error("Conta Auth não pôde ser criada/localizada.");
  const user_metadata = { ...(conta.user_metadata || {}), ...metadados };
  await chamarAuthAdmin(`/admin/users/${conta.id}`, {
    method: "PUT",
    body: { password: senha, email_confirm: true, user_metadata },
  });
  return conta.id;
}

// Distingue chave service-role inválida de uma falha comum de sincronização.
const MENSAGEM_DE_CHAVE_INVALIDA = /invalid (jwt|api key|token)|jwt (expired|malformed)|signature|not authorized/i;

function classificarFalhaDoAuth(erro) {
  const status = erro?.status;
  const chaveInvalida = status === 401 || status === 403 || MENSAGEM_DE_CHAVE_INVALIDA.test(String(erro?.message || ""));
  return chaveInvalida ? "SERVICE_ROLE_INVALID" : "AUTH_SYNC_FAILED";
}

// ── entrada ──────────────────────────────────────────────────

const CABECALHOS_DO_PREFLIGHT = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function responderPreflight(res) {
  Object.assign(res, { statusCode: 204 });
  for (const [nome, valor] of Object.entries(CABECALHOS_DO_PREFLIGHT)) res.setHeader(nome, valor);
  const respostaEncerrada = res.end();
  return respostaEncerrada;
}

function lerCorpo(req) {
  let corpo = req.body;
  if (typeof corpo === "string") {
    try { corpo = JSON.parse(corpo); } catch { corpo = {}; }
  }
  return corpo || {};
}

async function handler(req, res) {
  if (req.method === "OPTIONS") return responderPreflight(res);
  if (req.method !== "POST") return enviarJson(res, 405, { error: "Método não permitido." });

  if (!chaveServico() || !urlSupabase()) {
    const configuracaoAusente = { error: "Configuração do Supabase ausente na Vercel.", code: "SERVICE_ROLE_MISSING" };
    return enviarJson(res, 503, configuracaoAusente);
  }

  const corpo = lerCorpo(req);
  const email = String(corpo.email || "").trim().toLowerCase();
  const senha = corpo.senha != null ? String(corpo.senha) : "";

  const entradaIncompleta = email === "" || !email.includes("@") || senha === "";
  if (entradaIncompleta) return enviarJson(res, 400, { error: "Informe e-mail e senha.", code: "INVALID_INPUT" });
  if (senha.length < TAMANHO_MINIMO_SENHA) return negarCredenciais(res);

  try {
    const chaves = { p_ip: resumirSha256(ipDoCliente(req)), p_email: resumirSha256(email) };
    if (!(await registrarTentativa(chaves))) {
      res.setHeader("Retry-After", ESPERA_APOS_BLOQUEIO_SEGUNDOS);
      return enviarJson(res, 429, { error: "Muitas tentativas. Aguarde 15 minutos e tente de novo.", code: "TOO_MANY_ATTEMPTS" });
    }

    // Conferência por hash no servidor (a senha armazenada nunca é lida).
    const validacao = await validarLoginNoBanco(email, senha);
    // Senha certa (mesmo de usuário inativo) zera a contagem deste IP + e-mail.
    if (validacao.ok || validacao.code === "INACTIVE") {
      await chamarRpcDeLimite("app_login_acertou", chaves).catch(() => {});
    }
    if (!validacao.ok) {
      if (validacao.code === "INACTIVE") {
        const mensagemInativo = "Usuário inativo, entre em contato com o administrador do sistema.";
        return enviarJson(res, 403, { error: mensagemInativo, code: "INACTIVE" });
      }
      // Resposta genérica: não revela se o e-mail existe.
      return negarCredenciais(res);
    }
    const linha = validacao.usuario || {};

    // Credenciais certas no banco liberam o login, mas o Auth é obrigatório (JWT e RLS).
    const metadados = { nome: linha.nome || "", loja_id: linha.loja_id ?? null, perfil: linha.perfil || "" };
    let idAuth;
    try {
      idAuth = await alinharContaAuth(email, senha, metadados);
    } catch (erro) {
      const code = classificarFalhaDoAuth(erro);
      // Log sem senha e sem chave.
      console.error(`[login-banco] ${code} ao alinhar Auth:`, String(erro?.message || ""));
      const error = "Não foi possível concluir a autenticação. Tente novamente em instantes.";
      return enviarJson(res, 503, { error, code });
    }

    // A senha nunca volta ao cliente: sai do payload.
    const { senha: _senha, ...usuarioSemSenha } = linha;
    return enviarJson(res, 200, {
      ok: true,
      email,
      authId: idAuth,
      authAlinhado: true,
      usuarioId: linha.id,
      usuario: usuarioSemSenha,
    });
  } catch (erro) {
    console.error("[login-banco]", erro);
    return enviarJson(res, 500, { error: "Não foi possível validar o acesso no banco.", code: "SERVER_ERROR" });
  }
}

export default handler;
