// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { OP_MODULOS } from "./modulosOperacionais.js";
import { aplicarEscritaHistorico, decidirHistoricoLogout } from "./historicoNavegacao";
import { limparLojaContextoPersistido } from "./lojaContextoStorage";
import * as novo from "./appSessaoLogin";

// ── Referência: cópia textual do App.jsx antigo (HEAD d6a889c7) ──────────────
// (só o invólucro `antigoHelpers()` foi acrescentado; usa os mesmos imports do App)
function antigoHelpers() {
// Resolve as permissões operacionais do usuário (compatível com o legado:
// admin/superAdmin = acesso total; sem op_* específico → deriva de kitchen/cashier).
function acessosOperacionais(user) {
  const base = acessosOperacionaisBase(user);
  return { ...base, entregas: !!user?.active && (base.total || (user.accessIds || []).includes("op_entregas")) };
}
function acessosOperacionaisBase(user) {
  const vazio = { pedidos: false, cozinha: false, bar: false, caixa: false, total: false };
  if (!user || !user.active) return vazio;
  const has = (id) => (user.accessIds || []).includes(id);
  const total = !!user.superAdmin || has("admin") || OP_MODULOS.every((m) => has(m.acesso));
  if (total) return { pedidos: true, cozinha: true, bar: true, caixa: true, total: true };
  // "op_managed" = o admin já configurou os acessos operacionais deste usuário
  // explicitamente (mesmo que todos off) → não usa o fallback legado.
  const temOpEspecifico = has("op_managed") || OP_MODULOS.some((m) => has(m.acesso));
  if (temOpEspecifico) return { pedidos: has("op_pedidos"), cozinha: has("op_cozinha"), bar: has("op_bar"), caixa: has("op_caixa"), total: false };
  // Legado: quem tinha "kitchen" via Pedidos/Cozinha/Bar; "cashier" via Caixa.
  return { pedidos: has("kitchen"), cozinha: has("kitchen"), bar: has("kitchen"), caixa: has("cashier"), total: false };
}
const temAcessoOperacional = (user) => { const p = acessosOperacionais(user); return p.pedidos || p.cozinha || p.bar || p.caixa || p.entregas; };

// Abas do menu principal (fora da Central Operacional /operacional).
const MENU_PRINCIPAL_IDS = ["admin", "tablet", "kitchen", "panel", "cashier"];
function temAcessoMenuPrincipal(user) {
  if (!user || !user.active) return false;
  if (user.superAdmin) return true;
  const ids = user.accessIds || [];
  return MENU_PRINCIPAL_IDS.some((id) => ids.includes(id));
}
/**
 * Pouso natural pós-login.
 * Operação Mobile (/operacional) SÓ quando o perfil é exclusivamente
 * operacional — sem admin/tablet/cozinha/painel/caixa do menu principal.
 * (admin e kitchen também “herdam” flags op_* via legado; isso NÃO pode
 * forçar /operacional no login.)
 */
function abaInicialDoUsuario(user) {
  if (!user || !user.active) return "blocked";
  const ids = user.accessIds || [];
  const has = (id) => ids.includes(id);
  if (user.superAdmin || has("admin")) return "admin";
  for (const id of ["tablet", "kitchen", "panel", "cashier"]) {
    if (has(id)) return id;
  }
  if (temAcessoOperacional(user)) return "opmobile";
  return "blocked";
}
// Usuário ativo, mas sem nenhuma tela liberada no cargo: não pode entrar.
// (Inativo tem a própria mensagem — fica fora daqui.)
const MSG_SEM_MODULO_LIBERADO = "Seu acesso ainda não foi liberado. Peça ao administrador da empresa para liberar suas telas em Usuários → Controle de acessos.";
function usuarioSemModuloLiberado(user) {
  return !!user && user.active !== false && abaInicialDoUsuario(user) === "blocked";
}
function perfilExclusivoOperacional(user) {
  return !!user && temAcessoOperacional(user) && !temAcessoMenuPrincipal(user);
}

// ── Redirect pós-login (legado) ──────────────────────────────────────────
// Antes: rota protegida sem sessão era salva em sessionStorage e reaberta
// após o login. Regra atual: no login com credenciais NÃO se reabre a
// página anterior — o usuário preenche e-mail/senha e pousa na tela
// inicial do perfil (abaInicialDoUsuario). F5 com sessão ativa continua
// na URL atual. Mantemos só a limpeza da chave antiga (sessões legadas).
const CHAVE_REDIRECT_POS_LOGIN = "pp_pos_login_redirect";
const CHAVE_SESSAO_ATIVA = "pp_sessao_ativa";
const CHAVE_SESSAO_EMAIL = "pp_sessao_email";
const CHAVE_RESTORE_ONCE = "pp_restore_once";
// Login recém-digitado (não F5/restauração) nesta aba — só sinaliza a
// oportunidade do convite de biometria (ver BiometriaEnrollDialog); consumido
// (removido) assim que o diálogo decide mostrar ou não, nunca persiste.
const CHAVE_LOGIN_RECENTE = "pp_login_recente";
function limparRedirectPosLogin() {
  try { sessionStorage.removeItem(CHAVE_REDIRECT_POS_LOGIN); } catch { /* sessionStorage indisponível */ }
}
function limparMarcadoresSessaoLocal() {
  try {
    sessionStorage.removeItem(CHAVE_SESSAO_ATIVA);
    sessionStorage.removeItem(CHAVE_SESSAO_EMAIL);
    sessionStorage.removeItem(CHAVE_RESTORE_ONCE);
  } catch { /* sessionStorage indisponível */ }
  limparRedirectPosLogin();
  limparLojaContextoPersistido();
}
function forcarUrlLogin() {
  try {
    aplicarEscritaHistorico(window.history, decidirHistoricoLogout(window.location.pathname));
  } catch { /* ignore */ }
}

  return { acessosOperacionais, temAcessoOperacional, temAcessoMenuPrincipal, abaInicialDoUsuario, usuarioSemModuloLiberado, perfilExclusivoOperacional, limparRedirectPosLogin, limparMarcadoresSessaoLocal, forcarUrlLogin, MSG_SEM_MODULO_LIBERADO, CHAVE_REDIRECT_POS_LOGIN, CHAVE_SESSAO_ATIVA, CHAVE_SESSAO_EMAIL, CHAVE_RESTORE_ONCE, CHAVE_LOGIN_RECENTE };
}

const antigo = antigoHelpers();

const IDS = ["admin", "tablet", "kitchen", "panel", "cashier", "op_managed", "op_pedidos", "op_cozinha", "op_bar", "op_caixa", "op_entregas", "outro", ...OP_MODULOS.map((m) => m.acesso)];

// Todas as combinações de até 3 ids + o conjunto completo de módulos operacionais.
function usuarios() {
  const lista = [null, undefined, {}, { active: false }, { active: true }, { active: true, accessIds: null }];
  const conjuntos = [[], ...IDS.map((i) => [i])];
  for (let i = 0; i < IDS.length; i++) for (let j = i + 1; j < IDS.length; j++) conjuntos.push([IDS[i], IDS[j]]);
  for (let i = 0; i < IDS.length; i += 2) for (let j = i + 1; j < IDS.length; j += 3) for (let k = j + 1; k < IDS.length; k += 4) conjuntos.push([IDS[i], IDS[j], IDS[k]]);
  conjuntos.push(OP_MODULOS.map((m) => m.acesso), [...OP_MODULOS.map((m) => m.acesso), "x"]);
  for (const accessIds of conjuntos) {
    for (const active of [true, false, undefined]) {
      for (const superAdmin of [false, true]) lista.push({ id: 1, active, superAdmin, accessIds });
    }
  }
  return lista;
}

describe("appSessaoLogin — regras puras iguais às do App.jsx antigo", () => {
  it("acessos e pouso de cada usuário", () => {
    const todos = usuarios();
    expect(todos.length).toBeGreaterThan(1000);
    for (const u of todos) {
      const ctx = JSON.stringify(u);
      expect(novo.acessosOperacionais(u), ctx).toEqual(antigo.acessosOperacionais(u));
      expect(novo.temAcessoOperacional(u), ctx).toBe(antigo.temAcessoOperacional(u));
      expect(novo.abaInicialDoUsuario(u), ctx).toBe(antigo.abaInicialDoUsuario(u));
      expect(novo.usuarioSemModuloLiberado(u), ctx).toBe(antigo.usuarioSemModuloLiberado(u));
      expect(novo.perfilExclusivoOperacional(u), ctx).toBe(antigo.perfilExclusivoOperacional(u));
    }
  });

  it("constantes e chaves de sessionStorage não mudaram", () => {
    expect(novo.MSG_SEM_MODULO_LIBERADO).toBe(antigo.MSG_SEM_MODULO_LIBERADO);
    for (const k of ["CHAVE_REDIRECT_POS_LOGIN", "CHAVE_SESSAO_ATIVA", "CHAVE_SESSAO_EMAIL", "CHAVE_RESTORE_ONCE", "CHAVE_LOGIN_RECENTE"]) {
      expect(novo[k]).toBe(antigo[k]);
    }
    expect([novo.CHAVE_SESSAO_ATIVA, novo.CHAVE_SESSAO_EMAIL, novo.CHAVE_RESTORE_ONCE, novo.CHAVE_LOGIN_RECENTE, novo.CHAVE_REDIRECT_POS_LOGIN])
      .toEqual(["pp_sessao_ativa", "pp_sessao_email", "pp_restore_once", "pp_login_recente", "pp_pos_login_redirect"]);
  });

  it("motivo de bloqueio da empresa = trecho do efeito de licença antigo", () => {
    // Trecho textual do efeito antigo (App.jsx), reescrito como função.
    function motivoAntigo(currentUser, lojas) {
      if (!currentUser || currentUser.superAdmin) return null;
      const lojaDoUser = lojas.find((l) => Number(l.id) === Number(currentUser.lojaId));
      if (!lojaDoUser) return null;
      const motivo = lojaDoUser.licencaBloqueada === true
        ? "Licença suspensa, entre em contato com o administrador do sistema."
        : lojaDoUser.active === false
          ? "Empresa inativa, entre em contato com o administrador do sistema."
          : "";
      if (!motivo) return null;
      return motivo;
    }
    const lojasVar = [[], [{ id: 7 }], [{ id: 7, licencaBloqueada: true }], [{ id: "7", active: false }], [{ id: 7, licencaBloqueada: true, active: false }], [{ id: 7, licencaBloqueada: "true" }], [{ id: 8, licencaBloqueada: true }]];
    for (const lojas of lojasVar) {
      for (const user of [null, undefined, { superAdmin: true, lojaId: 7 }, { lojaId: 7 }, { lojaId: "7" }, { lojaId: null }, { lojaId: 8 }]) {
        expect(novo.motivoBloqueioDaEmpresa(user, lojas) || null).toBe(motivoAntigo(user, lojas));
      }
    }
  });
});

describe("appSessaoLogin — marcas de sessão da aba", () => {
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); window.history.replaceState(null, "", "/admin/produtos"); });

  const estado = () => ({
    sessao: Object.fromEntries(Object.keys(sessionStorage).sort().map((k) => [k, sessionStorage.getItem(k)])),
    local: Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])),
    url: window.location.pathname + window.location.search,
    hist: window.history.state,
  });
  const semear = () => {
    sessionStorage.setItem("pp_sessao_ativa", "1"); sessionStorage.setItem("pp_sessao_email", "a@x"); sessionStorage.setItem("pp_restore_once", "1");
    sessionStorage.setItem("pp_pos_login_redirect", "/x"); sessionStorage.setItem("pp_login_recente", "1"); sessionStorage.setItem("outra", "fica");
    localStorage.setItem("pedidoPrime:lojaContexto", JSON.stringify({ userId: 1, lojaId: 7 })); localStorage.setItem("pp_tablet_mesa", "5");
  };

  it("limparRedirectPosLogin, limparMarcadoresSessaoLocal e forcarUrlLogin", () => {
    for (const nome of ["limparRedirectPosLogin", "limparMarcadoresSessaoLocal", "forcarUrlLogin"]) {
      for (const url of ["/admin/produtos", "/login", "/", "/app/caixa?x=1", "/operacional/pedidos"]) {
        const rodar = (impl) => { sessionStorage.clear(); localStorage.clear(); window.history.replaceState({ a: 1 }, "", url); semear(); impl[nome](); return estado(); };
        expect(rodar(novo), `${nome} ${url}`).toEqual(rodar(antigo));
      }
    }
  });

  it("marcarSessaoAtiva = efeito antigo de [currentUser]", () => {
    for (const email of [undefined, "", "Ana@X.com", "  espaco@x.com "]) {
      sessionStorage.clear();
      novo.marcarSessaoAtiva(email);
      const obtido = estado();
      sessionStorage.clear();
      // Corpo textual do efeito antigo
      const currentUser = { email };
      try {
        sessionStorage.setItem(antigo.CHAVE_SESSAO_ATIVA, "1");
        if (currentUser.email) sessionStorage.setItem(antigo.CHAVE_SESSAO_EMAIL, String(currentUser.email).toLowerCase());
      } catch { /* ignore */ }
      expect(obtido).toEqual(estado());
    }
  });

  it("sem storage disponível, nada lança", () => {
    const original = Object.getOwnPropertyDescriptor(window, "sessionStorage");
    Object.defineProperty(window, "sessionStorage", { configurable: true, get() { throw new Error("bloqueado"); } });
    try {
      expect(() => { novo.limparRedirectPosLogin(); novo.limparMarcadoresSessaoLocal(); novo.marcarSessaoAtiva("a@x"); }).not.toThrow();
    } finally {
      Object.defineProperty(window, "sessionStorage", original);
    }
  });
});

