// Caracterização de aplicarRotaDoApp / irParaFallbackSeguroDoApp.
//
// A "referência" abaixo reproduz a decisão de rota que ficava embutida no
// App.jsx (commit b0bf20a1). Cada cenário sorteado roda na referência e na
// versão extraída com contextos independentes; as duas precisam produzir o
// mesmo retorno E a mesma sequência de chamadas aos setters/permissões.
import { describe, expect, it } from "vitest";
import { aplicarRotaDoApp, irParaFallbackSeguroDoApp } from "./appRota";
import { ADMIN_COZINHA_NAV, montarContextoPlanoCozinha, resolverRotaAdminCozinha } from "./adminCozinhaNav";
import { classificarPathname, pathRotaSegura, rotaDoEstado } from "./historicoNavegacao";
import { ehIdRelatorioValido } from "./relatoriosNav";
import { podeAbrirTela } from "./telasExternasAdmin.js";

// ── Referência (decisão original do App) ────────────────────────────────
function montarReferencia(ctx) {
  const SECOES_SUPERADMIN = ctx.secoesSuperAdmin;

  function fallbackSeguro(user) {
    const alvo = ctx.abaInicialDoUsuario(user);
    if (alvo === "admin") ctx.setAdminSection("dashboard");
    ctx.setActiveTab(alvo);
    return pathRotaSegura(alvo);
  }
  const recusar = (user) => ({ aceita: false, path: fallbackSeguro(user) });

  function resolverCozinha(search, user) {
    const rota = resolverRotaAdminCozinha({
      user,
      search,
      planoCtx: montarContextoPlanoCozinha(user, {
        lojaContexto: ctx.lojaContexto,
        assinaturas: ctx.assinaturas,
        planos: ctx.planos,
        planoModulos: ctx.planoModulos,
        liberacoes: ctx.liberacoes,
      }),
      temAcessoAdmin: ctx.canAccess(user, "admin"),
    });
    if (rota.acao === "fallback") return recusar(user);
    if (rota.acao === "admin_bloqueado") {
      ctx.setCozinhaBloqueadaPlano(true);
      ctx.setActiveTab("admin");
      return { path: ADMIN_COZINHA_NAV.rota, aceita: true, bloqueadaPlano: true };
    }
    if (rota.acao === "painel_bloqueado") {
      ctx.setCozinhaBloqueadaPlano(true);
      ctx.setActiveTab("kitchen");
      return { path: ADMIN_COZINHA_NAV.rota, aceita: true, bloqueadaPlano: true };
    }
    ctx.setCozinhaSetorInicial(rota.setor);
    ctx.setCozinhaBloqueadaPlano(false);
    ctx.setActiveTab("kitchen");
    return { aceita: true, path: rotaDoEstado("kitchen", "dashboard", rota.setor) };
  }

  function resolverAdmin(classe, user) {
    if (!ctx.canAccess(user, "admin")) return recusar(user);
    const secao = classe.tipo === "admin_raiz" ? "dashboard" : classe.secao;
    const restritaAoSuper = SECOES_SUPERADMIN.includes(secao) && !user?.superAdmin;
    // Curto-circuito importa: ehDominioProducao só é consultado se o resto não bloqueou.
    const ehSecaoDeProducao = secao === "atualizar-producao" || secao === "ifood";
    if (restritaAoSuper || (ehSecaoDeProducao && ctx.ehDominioProducao())) {
      ctx.setAdminSection("dashboard");
      ctx.setActiveTab("admin");
      return { path: rotaDoEstado("admin", "dashboard"), aceita: false };
    }
    const sub = secao === "relatorios" ? (ehIdRelatorioValido(classe.sub) ? classe.sub : "geral") : null;
    if (secao === "relatorios") ctx.setRelatorioSub(sub);
    ctx.setAdminSection(secao);
    ctx.setActiveTab("admin");
    return { aceita: true, path: rotaDoEstado("admin", secao, null, null, sub) };
  }

  function resolverOperacional(classe, user) {
    if (!ctx.temAcessoOperacional(user)) return recusar(user);
    const aba = classe.sub || "central";
    ctx.setOpmobileTab(aba);
    ctx.setActiveTab("opmobile");
    return { aceita: true, path: rotaDoEstado("opmobile", "dashboard", null, aba) };
  }

  function resolverApp(classe, user) {
    const destinos = { painel: "panel", caixa: "cashier", operacao: "opmobile" };
    const alvo = destinos[classe.seg] ?? "tablet";
    let liberado;
    if (alvo === "opmobile") liberado = ctx.temAcessoOperacional(user);
    else if (alvo === "tablet") liberado = ctx.canAccess(user, "tablet") && !ctx.canAccess(user, "admin");
    else liberado = podeAbrirTela(user, alvo);
    if (!liberado) return recusar(user);
    ctx.setActiveTab(alvo);
    return { aceita: true, path: rotaDoEstado(alvo, "dashboard", null, ctx.opmobileTab) };
  }

  function aplicarRota(pathname, search, user) {
    const classe = classificarPathname(pathname);
    // Cada tipo de rota é resolvido por uma função própria.
    switch (classe.tipo) {
      case "admin_cozinha": return resolverCozinha(search, user);
      case "admin":
      case "admin_raiz": return resolverAdmin(classe, user);
      case "operacional": return resolverOperacional(classe, user);
      case "app_raiz": return { aceita: true, path: fallbackSeguro(user) };
      case "app": return resolverApp(classe, user);
      default: return { aceita: false, path: null, manterTela: true };
    }
  }
  return { aplicarRota, irParaFallbackSeguro: fallbackSeguro };
}

// ── Cenários sorteados ──────────────────────────────────────────────────
function criarSorteador(semente) {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6D2B79F5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const escolher = (sorteio, lista) => lista[Math.floor(sorteio() * lista.length)];

const SECOES_SUPER = [
  "integracoes", "controle-acessos", "audiencia-landing", "atualizar-producao", "monitoramento-banco",
  "licencas", "central-fiscal", "lojas", "auditoria", "ambientes", "manutencao",
];
const CAMINHOS = [
  "/", "", "/login",
  "/admin", "/admin/", "/admin/dashboard", "/admin/cozinha", "/admin/mesas", "/admin/products", "/admin/ifood",
  "/admin/atualizar-producao", "/admin/relatorios", "/admin/relatorios/vendas", "/admin/relatorios/estoque",
  "/admin/relatorios/cupom-mesa-comanda", "/admin/relatorios/inexistente", "/admin/relatorios/",
  "/admin/inexistente", "/admin/../app/caixa", "/admin//mesas",
  "/operacional", "/operacional/", "/operacional/pedidos", "/operacional/cozinha", "/operacional/bar",
  "/operacional/caixa", "/operacional/entregas", "/operacional/xx",
  "/app", "/app/", "/app/painel", "/app/caixa", "/app/tablet", "/app/operacao", "/app/outra",
  "/app/caixa/extra", "/app/CAIXA",
  "/x", "/ADMIN/dashboard", "/admin/dashboard/", "/admin/dashboard?x=1", "//", "..", "/app/../admin",
  null, undefined, 42, {}, [],
  ...SECOES_SUPER.map((secao) => `/admin/${secao}`),
];
const QUERIES = [
  "", "?", "?setorId=3", "?setorId=abc", "?setorId=", "?setorId=0", "?setorId=3&x=1", "?x=1", "setorId=2",
  "?setorId=%00", "?setorId=1e3", undefined, null,
];
const PERMISSOES = [
  "admin", "tablet", "kitchen", "panel", "cashier", "mesas",
  "op_pedidos", "op_cozinha", "op_bar", "op_caixa", "op_managed", "x",
];

function sortearUsuario(sorteio) {
  const faixa = sorteio();
  if (faixa < 0.04) return null;
  if (faixa < 0.06) return undefined;
  const accessIds = PERMISSOES.filter(() => sorteio() < 0.3);
  const active = sorteio() < 0.9 ? true : (sorteio() < 0.5 ? false : undefined);
  const superAdmin = sorteio() < 0.15;
  const lojaId = sorteio() < 0.7 ? 1 : (sorteio() < 0.5 ? 2 : null);
  const usuario = { active, superAdmin, accessIds, lojaId };
  if (sorteio() < 0.05) delete usuario.accessIds;
  return usuario;
}

function sortearEstadoDoApp(sorteio) {
  const planos = [{ id: 1, slug: "basico" }, { id: 2, slug: "personalizado" }];
  const planoModulos = sorteio() < 0.5
    ? [
        { planoId: 1, moduloSlug: "mesas", podeAcessar: true },
        ...(sorteio() < 0.5 ? [{ planoId: 1, moduloSlug: "kitchen", podeAcessar: true }] : []),
      ]
    : [];
  const assinaturas = [
    { lojaId: 1, planoId: sorteio() < 0.7 ? 1 : 2 },
    { lojaId: 2, planoId: 9 },
  ].filter(() => sorteio() < 0.8);
  const lojaContexto = sorteio() < 0.5 ? 1 : (sorteio() < 0.5 ? 2 : null);
  const opmobileTab = ["central", "pedidos", "bar", null][Math.floor(sorteio() * 4)];
  return { planos, planoModulos, assinaturas, liberacoes: [], lojaContexto, opmobileTab };
}

/** Contexto com setters e permissões que apenas gravam o que foi chamado. */
function montarContexto(estadoDoApp, { producao }, chamadas) {
  const gravador = (nome) => (...args) => { chamadas.push([nome, ...args]); };
  return {
    ...estadoDoApp,
    setActiveTab: gravador("setActiveTab"),
    setAdminSection: gravador("setAdminSection"),
    setOpmobileTab: gravador("setOpmobileTab"),
    setRelatorioSub: gravador("setRelatorioSub"),
    setCozinhaBloqueadaPlano: gravador("setCozinhaBloqueadaPlano"),
    setCozinhaSetorInicial: gravador("setCozinhaSetorInicial"),
    canAccess: (user, id) => {
      chamadas.push(["canAccess", id]);
      return Boolean(user && user.active && user.accessIds?.includes(id));
    },
    temAcessoOperacional: (user) => {
      chamadas.push(["temAcessoOperacional"]);
      return Boolean(user?.active && user.accessIds?.some((id) => id.startsWith("op_") && id !== "op_managed"));
    },
    abaInicialDoUsuario: (user) => {
      chamadas.push(["abaInicialDoUsuario"]);
      if (!user || !user.active) return "blocked";
      const ids = user.accessIds ?? [];
      if (user.superAdmin || ids.includes("admin")) return "admin";
      const telaDireta = ["tablet", "kitchen", "panel", "cashier"].find((id) => ids.includes(id));
      if (telaDireta) return telaDireta;
      return ids.some((id) => id.startsWith("op_")) ? "opmobile" : "blocked";
    },
    ehDominioProducao: () => {
      chamadas.push(["ehDominioProducao"]);
      return producao;
    },
    secoesSuperAdmin: SECOES_SUPER,
  };
}

describe("aplicarRotaDoApp contra a decisão de rota original", () => {
  it("devolve o mesmo resultado e faz as mesmas chamadas em 20 mil cenários sorteados", () => {
    const sorteio = criarSorteador(12345);
    const desfechos = new Set();

    for (let n = 0; n < 20000; n++) {
      const pathname = escolher(sorteio, CAMINHOS);
      const search = escolher(sorteio, QUERIES);
      const user = sortearUsuario(sorteio);
      const estadoDoApp = sortearEstadoDoApp(sorteio);
      const flags = { producao: sorteio() < 0.5 };

      const chamadasRef = [];
      const chamadasReais = [];
      const esperado = montarReferencia(montarContexto(estadoDoApp, flags, chamadasRef)).aplicarRota(pathname, search, user);
      const obtido = aplicarRotaDoApp(pathname, search, user, montarContexto(estadoDoApp, flags, chamadasReais));

      expect(obtido).toEqual(esperado);
      expect(chamadasReais).toEqual(chamadasRef);
      desfechos.add(JSON.stringify([esperado.aceita, esperado.path, esperado.bloqueadaPlano, esperado.manterTela]));
    }

    // Sanidade: o sorteio precisa ter exercitado cada tipo de desfecho.
    const lista = [...desfechos].map((d) => JSON.parse(d));
    const algum = (teste) => lista.some(teste);
    expect(algum(([, , bloqueadaPlano]) => bloqueadaPlano === true)).toBe(true);
    expect(algum(([, , , manterTela]) => manterTela === true)).toBe(true);
    expect(algum(([aceita]) => aceita === true)).toBe(true);
    expect(algum(([aceita, path]) => aceita === false && path)).toBe(true);
  });

  it("irParaFallbackSeguroDoApp se comporta como o fallback original em 2 mil usuários", () => {
    const sorteio = criarSorteador(7);
    const flags = { producao: false };

    for (let n = 0; n < 2000; n++) {
      const user = sortearUsuario(sorteio);
      const estadoDoApp = sortearEstadoDoApp(sorteio);
      const chamadasRef = [];
      const chamadasReais = [];
      const esperado = montarReferencia(montarContexto(estadoDoApp, flags, chamadasRef)).irParaFallbackSeguro(user);
      const obtido = irParaFallbackSeguroDoApp(user, montarContexto(estadoDoApp, flags, chamadasReais));

      expect(obtido).toBe(esperado);
      expect(chamadasReais).toEqual(chamadasRef);
    }
  });
});
