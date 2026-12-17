// Sessão e pouso pós-login do App, fora do componente gigante.
//
// Reúne as regras puras de "para onde este usuário vai" (aba inicial, perfil
// operacional, sem tela liberada), as chaves de sessionStorage da aba e a
// limpeza dessas marcas. Nada aqui guarda senha.
import { OP_MODULOS } from "./modulosOperacionais.js";
import { aplicarEscritaHistorico, decidirHistoricoLogout } from "./historicoNavegacao";
import { limparLojaContextoPersistido } from "./lojaContextoStorage";

// ── Chaves de sessionStorage (não mudar: o Root e o F5 dependem delas) ───────
export const CHAVE_REDIRECT_POS_LOGIN = "pp_pos_login_redirect";
export const CHAVE_SESSAO_ATIVA = "pp_sessao_ativa";
export const CHAVE_SESSAO_EMAIL = "pp_sessao_email";
export const CHAVE_RESTORE_ONCE = "pp_restore_once";
// Login recém-digitado (não F5/restauração) nesta aba: só sinaliza a chance do
// convite de biometria; é consumido pelo diálogo e nunca persiste.
export const CHAVE_LOGIN_RECENTE = "pp_login_recente";

export const MSG_SEM_MODULO_LIBERADO =
  "Seu acesso ainda não foi liberado. Peça ao administrador da empresa para liberar suas telas em Usuários → Controle de acessos.";

// Abas do menu principal (fora da Central Operacional /operacional).
const MENU_PRINCIPAL_IDS = ["admin", "tablet", "kitchen", "panel", "cashier"];

const idsDe = (user) => user?.accessIds || [];

/**
 * Permissões da Central Operacional. admin/superAdmin = tudo; com algum op_*
 * (ou op_managed) vale só o que foi marcado; sem nenhum, deriva do legado
 * (kitchen -> pedidos/cozinha/bar, cashier -> caixa).
 */
function acessosOperacionaisBase(user) {
  const vazio = { pedidos: false, cozinha: false, bar: false, caixa: false, total: false };
  if (!user || !user.active) return vazio;
  const tem = (id) => idsDe(user).includes(id);
  const todosOsModulos = OP_MODULOS.every((m) => tem(m.acesso));
  if (user.superAdmin || tem("admin") || todosOsModulos) {
    return { pedidos: true, cozinha: true, bar: true, caixa: true, total: true };
  }
  const algumModulo = OP_MODULOS.some((m) => tem(m.acesso));
  if (tem("op_managed") || algumModulo) {
    return { pedidos: tem("op_pedidos"), cozinha: tem("op_cozinha"), bar: tem("op_bar"), caixa: tem("op_caixa"), total: false };
  }
  return { pedidos: tem("kitchen"), cozinha: tem("kitchen"), bar: tem("kitchen"), caixa: tem("cashier"), total: false };
}

export function acessosOperacionais(user) {
  const base = acessosOperacionaisBase(user);
  const entregas = !!user?.active && (base.total || idsDe(user).includes("op_entregas"));
  return { ...base, entregas };
}

export function temAcessoOperacional(user) {
  const p = acessosOperacionais(user);
  return p.pedidos || p.cozinha || p.bar || p.caixa || p.entregas;
}

function temAcessoMenuPrincipal(user) {
  if (!user || !user.active) return false;
  if (user.superAdmin) return true;
  return MENU_PRINCIPAL_IDS.some((id) => idsDe(user).includes(id));
}

/**
 * Pouso natural pós-login. A Operação Mobile só abre para perfil
 * exclusivamente operacional: admin e kitchen também herdam flags op_* pelo
 * legado e isso NÃO pode forçar /operacional no login.
 */
export function abaInicialDoUsuario(user) {
  if (!user || !user.active) return "blocked";
  const ids = idsDe(user);
  if (user.superAdmin || ids.includes("admin")) return "admin";
  const aba = ["tablet", "kitchen", "panel", "cashier"].find((id) => ids.includes(id));
  if (aba) return aba;
  return temAcessoOperacional(user) ? "opmobile" : "blocked";
}

/** Ativo, mas sem nenhuma tela liberada no cargo: não entra (inativo tem mensagem própria). */
export function usuarioSemModuloLiberado(user) {
  return !!user && user.active !== false && abaInicialDoUsuario(user) === "blocked";
}

export function perfilExclusivoOperacional(user) {
  return !!user && temAcessoOperacional(user) && !temAcessoMenuPrincipal(user);
}

/**
 * Motivo de encerrar a sessão por causa da empresa do usuário (licença
 * suspensa ou empresa inativa); "" quando está tudo certo. Super admin não tem
 * empresa fixa, então nunca é bloqueado aqui.
 */
export function motivoBloqueioDaEmpresa(user, lojas) {
  if (!user || user.superAdmin) return "";
  const loja = lojas.find((l) => Number(l.id) === Number(user.lojaId));
  if (!loja) return "";
  if (loja.licencaBloqueada === true) return "Licença suspensa, entre em contato com o administrador do sistema.";
  if (loja.active === false) return "Empresa inativa, entre em contato com o administrador do sistema.";
  return "";
}

// ── Marcas de sessão da aba ──────────────────────────────────────────────────

/** Só a chave antiga do redirect pós-login (o login atual não reabre a tela anterior). */
export function limparRedirectPosLogin() {
  try { sessionStorage.removeItem(CHAVE_REDIRECT_POS_LOGIN); } catch { /* sessionStorage indisponível */ }
}

export function limparMarcadoresSessaoLocal() {
  try {
    [CHAVE_SESSAO_ATIVA, CHAVE_SESSAO_EMAIL, CHAVE_RESTORE_ONCE].forEach((chave) => sessionStorage.removeItem(chave));
  } catch { /* sessionStorage indisponível */ }
  limparRedirectPosLogin();
  limparLojaContextoPersistido();
}

/** Prende a URL em /login (o histórico anterior não pode virar destino do restore). */
export function forcarUrlLogin() {
  try {
    aplicarEscritaHistorico(window.history, decidirHistoricoLogout(window.location.pathname));
  } catch { /* ignore */ }
}

/** Marca a aba como logada: o Root e o F5 usam isso para restaurar a sessão. */
export function marcarSessaoAtiva(email) {
  try {
    sessionStorage.setItem(CHAVE_SESSAO_ATIVA, "1");
    if (email) sessionStorage.setItem(CHAVE_SESSAO_EMAIL, String(email).toLowerCase());
  } catch { /* ignore */ }
}
