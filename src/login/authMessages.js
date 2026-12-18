// ────────────────────────────────────────────────────────────
//  Tradução de erros de autenticação em mensagens seguras e amigáveis.
//  A string bruta do Supabase/rede nunca chega à tela: isso evita vazar
//  detalhe técnico ou pista sobre a existência da conta.
// ────────────────────────────────────────────────────────────

const MSG_GENERICA = "Não foi possível acessar sua conta. Tente novamente.";
const MSG_NAO_CONFIRMADA = "Conta ainda não confirmada. Entre em contato com o administrador do sistema.";
const MSG_MANUTENCAO = "Acesso temporariamente indisponível por manutenção.";
const MSG_SEM_CONEXAO = "Sua conexão parece estar indisponível.";
const MSG_USUARIO_OU_SENHA = "Usuário ou senha incorretos.";
const MSG_SERVICE_ROLE =
  "Login temporariamente indisponível. Peça ao administrador para configurar o acesso ao banco (SERVICE_ROLE) na Vercel.";

// Regras avaliadas em ordem; vence a primeira que casar.
// A conta existente-porém-não-confirmada não pode virar "senha incorreta".
const REGRAS_TEXTO = [
  [["email_not_confirmed", "email not confirmed"], MSG_NAO_CONFIRMADA],
  [["maintenance_login_locked", "manutenção", "manutencao"], MSG_MANUTENCAO],
  [["fetch", "network", "timeout", "conex", "offline"], MSG_SEM_CONEXAO],
  [["invalid", "credencial", "inválid", "incorret"], MSG_USUARIO_OU_SENHA],
  [["service_role", "não configurada"], MSG_SERVICE_ROLE],
];

/** Mensagem para um erro bruto (texto livre vindo do Supabase ou da rede). */
export function mensagemErroAcesso(erro) {
  const texto = String(erro || "").toLowerCase();
  if (!texto) return MSG_GENERICA;
  const regra = REGRAS_TEXTO.find(([termos]) => termos.some((termo) => texto.includes(termo)));
  return regra ? regra[1] : MSG_GENERICA;
}

// ────────────────────────────────────────────────────────────
//  Mensagem a partir do CÓDIGO estruturado de erro. Problema de
//  infraestrutura nunca é mascarado como "senha inválida".
// ────────────────────────────────────────────────────────────
const MSG_CREDENCIAL = "Usuário ou senha inválidos.";
const MSG_INATIVO = "Usuário inativo, entre em contato com o administrador do sistema.";
const MSG_INTERNO = "Não foi possível concluir a autenticação. Tente novamente em instantes.";
const MSG_MUITAS_TENTATIVAS =
  "Muitas tentativas com senha errada. Aguarde 15 minutos ou peça ao administrador para redefinir sua senha.";

// Códigos que indicam falha interna (não é credencial do usuário).
const CODIGOS_INTERNOS = [
  "AUTH_SYNC_FAILED",
  "AUTH_SESSION_FAILED",
  "SERVICE_ROLE_MISSING",
  "SERVICE_ROLE_INVALID",
  "SERVER_ERROR",
];

const MENSAGEM_POR_CODIGO = {
  INVALID_CREDENTIALS: MSG_CREDENCIAL,
  INVALID_INPUT: MSG_CREDENCIAL,
  INACTIVE: MSG_INATIVO,
  USER_INACTIVE: MSG_INATIVO,
  TOO_MANY_ATTEMPTS: MSG_MUITAS_TENTATIVAS,
  MAINTENANCE_LOGIN_LOCKED: MSG_MANUTENCAO,
};

const normalizarCodigo = (codigo) => String(codigo || "").toUpperCase();

/** Mensagem amigável para o código de erro; o que não se conhece vira erro interno. */
export function mensagemPorCodigoAuth(code) {
  return MENSAGEM_POR_CODIGO[normalizarCodigo(code)] ?? MSG_INTERNO;
}

/** true quando o problema é interno/infra (não credencial); serve à telemetria. */
export function ehErroInternoAuth(code) {
  return CODIGOS_INTERNOS.includes(normalizarCodigo(code));
}
