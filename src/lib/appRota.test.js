// Caracterização de aplicarRotaDoApp: compara, com milhares de entradas, a
// versão extraída com uma CÓPIA TEXTUAL da aplicarRota que ficava dentro do
// App.jsx (commit b0bf20a1). Vale: mesmas chamadas aos setters/funções do ctx,
// na mesma ordem, e mesmo valor de retorno.
import { describe, expect, it } from "vitest";
import { aplicarRotaDoApp, irParaFallbackSeguroDoApp } from "./appRota";
import { ADMIN_COZINHA_NAV, montarContextoPlanoCozinha, resolverRotaAdminCozinha } from "./adminCozinhaNav";
import { classificarPathname, pathRotaSegura, rotaDoEstado } from "./historicoNavegacao";
import { ehIdRelatorioValido } from "./relatoriosNav";
import { podeAbrirTela } from "./telasExternasAdmin.js";

// ── Referência: cópia textual do App.jsx antigo ─────────────────────────
function criarAntigo(ctx) {
  const {
    setActiveTab, setAdminSection, setOpmobileTab, setRelatorioSub, setCozinhaBloqueadaPlano, setCozinhaSetorInicial,
    lojaContexto, assinaturas, planos, planoModulos, liberacoes, opmobileTab,
    canAccess, temAcessoOperacional, abaInicialDoUsuario, ehDominioProducao,
  } = ctx;
  const SECOES_SUPERADMIN = ctx.secoesSuperAdmin;
  // ----- início da cópia -----
  function rotaSeguraFallback(user) {
    return abaInicialDoUsuario(user);
  }
  function irParaFallbackSeguro(user) {
    const alvo = rotaSeguraFallback(user);
    if (alvo === "admin") setAdminSection("dashboard");
    setActiveTab(alvo);
    return pathRotaSegura(alvo);
  }
  function aplicarRota(pathname, search, user) {
    const classe = classificarPathname(pathname);
    if (classe.tipo === "admin_cozinha") {
      const rotaCozinha = resolverRotaAdminCozinha({
        user,
        search,
        planoCtx: montarContextoPlanoCozinha(user, { lojaContexto, assinaturas, planos, planoModulos, liberacoes }),
        temAcessoAdmin: canAccess(user, "admin"),
      });
      if (rotaCozinha.acao === "fallback") {
        return { aceita: false, path: irParaFallbackSeguro(user) };
      }
      if (rotaCozinha.acao === "admin_bloqueado") {
        setCozinhaBloqueadaPlano(true);
        setActiveTab("admin");
        return { aceita: true, path: ADMIN_COZINHA_NAV.rota, bloqueadaPlano: true };
      }
      if (rotaCozinha.acao === "painel_bloqueado") {
        setCozinhaBloqueadaPlano(true);
        setActiveTab("kitchen");
        return { aceita: true, path: ADMIN_COZINHA_NAV.rota, bloqueadaPlano: true };
      }
      setCozinhaSetorInicial(rotaCozinha.setor);
      setCozinhaBloqueadaPlano(false);
      setActiveTab("kitchen");
      return { aceita: true, path: rotaDoEstado("kitchen", "dashboard", rotaCozinha.setor) };
    }
    if (classe.tipo === "admin" || classe.tipo === "admin_raiz") {
      if (!canAccess(user, "admin")) {
        return { aceita: false, path: irParaFallbackSeguro(user) };
      }
      const seg = classe.tipo === "admin_raiz" ? "dashboard" : classe.secao;
      if ((SECOES_SUPERADMIN.includes(seg) && !user?.superAdmin) || ((seg === "atualizar-producao" || seg === "ifood") && ehDominioProducao())) {
        setAdminSection("dashboard");
        setActiveTab("admin");
        return { aceita: false, path: rotaDoEstado("admin", "dashboard") };
      }
      const sub = seg === "relatorios" ? (ehIdRelatorioValido(classe.sub) ? classe.sub : "geral") : null;
      if (seg === "relatorios") setRelatorioSub(sub);
      setAdminSection(seg);
      setActiveTab("admin");
      return { aceita: true, path: rotaDoEstado("admin", seg, null, null, sub) };
    }
    if (classe.tipo === "operacional") {
      if (!temAcessoOperacional(user)) {
        return { aceita: false, path: irParaFallbackSeguro(user) };
      }
      const opTab = classe.sub || "central";
      setOpmobileTab(opTab);
      setActiveTab("opmobile");
      return { aceita: true, path: rotaDoEstado("opmobile", "dashboard", null, opTab) };
    }
    if (classe.tipo === "app_raiz") {
      return { aceita: true, path: irParaFallbackSeguro(user) };
    }
    if (classe.tipo === "app") {
      const seg = classe.seg;
      const alvo = seg === "painel" ? "panel" : seg === "caixa" ? "cashier" : seg === "operacao" ? "opmobile" : "tablet";
      const liberado = alvo === "opmobile" ? temAcessoOperacional(user)
        : alvo === "tablet" ? (canAccess(user, "tablet") && !canAccess(user, "admin"))
        : podeAbrirTela(user, alvo);
      if (!liberado) {
        return { aceita: false, path: irParaFallbackSeguro(user) };
      }
      setActiveTab(alvo);
      return { aceita: true, path: rotaDoEstado(alvo, "dashboard", null, opmobileTab) };
    }
    return { aceita: false, path: null, manterTela: true };
  }
  // ----- fim da cópia -----
  return { aplicarRota, irParaFallbackSeguro };
}

// ── Gerador de cenários ─────────────────────────────────────────────────
function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const SECOES_SUPER = ["integracoes", "controle-acessos", "audiencia-landing", "atualizar-producao", "monitoramento-banco", "licencas", "central-fiscal", "lojas", "auditoria", "ambientes", "manutencao"];
const PATHS = [
  "/", "", "/login", "/admin", "/admin/", "/admin/dashboard", "/admin/cozinha", "/admin/mesas", "/admin/products", "/admin/ifood",
  "/admin/atualizar-producao", "/admin/relatorios", "/admin/relatorios/vendas", "/admin/relatorios/estoque", "/admin/relatorios/cupom-mesa-comanda",
  "/admin/relatorios/inexistente", "/admin/relatorios/", "/admin/inexistente", "/admin/../app/caixa", "/admin//mesas",
  "/operacional", "/operacional/", "/operacional/pedidos", "/operacional/cozinha", "/operacional/bar", "/operacional/caixa", "/operacional/entregas", "/operacional/xx",
  "/app", "/app/", "/app/painel", "/app/caixa", "/app/tablet", "/app/operacao", "/app/outra", "/app/caixa/extra", "/app/CAIXA",
  "/x", "/ADMIN/dashboard", "/admin/dashboard/", "/admin/dashboard?x=1", "//", "..", "/app/../admin", null, undefined, 42, {}, [],
  ...SECOES_SUPER.map((s) => `/admin/${s}`),
];
const SEARCHES = ["", "?", "?setorId=3", "?setorId=abc", "?setorId=", "?setorId=0", "?setorId=3&x=1", "?x=1", "setorId=2", "?setorId=%00", "?setorId=1e3", undefined, null];
const IDS = ["admin", "tablet", "kitchen", "panel", "cashier", "mesas", "op_pedidos", "op_cozinha", "op_bar", "op_caixa", "op_managed", "x"];

function sortearUsuario(r) {
  const k = r();
  if (k < 0.04) return null;
  if (k < 0.06) return undefined;
  const accessIds = IDS.filter(() => r() < 0.3);
  const u = { active: r() < 0.9 ? true : (r() < 0.5 ? false : undefined), superAdmin: r() < 0.15, accessIds, lojaId: r() < 0.7 ? 1 : (r() < 0.5 ? 2 : null) };
  if (r() < 0.05) delete u.accessIds;
  return u;
}
function sortearEstado(r) {
  const planos = [{ id: 1, slug: "basico" }, { id: 2, slug: "personalizado" }];
  const planoModulos = r() < 0.5
    ? [{ planoId: 1, moduloSlug: "mesas", podeAcessar: true }, ...(r() < 0.5 ? [{ planoId: 1, moduloSlug: "kitchen", podeAcessar: true }] : [])]
    : [];
  const assinaturas = [{ lojaId: 1, planoId: r() < 0.7 ? 1 : 2 }, { lojaId: 2, planoId: 9 }].filter(() => r() < 0.8);
  return { planos, planoModulos, assinaturas, liberacoes: [], lojaContexto: r() < 0.5 ? 1 : (r() < 0.5 ? 2 : null), opmobileTab: ["central", "pedidos", "bar", null][Math.floor(r() * 4)] };
}

function criarCtx(estado, flags, log) {
  const reg = (nome) => (...a) => { log.push([nome, ...a]); };
  return {
    ...estado,
    setActiveTab: reg("setActiveTab"),
    setAdminSection: reg("setAdminSection"),
    setOpmobileTab: reg("setOpmobileTab"),
    setRelatorioSub: reg("setRelatorioSub"),
    setCozinhaBloqueadaPlano: reg("setCozinhaBloqueadaPlano"),
    setCozinhaSetorInicial: reg("setCozinhaSetorInicial"),
    canAccess: (u, id) => { log.push(["canAccess", id]); return Boolean(u && u.active && u.accessIds?.includes(id)); },
    temAcessoOperacional: (u) => { log.push(["temAcessoOperacional"]); return Boolean(u?.active && u.accessIds?.some((i) => i.startsWith("op_") && i !== "op_managed")); },
    abaInicialDoUsuario: (u) => {
      log.push(["abaInicialDoUsuario"]);
      if (!u || !u.active) return "blocked";
      const ids = u.accessIds || [];
      if (u.superAdmin || ids.includes("admin")) return "admin";
      for (const id of ["tablet", "kitchen", "panel", "cashier"]) if (ids.includes(id)) return id;
      return ids.some((i) => i.startsWith("op_")) ? "opmobile" : "blocked";
    },
    ehDominioProducao: () => { log.push(["ehDominioProducao"]); return flags.producao; },
    secoesSuperAdmin: SECOES_SUPER,
  };
}

describe("aplicarRotaDoApp x aplicarRota antiga", () => {
  it("mesmas chamadas e mesmo retorno em ~20 mil entradas", () => {
    const r = prng(12345);
    const vistos = new Set();
    for (let i = 0; i < 20000; i++) {
      const pathname = PATHS[Math.floor(r() * PATHS.length)];
      const search = SEARCHES[Math.floor(r() * SEARCHES.length)];
      const user = sortearUsuario(r);
      const estado = sortearEstado(r);
      const flags = { producao: r() < 0.5 };
      const logA = []; const logN = [];
      const ctxA = criarCtx(estado, flags, logA); const ctxN = criarCtx(estado, flags, logN);
      const antigo = criarAntigo(ctxA);
      const retA = antigo.aplicarRota(pathname, search, user);
      const retN = aplicarRotaDoApp(pathname, search, user, ctxN);
      expect(retN).toEqual(retA);
      expect(logN).toEqual(logA);
      vistos.add(JSON.stringify([retA.aceita, retA.path, retA.bloqueadaPlano, retA.manterTela]));
    }
    // sanidade: os cenários cobrem aceita/negada/bloqueio de plano/manterTela
    const lista = [...vistos].map((v) => JSON.parse(v));
    expect(lista.some((v) => v[2] === true)).toBe(true);
    expect(lista.some((v) => v[3] === true)).toBe(true);
    expect(lista.some((v) => v[0] === true)).toBe(true);
    expect(lista.some((v) => v[0] === false && v[1])).toBe(true);
  });

  it("irParaFallbackSeguroDoApp = irParaFallbackSeguro antigo", () => {
    const r = prng(7);
    for (let i = 0; i < 2000; i++) {
      const user = sortearUsuario(r);
      const estado = sortearEstado(r);
      const logA = []; const logN = [];
      const retA = criarAntigo(criarCtx(estado, { producao: false }, logA)).irParaFallbackSeguro(user);
      const retN = irParaFallbackSeguroDoApp(user, criarCtx(estado, { producao: false }, logN));
      expect(retN).toBe(retA);
      expect(logN).toEqual(logA);
    }
  });
});
