// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { IconCozinha } from "../components/PrimeIcons.jsx";
import { canAccessModule, MODULOS_LABEL, MODULOS_SEMPRE_LIVRES } from "./plans.js";
import {
  ACESSO_COZINHA,
  ADMIN_COZINHA_NAV,
  ADMIN_FISCAL_ITENS,
  ADMIN_GESTAO_ITENS,
  ADMIN_OPERACAO_ITENS,
  ADMIN_VISAO_GERAL_ITENS,
  aoAcionarCozinhaAdmin,
  decidirAcessoCozinhaAdmin,
  executarNavegacaoCozinha,
  filtrarBuscaTelas,
  itensCozinhaDoMenu,
  menuAdminRelevanteParaTeste,
  montarContextoPlanoCozinha,
  montarSecoesBuscaAdmin,
  parseSetorIdCozinha,
  resolverRotaAdminCozinha,
  rotaAdminCozinha,
  temPermissaoFuncionalCozinha,
} from "./adminCozinhaNav.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ── Perfis de usuário ───────────────────────────────────────────────────────
/** Monta um usuário da loja 1 (ativo, sem super admin) com os acessos dados. */
const usuario = (id, accessIds, extra = {}) => ({
  id, active: true, accessIds, superAdmin: false, lojaId: 1, ...extra,
});
const userKitchen = usuario(3, ["kitchen"]);
const userAdminKitchen = usuario(2, ["admin", "kitchen"]);
// Sem kitchen e SEM admin: o administrador abre todas as telas externas (Cozinha inclusa).
const userSemKitchen = usuario(4, ["cashier"]);
const userAdminSemKitchen = usuario(6, ["admin", "cashier"]);
const userInativo = usuario(5, ["kitchen"], { active: false });
const superAdminKitchen = usuario(1, ["admin", "kitchen"], { superAdmin: true, lojaId: null });
const superAdminSemKitchen = usuario(9, ["admin"], { superAdmin: true, lojaId: null });

// ── Contextos de plano ──────────────────────────────────────────────────────
const moduloLiberado = (planoId, moduloSlug) => ({ planoId, moduloSlug, podeAcessar: true });
const planoStartSemKitchen = {
  assinatura: { planoId: 1 },
  plano: { slug: "start", id: 1 },
  planoModulos: [moduloLiberado(1, "dashboard")],
  isSuperAdmin: false,
};
const planoComKitchen = {
  assinatura: { planoId: 2 },
  plano: { slug: "profissional", id: 2 },
  planoModulos: [moduloLiberado(2, "dashboard"), moduloLiberado(2, "kitchen")],
  isSuperAdmin: false,
};

// ── Ações instrumentadas ────────────────────────────────────────────────────
/** Ações de navegação que registram setor e aberturas; sobrescrevíveis. */
function criarAcoes({ setorId, ...extra } = {}) {
  const registro = { setores: [], aberturas: 0, semPermissao: 0, bloqueadoPlano: 0 };
  const acoes = {
    setorId,
    setSetor: (v) => { registro.setores.push(v); },
    abrirPainel: () => { registro.aberturas += 1; },
    onSemPermissao: () => { registro.semPermissao += 1; },
    onBloqueadoPlano: () => { registro.bloqueadoPlano += 1; },
    ...extra,
  };
  return { acoes, registro };
}

/** Decide e executa a navegação para (usuário, plano), devolvendo decisão, retorno e registro. */
function navegar(user, planoCtx, setorId) {
  const decisao = decidirAcessoCozinhaAdmin(user, planoCtx);
  const { acoes, registro } = criarAcoes({ setorId });
  const retorno = executarNavegacaoCozinha(decisao, acoes);
  return { decisao, retorno, registro };
}

/** Resolve a rota /admin/cozinha?setorId=5 para o par (usuário, plano). */
const resolverComSetor5 = (user, planoCtx, temAcessoAdmin) =>
  resolverRotaAdminCozinha({ user, search: "?setorId=5", planoCtx, temAcessoAdmin });

describe("REL-02D: regra única de acesso da Cozinha", () => {
  it("usuário sem kitchen não abre", () => {
    expect(temPermissaoFuncionalCozinha(userSemKitchen)).toBe(false);
    const { decisao, retorno, registro } = navegar(userSemKitchen, planoComKitchen, 12);
    expect(decisao.estado).toBe(ACESSO_COZINHA.NEGADO_PERMISSAO);
    expect(decisao.permitido).toBe(false);
    expect(decisao.podeRenderizarPainel).toBe(false);
    expect(decisao.mensagem).toBe("Sem permissão");
    expect(retorno.navegou).toBe(false);
    expect(retorno.setorAtualizado).toBe(false);
    expect(registro.setores).toEqual([]);
    expect(registro.aberturas).toBe(0);
  });

  it("usuário inativo com kitchen no perfil não abre", () => {
    expect(decidirAcessoCozinhaAdmin(userInativo, planoComKitchen).permitido).toBe(false);
  });

  it("usuário com kitchen e plano sem módulo não abre", () => {
    expect(canAccessModule("kitchen", planoStartSemKitchen)).toBe(false);
    const decisao = decidirAcessoCozinhaAdmin(userKitchen, planoStartSemKitchen);
    expect(decisao.estado).toBe(ACESSO_COZINHA.BLOQUEADO_PLANO);
    expect(decisao.permitido).toBe(false);
    expect(decisao.podeRenderizarPainel).toBe(false);
    expect(decisao.mensagem).toMatch(/outro plano/i);
  });

  it("usuário com kitchen e plano com módulo abre", () => {
    const { decisao, retorno, registro } = navegar(userKitchen, planoComKitchen, 7);
    expect(decisao.estado).toBe(ACESSO_COZINHA.PERMITIDO);
    expect(decisao.permitido).toBe(true);
    expect(decisao.podeRenderizarPainel).toBe(true);
    expect(retorno.navegou).toBe(true);
    expect(retorno.setorAtualizado).toBe(true);
    expect(registro.setores).toEqual([7]);
    expect(registro.aberturas).toBe(1);
  });

  it("super admin segue o bypass de plano e, como administrador, abre a Cozinha mesmo sem kitchen", () => {
    const planoDoSuper = { ...planoStartSemKitchen, isSuperAdmin: true };
    expect(canAccessModule("kitchen", planoDoSuper)).toBe(true);
    expect(decidirAcessoCozinhaAdmin(superAdminKitchen, planoDoSuper).permitido).toBe(true);
    expect(decidirAcessoCozinhaAdmin(superAdminSemKitchen, planoDoSuper).permitido).toBe(true);
  });

  it("administrador da loja abre a Cozinha sem kitchen (telas externas do admin), mas o plano continua valendo", () => {
    expect(temPermissaoFuncionalCozinha(userAdminSemKitchen)).toBe(true);
    expect(decidirAcessoCozinhaAdmin(userAdminSemKitchen, planoComKitchen).permitido).toBe(true);
    expect(decidirAcessoCozinhaAdmin(userAdminSemKitchen, planoStartSemKitchen).estado).toBe(ACESSO_COZINHA.BLOQUEADO_PLANO);
  });

  it("menu e CommandPalette usam a mesma decisão", () => {
    const peloMenu = aoAcionarCozinhaAdmin(userAdminKitchen, planoStartSemKitchen, criarAcoes({ setorId: 3 }).acoes);
    const pelaBusca = aoAcionarCozinhaAdmin(userAdminKitchen, planoStartSemKitchen, criarAcoes({ setorId: 3 }).acoes);
    expect(peloMenu).toEqual(pelaBusca);
    expect(peloMenu.navegou).toBe(false);
    expect(peloMenu.estado).toBe(ACESSO_COZINHA.BLOQUEADO_PLANO);

    const soAbrir = () => ({ abrirPainel: () => {} });
    const okMenu = aoAcionarCozinhaAdmin(userAdminKitchen, planoComKitchen, soAbrir());
    const okBusca = aoAcionarCozinhaAdmin(userAdminKitchen, planoComKitchen, soAbrir());
    expect(okMenu.estado).toBe(okBusca.estado);
    expect(okMenu.navegou).toBe(true);
  });

  it("rota resolvida permanece /admin/cozinha", () => {
    expect(ADMIN_COZINHA_NAV.rota).toBe("/admin/cozinha");
    expect(rotaAdminCozinha()).toBe("/admin/cozinha");
    expect(rotaAdminCozinha(4)).toBe("/admin/cozinha?setorId=4");
    expect(rotaAdminCozinha(null)).toBe("/admin/cozinha");
  });

  it("busca é case-insensitive", () => {
    const secoes = montarSecoesBuscaAdmin(menuAdminRelevanteParaTeste(), { user: userAdminKitchen, planoCtx: planoComKitchen });
    expect(filtrarBuscaTelas(secoes, "cozinha").map((i) => i.id)).toEqual(["kitchen"]);
    expect(filtrarBuscaTelas(secoes, "COZINHA").map((i) => i.label)).toEqual(["Cozinha"]);
    expect(filtrarBuscaTelas(secoes, "CoZiNhA")).toHaveLength(1);
    expect(filtrarBuscaTelas(secoes, "operação").some((i) => i.id === "kitchen")).toBe(true);
  });

  it("registro contém uma única Cozinha no grupo Operação", () => {
    const menu = menuAdminRelevanteParaTeste();
    expect(itensCozinhaDoMenu(menu)).toEqual([{ id: "kitchen", label: "Cozinha" }]);
    const operacao = menu.find((g) => g.grupo === ADMIN_COZINHA_NAV.grupo);
    expect(operacao.itens.filter((i) => i.id === "kitchen")).toHaveLength(1);
    expect(ADMIN_COZINHA_NAV.grupo).toBe("Operação");
    expect(ADMIN_COZINHA_NAV.label).toBe("Cozinha");
    expect(ADMIN_COZINHA_NAV.id).toBe("kitchen");
  });

  it("demais itens relevantes permanecem intactos", () => {
    const ids = (itens) => itens.map((i) => i.id);
    expect(ids(ADMIN_VISAO_GERAL_ITENS)).toEqual(["dashboard", "copiloto", "relatorios"]);
    expect(ids(ADMIN_OPERACAO_ITENS)).toEqual([
      "mesas", "comandas-gestao", "comandas", "chamados", "kitchen",
      "setores", "setor-impressoras", "impressoes",
    ]);
    // Operação Mobile e Acessos Operacionais saíram do menu (o app do celular continua em /operacional).
    expect(ids(ADMIN_OPERACAO_ITENS)).not.toContain("operacaomobile");
    expect(ids(ADMIN_OPERACAO_ITENS)).not.toContain("acessosop");
    expect(ids(ADMIN_GESTAO_ITENS)).toEqual([
      "products", "categorias", "promocoes",
      "cupons", "crm", "fidelidade", "cardapioqr", "cardapioext", "entregadores", "ifood",
    ]);
    // Telas fiscais saíram de Gestão para o grupo Fiscal, com os MESMOS ids (permissões intactas).
    expect(ids(ADMIN_FISCAL_ITENS)).toEqual([
      "painel-fiscal", "monitor-sefaz", "notas-fiscais", "vendas-sem-nota", "cancelamento-nfce",
      "cancelamento-nfe", "xmls-fiscais", "dados-fiscais-empresa", "emissao-fiscal", "config-fiscal",
      "tributos-ibpt", "testes-fiscais", "fiscal", "como-funciona-fiscal",
    ]);
  });

  it("decisão negada não autoriza atualização de setor", () => {
    const porPermissao = navegar(userSemKitchen, planoComKitchen, 99);
    const porPlano = navegar(userKitchen, planoStartSemKitchen, 99);
    expect(porPermissao.registro.setores).toEqual([]);
    expect(porPlano.registro.setores).toEqual([]);
  });

  it("URL direta aplica as duas dimensões e não define setor se negada", () => {
    const negado = resolverComSetor5(userSemKitchen, planoComKitchen, true);
    expect(negado.acao).toBe("fallback");
    expect(negado.setor).toBeNull();

    const bloqueioNoAdmin = resolverComSetor5(userAdminKitchen, planoStartSemKitchen, true);
    expect(bloqueioNoAdmin.acao).toBe("admin_bloqueado");
    expect(bloqueioNoAdmin.setor).toBeNull();

    const bloqueioNoPainel = resolverComSetor5(userKitchen, planoStartSemKitchen, false);
    expect(bloqueioNoPainel.acao).toBe("painel_bloqueado");
    expect(bloqueioNoPainel.setor).toBeNull();

    const liberado = resolverComSetor5(userKitchen, planoComKitchen, false);
    expect(liberado.acao).toBe("abrir");
    expect(liberado.setor).toBe(5);
  });

  it("busca marca bloqueio de plano na Cozinha sem omitir o resultado", () => {
    const secoes = montarSecoesBuscaAdmin(menuAdminRelevanteParaTeste(), { user: userAdminKitchen, planoCtx: planoStartSemKitchen });
    expect(filtrarBuscaTelas(secoes, "cozinha")).toEqual([
      expect.objectContaining({ id: "kitchen", label: "Cozinha", grupo: "Operação", blocked: true }),
    ]);
  });

  it("empresa sem assinatura continua permissiva (Burger Station / legado)", () => {
    const ctx = montarContextoPlanoCozinha(userKitchen, { assinaturas: [], planos: [], planoModulos: [] });
    expect(ctx.assinatura).toBeNull();
    expect(decidirAcessoCozinhaAdmin(userKitchen, ctx).permitido).toBe(true);
  });

  it("deep-link do super admin usa lojaContexto já validado (Burger Station)", () => {
    const ctx = montarContextoPlanoCozinha(superAdminKitchen, {
      lojaContexto: 4,
      assinaturas: [{ lojaId: 4, planoId: 2 }],
      planos: [{ id: 2, slug: "profissional" }],
      planoModulos: [moduloLiberado(2, "kitchen")],
    });
    expect(ctx.assinatura).toEqual({ lojaId: 4, planoId: 2 });
    expect(ctx.isSuperAdmin).toBe(true);
    expect(decidirAcessoCozinhaAdmin(superAdminKitchen, ctx).permitido).toBe(true);
  });

  it("módulo kitchen não está na lista sempre-livre e o rótulo permanece Cozinha", () => {
    expect(MODULOS_LABEL.kitchen).toBe("Cozinha");
    expect(MODULOS_SEMPRE_LIVRES).not.toContain("kitchen");
  });
});

describe("REL-02D: clique real no menu e seleção na busca (mesmo helper)", () => {
  let raiz;
  let container;

  afterEach(() => {
    if (raiz) act(() => raiz.unmount());
    container?.remove();
    raiz = null;
    container = null;
  });

  /** Renderiza o botão do menu e os resultados da busca "cozinha", todos ligados ao mesmo helper. */
  function montar({ user, planoCtx }) {
    container = document.createElement("div");
    document.body.appendChild(container);
    raiz = createRoot(container);
    const { acoes, registro } = criarAcoes({ setorId: 8 });

    const secoes = montarSecoesBuscaAdmin(menuAdminRelevanteParaTeste(), { user, planoCtx });
    const resultados = filtrarBuscaTelas(secoes, "cozinha");
    const aoClicar = () => aoAcionarCozinhaAdmin(user, planoCtx, acoes);

    function Harness() {
      return createElement(
        "div",
        null,
        createElement("button", { type: "button", "data-nav": "menu-cozinha", onClick: aoClicar }, "Cozinha"),
        ...resultados.map((item) => createElement("button", {
          type: "button",
          "data-nav": "palette-cozinha",
          "data-blocked": item.blocked ? "1" : "0",
          onClick: aoClicar,
        }, item.label)),
      );
    }

    act(() => raiz.render(createElement(Harness)));
    return registro;
  }

  const botao = (nav) => container.querySelector(`[data-nav="${nav}"]`);

  it("clique no menu e seleção na CommandPalette abrem quando permitido", () => {
    const registro = montar({ user: userAdminKitchen, planoCtx: planoComKitchen });
    expect(botao("menu-cozinha").textContent).toBe("Cozinha");
    expect(botao("palette-cozinha").textContent).toBe("Cozinha");
    expect(botao("palette-cozinha").getAttribute("data-blocked")).toBe("0");

    act(() => botao("menu-cozinha").click());
    act(() => botao("palette-cozinha").click());
    expect(registro.aberturas).toBe(2);
    expect(registro.setores).toEqual([8, 8]);
    expect(registro.semPermissao).toBe(0);
    expect(registro.bloqueadoPlano).toBe(0);
  });

  it("clique no menu e seleção na CommandPalette não abrem quando o plano bloqueia", () => {
    const registro = montar({ user: userAdminKitchen, planoCtx: planoStartSemKitchen });
    expect(botao("palette-cozinha").getAttribute("data-blocked")).toBe("1");

    act(() => botao("menu-cozinha").click());
    act(() => botao("palette-cozinha").click());
    expect(registro.aberturas).toBe(0);
    expect(registro.setores).toEqual([]);
    expect(registro.bloqueadoPlano).toBe(2);
  });

  it("clique no menu não abre e não atualiza setor sem permissão funcional", () => {
    const registro = montar({ user: userSemKitchen, planoCtx: planoComKitchen });
    act(() => botao("menu-cozinha").click());
    expect(registro.aberturas).toBe(0);
    expect(registro.setores).toEqual([]);
    expect(registro.semPermissao).toBe(1);
  });
});

describe("REL-02D: invariáveis estruturais (texto de App.jsx; wiring do SPA monolítico)", () => {
  const app = readFileSync("src/App.jsx", "utf8");
  // A definição do menu (grupos e itens) saiu do App e vive em src/app/menuDoAdmin.jsx.
  const menuDoAdmin = readFileSync("src/app/menuDoAdmin.jsx", "utf8");
  const login = readFileSync("src/lib/appLogin.js", "utf8");
  const icones = readFileSync("src/components/PrimeIcons.jsx", "utf8");

  it("menu Operação usa ADMIN_COZINHA_NAV + IconCozinha uma única vez", () => {
    const itemDaCozinha = /entrada\(ADMIN_COZINHA_NAV\.id, <IconCozinha \/>, ADMIN_COZINHA_NAV\.label\)/g;
    expect((menuDoAdmin.match(itemDaCozinha) || []).length).toBe(1);
    expect(menuDoAdmin).toContain('grupo("Operação", operacao)');
    expect(icones).toContain("export const IconCozinha");
    expect(typeof IconCozinha).toBe("function");
    expect(app).not.toContain('setAdminSection("kitchen")');
    expect(app).not.toContain('"/admin/kitchen"');
  });

  it("menu, busca e rota convergem em aoAcionarCozinhaAdmin / resolverRotaAdminCozinha", () => {
    for (const trecho of ["aoAcionarCozinhaAdmin(", "filtrarBuscaTelas(", "montarSecoesBuscaAdmin(", "acessoCozinha.podeRenderizarPainel"]) {
      expect(app, trecho).toContain(trecho);
    }
    // A rota da cozinha agora é resolvida no login extraído, não mais dentro do App.
    expect(`${app}\n${login}`).toContain("resolverRotaAdminCozinha(");
  });

  it("ordem dos demais itens do grupo Operação permanece no markup do menu", () => {
    const inicio = menuDoAdmin.indexOf("const operacao = [");
    expect(inicio).toBeGreaterThan(-1);
    const fim = menuDoAdmin.indexOf("const gestao = [", inicio);
    const bloco = menuDoAdmin.slice(inicio, fim);
    const idsNoMarkup = [...bloco.matchAll(/entrada\((?:ADMIN_COZINHA_NAV\.id|"([^"]+)")/g)]
      .map((m) => m[1] || ADMIN_COZINHA_NAV.id);
    expect(idsNoMarkup).toEqual(ADMIN_OPERACAO_ITENS.map((i) => i.id));
  });
});

describe("Cozinha: detalhes dos auxiliares de navegação", () => {
  it.each([
    ["número", "?setorId=7", 7],
    ["texto", "?setorId=abc", "abc"],
    ["valor vazio", "?setorId=", null],
    ["sem argumento", undefined, null],
  ])("lê o setor da URL (%s)", (_rotulo, search, esperado) => {
    expect(parseSetorIdCozinha(search)).toBe(esperado);
  });

  it("busca vazia devolve a própria lista; o que não é lista vira vazio", () => {
    const lista = [{ label: "A" }];
    expect(filtrarBuscaTelas(lista, "  ")).toBe(lista);
    expect(filtrarBuscaTelas(null, "a")).toEqual([]);
  });

  it("contexto do plano filtra as liberações da loja e sem usuário a busca não bloqueia", () => {
    const ctx = montarContextoPlanoCozinha(superAdminKitchen, { liberacoes: [{ lojaId: 1 }, { lojaId: null }] });
    expect(ctx).toMatchObject({ assinatura: null, isSuperAdmin: true, liberacoes: [{ lojaId: null }] });
    const semUsuario = montarSecoesBuscaAdmin(menuAdminRelevanteParaTeste(), { planoCtx: planoStartSemKitchen });
    expect(semUsuario.some((s) => s.blocked)).toBe(false);
    expect(montarSecoesBuscaAdmin()).toEqual([]);
    expect(executarNavegacaoCozinha(null)).toEqual({
      navegou: false, setorAtualizado: false, estado: ACESSO_COZINHA.NEGADO_PERMISSAO,
    });
  });
});
