// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { OP_MODULOS } from "./modulosOperacionais.js";
import * as real from "./appSessaoLogin";
import { montarReferencia } from "./appSessaoLogin.referencia";

const ref = montarReferencia();

// ── Universo de usuários ────────────────────────────────────────────────────
const IDS_DE_ACESSO = [
  "admin", "tablet", "kitchen", "panel", "cashier",
  "op_managed", "op_pedidos", "op_cozinha", "op_bar", "op_caixa", "op_entregas", "outro",
  ...OP_MODULOS.map((m) => m.acesso),
];

/** Conjuntos de ids: vazio, unitários, todos os pares e uma amostra de trios. */
function conjuntosDeAcesso() {
  const ids = IDS_DE_ACESSO;
  const conjuntos = [[], ...ids.map((id) => [id])];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) conjuntos.push([ids[i], ids[j]]);
  }
  for (let i = 0; i < ids.length; i += 2) {
    for (let j = i + 1; j < ids.length; j += 3) {
      for (let k = j + 1; k < ids.length; k += 4) conjuntos.push([ids[i], ids[j], ids[k]]);
    }
  }
  const modulos = OP_MODULOS.map((m) => m.acesso);
  conjuntos.push(modulos, [...modulos, "x"]);
  return conjuntos;
}

function universoDeUsuarios() {
  const usuarios = [null, undefined, {}, { active: false }, { active: true }, { active: true, accessIds: null }];
  for (const accessIds of conjuntosDeAcesso()) {
    for (const active of [true, false, undefined]) {
      for (const superAdmin of [false, true]) usuarios.push({ id: 1, active, superAdmin, accessIds });
    }
  }
  return usuarios;
}

describe("appSessaoLogin: regras puras de acesso e pouso", () => {
  const usuarios = universoDeUsuarios();

  it("o universo de teste é grande o bastante", () => {
    expect(usuarios.length).toBeGreaterThan(1000);
  });

  it.each([
    ["acessosOperacionais", "toEqual"],
    ["temAcessoOperacional", "toBe"],
    ["abaInicialDoUsuario", "toBe"],
    ["usuarioSemModuloLiberado", "toBe"],
    ["perfilExclusivoOperacional", "toBe"],
  ])("%s dá o mesmo resultado da referência para todos os usuários", (nome, matcher) => {
    for (const user of usuarios) {
      expect(real[nome](user), `${nome} ${JSON.stringify(user)}`)[matcher](ref[nome](user));
    }
  });

  it("casos de pouso explícitos (gabarito independente da referência)", () => {
    const ativo = (accessIds, extra = {}) => ({ active: true, accessIds, ...extra });
    expect(real.abaInicialDoUsuario(null)).toBe("blocked");
    expect(real.abaInicialDoUsuario({ active: false, superAdmin: true })).toBe("blocked");
    expect(real.abaInicialDoUsuario(ativo([], { superAdmin: true }))).toBe("admin");
    expect(real.abaInicialDoUsuario(ativo(["cashier", "tablet"]))).toBe("tablet");
    expect(real.abaInicialDoUsuario(ativo(["op_pedidos"]))).toBe("opmobile");
    expect(real.abaInicialDoUsuario(ativo(["outro"]))).toBe("blocked");
    expect(real.usuarioSemModuloLiberado(ativo([]))).toBe(true);
    expect(real.usuarioSemModuloLiberado({ active: false, accessIds: [] })).toBe(false);
  });
});

describe("appSessaoLogin: constantes", () => {
  it("a mensagem de módulo não liberado não mudou", () => {
    expect(real.MSG_SEM_MODULO_LIBERADO).toBe(ref.MENSAGEM);
  });

  it.each([
    ["CHAVE_REDIRECT_POS_LOGIN", "redirect", "pp_pos_login_redirect"],
    ["CHAVE_SESSAO_ATIVA", "ativa", "pp_sessao_ativa"],
    ["CHAVE_SESSAO_EMAIL", "email", "pp_sessao_email"],
    ["CHAVE_RESTORE_ONCE", "restore", "pp_restore_once"],
    ["CHAVE_LOGIN_RECENTE", "recente", "pp_login_recente"],
  ])("%s mantém o valor %s do sessionStorage", (constante, chaveRef, literal) => {
    expect(real[constante]).toBe(ref.CHAVES[chaveRef]);
    expect(real[constante]).toBe(literal);
  });
});

describe("appSessaoLogin: motivo de bloqueio da empresa", () => {
  const cenariosDeLojas = [
    [],
    [{ id: 7 }],
    [{ id: 7, licencaBloqueada: true }],
    [{ id: "7", active: false }],
    [{ id: 7, licencaBloqueada: true, active: false }],
    [{ id: 7, licencaBloqueada: "true" }],
    [{ id: 8, licencaBloqueada: true }],
  ];
  const usuariosDoCenario = [null, undefined, { superAdmin: true, lojaId: 7 }, { lojaId: 7 }, { lojaId: "7" }, { lojaId: null }, { lojaId: 8 }];

  it("coincide com o efeito de licença antigo em todas as combinações", () => {
    for (const lojas of cenariosDeLojas) {
      for (const user of usuariosDoCenario) {
        expect(real.motivoBloqueioDaEmpresa(user, lojas) || null, `${JSON.stringify(user)} ${JSON.stringify(lojas)}`)
          .toBe(ref.motivoBloqueioDaEmpresa(user, lojas));
      }
    }
  });
});

describe("appSessaoLogin: marcas de sessão da aba", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState(null, "", "/admin/produtos");
  });

  const fotografia = () => ({
    sessao: Object.fromEntries(Object.keys(sessionStorage).sort().map((k) => [k, sessionStorage.getItem(k)])),
    local: Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])),
    url: window.location.pathname + window.location.search,
    historico: window.history.state,
  });

  function prepararAbaLogada() {
    const sessao = {
      pp_sessao_ativa: "1", pp_sessao_email: "a@x", pp_restore_once: "1",
      pp_pos_login_redirect: "/x", pp_login_recente: "1", outra: "fica",
    };
    Object.entries(sessao).forEach(([k, v]) => sessionStorage.setItem(k, v));
    localStorage.setItem("pedidoPrime:lojaContexto", JSON.stringify({ userId: 1, lojaId: 7 }));
    localStorage.setItem("pp_tablet_mesa", "5");
  }

  const URLS = ["/admin/produtos", "/login", "/", "/app/caixa?x=1", "/operacional/pedidos"];

  it.each(["limparRedirectPosLogin", "limparMarcadoresSessaoLocal", "forcarUrlLogin"])(
    "%s deixa storage, URL e histórico iguais aos da referência",
    (nome) => {
      for (const url of URLS) {
        const executar = (implementacao) => {
          sessionStorage.clear();
          localStorage.clear();
          window.history.replaceState({ a: 1 }, "", url);
          prepararAbaLogada();
          implementacao[nome]();
          return fotografia();
        };
        expect(executar(real), `${nome} ${url}`).toEqual(executar(ref));
      }
    },
  );

  it.each([undefined, "", "Ana@X.com", "  espaco@x.com "])(
    "marcarSessaoAtiva(%j) grava as mesmas chaves do efeito antigo",
    (email) => {
      sessionStorage.clear();
      real.marcarSessaoAtiva(email);
      const obtido = fotografia();
      sessionStorage.clear();
      ref.marcarSessaoAtiva(email);
      expect(obtido).toEqual(fotografia());
    },
  );

  it("sem sessionStorage disponível nenhuma função lança", () => {
    const original = Object.getOwnPropertyDescriptor(window, "sessionStorage");
    Object.defineProperty(window, "sessionStorage", { configurable: true, get() { throw new Error("bloqueado"); } });
    try {
      expect(() => {
        real.limparRedirectPosLogin();
        real.limparMarcadoresSessaoLocal();
        real.marcarSessaoAtiva("a@x");
      }).not.toThrow();
    } finally {
      Object.defineProperty(window, "sessionStorage", original);
    }
  });
});
