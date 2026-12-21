// Referência de gabarito para os testes de appSessaoLogin e appLogin: as regras
// de acesso/pouso e de marcas de sessão como eram no App.jsx (HEAD d6a889c7).
// Escrita de forma independente do módulo real; NÃO importa appSessaoLogin.
// Não é teste: serve só de oráculo para os arquivos *.test.js.
import { OP_MODULOS } from "./modulosOperacionais.js";
import { aplicarEscritaHistorico, decidirHistoricoLogout } from "./historicoNavegacao";
import { limparLojaContextoPersistido } from "./lojaContextoStorage";

export function montarReferencia() {
  const ACESSOS_DOS_MODULOS = OP_MODULOS.map((m) => m.acesso);
  const CHAVES = {
    redirect: "pp_pos_login_redirect",
    ativa: "pp_sessao_ativa",
    email: "pp_sessao_email",
    restore: "pp_restore_once",
    recente: "pp_login_recente",
  };
  const MENU_PRINCIPAL = ["admin", "tablet", "kitchen", "panel", "cashier"];
  const MENSAGEM =
    "Seu acesso ainda não foi liberado. Peça ao administrador da empresa para liberar suas telas em Usuários → Controle de acessos.";

  function permissoesBase(user) {
    const nenhuma = { pedidos: false, cozinha: false, bar: false, caixa: false, total: false };
    if (!user || !user.active) return nenhuma;
    const ids = user.accessIds || [];
    const tem = (id) => ids.includes(id);
    const total = !!user.superAdmin || tem("admin") || ACESSOS_DOS_MODULOS.every(tem);
    if (total) return { pedidos: true, cozinha: true, bar: true, caixa: true, total: true };
    // op_managed = o admin já configurou os acessos (mesmo todos desligados): sem legado.
    if (tem("op_managed") || ACESSOS_DOS_MODULOS.some(tem)) {
      return { pedidos: tem("op_pedidos"), cozinha: tem("op_cozinha"), bar: tem("op_bar"), caixa: tem("op_caixa"), total: false };
    }
    return { pedidos: tem("kitchen"), cozinha: tem("kitchen"), bar: tem("kitchen"), caixa: tem("cashier"), total: false };
  }
  function acessosOperacionais(user) {
    const base = permissoesBase(user);
    return { ...base, entregas: !!user?.active && (base.total || (user.accessIds || []).includes("op_entregas")) };
  }
  function temAcessoOperacional(user) {
    const a = acessosOperacionais(user);
    return a.pedidos || a.cozinha || a.bar || a.caixa || a.entregas;
  }
  const idsDoUsuario = (user) => user.accessIds || [];
  function temMenuPrincipal(user) {
    if (!(user && user.active)) return false;
    return Boolean(user.superAdmin) || MENU_PRINCIPAL.some((id) => idsDoUsuario(user).includes(id));
  }
  function abaInicialDoUsuario(user) {
    if (!(user && user.active)) return "blocked";
    const ids = idsDoUsuario(user);
    if (user.superAdmin || ids.includes("admin")) return "admin";
    const primeira = ["tablet", "kitchen", "panel", "cashier"].find((id) => ids.includes(id));
    return primeira ?? (temAcessoOperacional(user) ? "opmobile" : "blocked");
  }
  const usuarioSemModuloLiberado = (user) => !!user && user.active !== false && abaInicialDoUsuario(user) === "blocked";
  const perfilExclusivoOperacional = (user) => !!user && temAcessoOperacional(user) && !temMenuPrincipal(user);

  const limparRedirectPosLogin = () => {
    try { sessionStorage.removeItem(CHAVES.redirect); } catch { /* indisponível */ }
  };
  function limparMarcadoresSessaoLocal() {
    try {
      sessionStorage.removeItem(CHAVES.ativa);
      sessionStorage.removeItem(CHAVES.email);
      sessionStorage.removeItem(CHAVES.restore);
    } catch { /* indisponível */ }
    [limparRedirectPosLogin, limparLojaContextoPersistido].forEach((limpar) => limpar());
  }
  const forcarUrlLogin = () => {
    try {
      const escritaDoHistorico = decidirHistoricoLogout(window.location.pathname);
      aplicarEscritaHistorico(window.history, escritaDoHistorico);
    } catch { /* ignora */ }
  };
  /** Trecho do efeito de licença do App antigo, reescrito como função. */
  function motivoBloqueioDaEmpresa(currentUser, lojas) {
    if (!currentUser || currentUser.superAdmin) return null;
    const loja = lojas.find((l) => Number(l.id) === Number(currentUser.lojaId));
    if (!loja) return null;
    if (loja.licencaBloqueada === true) return "Licença suspensa, entre em contato com o administrador do sistema.";
    if (loja.active === false) return "Empresa inativa, entre em contato com o administrador do sistema.";
    return null;
  }
  /** Corpo do efeito antigo de [currentUser]. */
  function marcarSessaoAtiva(email) {
    try {
      sessionStorage.setItem(CHAVES.ativa, "1");
      if (email) sessionStorage.setItem(CHAVES.email, String(email).toLowerCase());
    } catch { /* ignora */ }
  }

  return {
    acessosOperacionais, temAcessoOperacional, abaInicialDoUsuario, usuarioSemModuloLiberado,
    perfilExclusivoOperacional, limparRedirectPosLogin, limparMarcadoresSessaoLocal, forcarUrlLogin,
    motivoBloqueioDaEmpresa, marcarSessaoAtiva, MENSAGEM, CHAVES,
  };
}

