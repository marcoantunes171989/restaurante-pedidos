// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R24 — Testes permanentes do lifecycle Realtime
// (bootstrap em src/App.jsx), LOTE 2: Formas de Pagamento e Caixa.
//
// Escopo estrito: apenas as duas assinaturas `escutarFormasPagamento`
// e `escutarCaixas` dentro do useEffect de bootstrap, e a preservação
// das guardas/ordem já existentes de Acessos (R21) e
// Produtos/Usuários/Pedidos (R23). Nenhuma outra assinatura do mesmo
// useEffect é coberta por garantia de lifecycle aqui.
//
// Mesma técnica do R21/R23 (tests/acessos-realtime-lifecycle.test.js,
// tests/realtime-bootstrap-core-lifecycle.test.js): extração AST
// literal do useEffect de bootstrap via @babel/parser, execução do
// código-fonte real via `new Function` + `with(scope)` — nenhuma
// reimplementação manual do algoritmo.
// ════════════════════════════════════════════════════════════

import { act } from "react";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parse } from "@babel/parser";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ────────────────────────────────────────────────────────────
// Extração AST do useEffect de bootstrap (App.jsx)
// ────────────────────────────────────────────────────────────

const APP_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/App.jsx");
const SOURCE = readFileSync(APP_PATH, "utf8");
const ast = parse(SOURCE, { sourceType: "module", plugins: ["jsx"] });

function findBootstrapEffectCallbacks(root) {
  const matches = [];
  const seen = new Set();
  function visit(node) {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (
      node.type === "CallExpression" &&
      node.callee?.type === "Identifier" &&
      node.callee.name === "useEffect" &&
      node.arguments?.length === 2 &&
      node.arguments[1].type === "ArrayExpression" &&
      node.arguments[1].elements.length === 0
    ) {
      const callback = node.arguments[0];
      if (typeof callback.start === "number" && typeof callback.end === "number") {
        const src = SOURCE.slice(callback.start, callback.end);
        if (/\bacessosCancelado\b/.test(src)) matches.push(callback);
      }
    }
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "start" || key === "end" || key === "range") continue;
      const value = node[key];
      if (value && typeof value === "object") visit(value);
    }
  }
  visit(root);
  return matches;
}

const EFFECT_MATCHES = findBootstrapEffectCallbacks(ast);
if (EFFECT_MATCHES.length !== 1) {
  throw new Error(
    `Extração literal falhou: esperado exatamente 1 useEffect(() => {...}, []) com a guarda ` +
    `"acessosCancelado" em src/App.jsx, encontrado ${EFFECT_MATCHES.length}. ` +
    `Se a guarda foi removida ou renomeada, este teste precisa ser revisado (não deve ser ignorado).`
  );
}

const EFFECT_SRC = SOURCE.slice(EFFECT_MATCHES[0].start, EFFECT_MATCHES[0].end);

const REQUIRED_MARKERS = [
  // R24 — guarda nova (Caixa e Formas de Pagamento)
  "if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch",
  "if (!acessosCancelado) { try { unsubs.push(escutarCaixas(setCaixas)); } catch",
  // R21/R23 — guardas anteriores que devem permanecer intactas
  "acessosCancelado ? null : escutarProdutos(setProducts)",
  "acessosCancelado ? null : escutarUsuarios(setUsers)",
  "acessosCancelado ? null : escutarAcessos(handleAcessosRemoto)",
  "acessosCancelado ? null : escutarPedidos(setOrders",
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R24 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Caixa/Formas de Pagamento/Acessos/` +
    "Produtos/Usuários/Pedidos pode ter sido removida ou alterada incompativelmente."
  );
}

// Outras chamadas escutar* do mesmo bootstrap: precisam permanecer
// SEM guarda (fora do escopo do R24) — regressão caso ganhem a guarda.
// escutarCategorias/escutarLojas foram removidos deste sentinel no R25A:
// o R25 adicionou guarda dupla (acessosCancelado) legitimamente a essas
// duas assinaturas, fora do escopo do R24 (Caixa/Formas de Pagamento).
const UNGUARDED_MARKERS = [];
for (const marker of UNGUARDED_MARKERS) {
  if (!EFFECT_SRC.includes(marker)) {
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R24) ausente: "${marker}".`);
  }
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23).
const KNOWN_GLOBALS = [
  "console", "Promise", "Map", "Set", "setTimeout", "clearTimeout",
  "sessionStorage", "Math", "JSON", "Array", "Object", "Error", "structuredClone",
];

function createScope(overrides) {
  return new Proxy({}, {
    has() { return true; },
    get(_target, prop) {
      if (typeof prop === "symbol") return undefined;
      if (Object.prototype.hasOwnProperty.call(overrides, prop)) return overrides[prop];
      if (KNOWN_GLOBALS.includes(prop)) return globalThis[prop];
      if (prop.startsWith("fetch")) return async () => [];
      if (prop.startsWith("escutar")) return () => () => {};
      if (prop.startsWith("set")) return () => {};
      return undefined;
    },
  });
}

function buildEffect(testOverrides = {}) {
  const overrides = {
    usandoSupabaseAuth: () => false,
    handleAcessosRemoto: () => {},
    ...testOverrides,
  };
  const scope = createScope(overrides);
  const factory = new Function("scope", `with (scope) { return (${EFFECT_SRC}); }`);
  return factory(scope);
}

function Harness({ effectFn }) {
  const effectFnRef = React.useRef(effectFn);
  React.useLayoutEffect(() => { effectFnRef.current = effectFn; });
  React.useEffect(() => effectFnRef.current(), []);
  return null;
}

let root;
let container;

function montar(effectFn) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(React.createElement(Harness, { effectFn })); });
}

function desmontar() {
  if (root) act(() => root.unmount());
  container?.remove();
  root = null;
  container = null;
}

afterEach(() => {
  desmontar();
});

async function flush(times = 80) {
  await act(async () => {
    for (let i = 0; i < times; i++) await Promise.resolve();
  });
}

function createDeferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function makeSpy() {
  const unsub = vi.fn();
  const spy = vi.fn(() => unsub);
  return { spy, unsub };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Caixa e Formas de Pagamento (R24)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch"
    );
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarCaixas(setCaixas)); } catch"
    );
  });

  it("preserva as guardas anteriores de Produtos/Usuários/Acessos/Pedidos (R21/R23)", () => {
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarProdutos(setProducts)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarUsuarios(setUsers)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarAcessos(handleAcessosRemoto)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarPedidos(setOrders");
  });
});

describe("R24-T1 — mount normal", () => {
  it("Formas de Pagamento e Caixa registram uma vez cada", async () => {
    const formas = makeSpy();
    const caixas = makeSpy();
    const effectFn = buildEffect({
      escutarFormasPagamento: formas.spy,
      escutarCaixas: caixas.spy,
    });
    montar(effectFn);
    await flush();
    expect(formas.spy).toHaveBeenCalledTimes(1);
    expect(caixas.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R24-T2 — unmount depois do registro", () => {
  it("ambos os unsubscribes são executados", async () => {
    const formas = makeSpy();
    const caixas = makeSpy();
    const effectFn = buildEffect({
      escutarFormasPagamento: formas.spy,
      escutarCaixas: caixas.spy,
    });
    montar(effectFn);
    await flush();
    expect(formas.unsub).not.toHaveBeenCalled();
    expect(caixas.unsub).not.toHaveBeenCalled();
    desmontar();
    expect(formas.unsub).toHaveBeenCalledTimes(1);
    expect(caixas.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R24-T3 — unmount antes da conclusão do bootstrap", () => {
  it("nenhum registro tardio das duas assinaturas", async () => {
    const formas = makeSpy();
    const caixas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarFormasPagamento: formas.spy,
      escutarCaixas: caixas.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(formas.spy).not.toHaveBeenCalled();
    expect(caixas.spy).not.toHaveBeenCalled();
  });
});

describe("R24-T4 — remount com bootstrap antigo ainda pendente", () => {
  it("nenhuma assinatura órfã de Caixa ou Pagamentos entre ciclos", async () => {
    const formasUnsubs = [];
    const caixasUnsubs = [];
    const makeTrackedSpy = (bucket) => vi.fn(() => {
      const u = vi.fn();
      bucket.push(u);
      return u;
    });

    const deferred = createDeferred();
    const formasSpy1 = makeTrackedSpy(formasUnsubs);
    const caixasSpy1 = makeTrackedSpy(caixasUnsubs);

    let effectFn = buildEffect({
      escutarFormasPagamento: formasSpy1,
      escutarCaixas: caixasSpy1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const formasSpy2 = makeTrackedSpy(formasUnsubs);
    const caixasSpy2 = makeTrackedSpy(caixasUnsubs);
    effectFn = buildEffect({
      escutarFormasPagamento: formasSpy2,
      escutarCaixas: caixasSpy2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(formasSpy1).not.toHaveBeenCalled();
    expect(caixasSpy1).not.toHaveBeenCalled();

    expect(formasSpy2).toHaveBeenCalledTimes(1);
    expect(caixasSpy2).toHaveBeenCalledTimes(1);

    desmontar();
    for (const u of [...formasUnsubs, ...caixasUnsubs]) {
      expect(u).toHaveBeenCalledTimes(1);
    }
  });
});

describe("R24-T5 — guard de Acessos (R21) preservado", () => {
  it("escutarAcessos não é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const acessosSpy = vi.fn(() => () => {});
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarAcessos: acessosSpy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(acessosSpy).not.toHaveBeenCalled();
  });
});

describe("R24-T6 — guardas de Produtos/Usuários/Pedidos (R23) preservadas", () => {
  it("nenhuma das três é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const produtos = makeSpy();
    const usuarios = makeSpy();
    const pedidos = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarProdutos: produtos.spy,
      escutarUsuarios: usuarios.spy,
      escutarPedidos: pedidos.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(produtos.spy).not.toHaveBeenCalled();
    expect(usuarios.spy).not.toHaveBeenCalled();
    expect(pedidos.spy).not.toHaveBeenCalled();
  });

  it("no caminho feliz, as três continuam registrando normalmente", async () => {
    const produtos = makeSpy();
    const usuarios = makeSpy();
    const pedidos = makeSpy();
    const effectFn = buildEffect({
      escutarProdutos: produtos.spy,
      escutarUsuarios: usuarios.spy,
      escutarPedidos: pedidos.spy,
    });
    montar(effectFn);
    await flush();
    expect(produtos.spy).toHaveBeenCalledTimes(1);
    expect(usuarios.spy).toHaveBeenCalledTimes(1);
    expect(pedidos.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R24-T7 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("Produtos, Usuários, Acessos, Pedidos, Formas de Pagamento, Categorias e Caixa nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarProdutos: () => { order.push("produtos"); return () => {}; },
      escutarUsuarios: () => { order.push("usuarios"); return () => {}; },
      escutarAcessos: () => { order.push("acessos"); return () => {}; },
      escutarPedidos: () => { order.push("pedidos"); return () => {}; },
      escutarFormasPagamento: () => { order.push("formasPagamento"); return () => {}; },
      escutarCategorias: () => { order.push("categorias"); return () => {}; },
      escutarCaixas: () => { order.push("caixas"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual([
      "produtos", "usuarios", "acessos", "pedidos",
      "formasPagamento", "categorias", "caixas",
    ]);
  });
});

describe("R24-T8 — outras chamadas escutar* não modificadas pelo R24", () => {
  it("escutarCategorias e escutarLojas continuam sendo chamados normalmente no mount, sem guarda", async () => {
    const categoriasSpy = vi.fn(() => () => {});
    const lojasSpy = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarCategorias: categoriasSpy,
      escutarLojas: lojasSpy,
    });
    montar(effectFn);
    await flush();
    expect(categoriasSpy).toHaveBeenCalledTimes(1);
    expect(lojasSpy).toHaveBeenCalledTimes(1);
  });
});

describe("R24-T9 — falha de fetch inicial não gera registro tardio", () => {
  it("fetch inicial lançando erro: cai no catch e nenhuma das duas assinaturas é criada", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const formas = makeSpy();
    const caixas = makeSpy();
    const effectFn = buildEffect({
      escutarFormasPagamento: formas.spy,
      escutarCaixas: caixas.spy,
      fetchProdutos: async () => { throw new Error("falha simulada de rede"); },
    });

    expect(() => montar(effectFn)).not.toThrow();
    await flush();

    expect(formas.spy).not.toHaveBeenCalled();
    expect(caixas.spy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe("R24-T10 — cleanup não executa unsubscribe inexistente", () => {
  it("unmount antes da conclusão do bootstrap não lança e não chama unsubscribe de nada ainda não registrado", async () => {
    const formas = makeSpy();
    const caixas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarFormasPagamento: formas.spy,
      escutarCaixas: caixas.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    expect(formas.unsub).not.toHaveBeenCalled();
    expect(caixas.unsub).not.toHaveBeenCalled();
  });
});

describe("R24-T11 — rerender não gera resubscribe indevido", () => {
  it("múltiplos renders do componente (sem remount) não causam resubscribe de Formas de Pagamento ou Caixa", async () => {
    const formas = makeSpy();
    const caixas = makeSpy();
    const effectFn = buildEffect({
      escutarFormasPagamento: formas.spy,
      escutarCaixas: caixas.spy,
    });
    montar(effectFn);
    await flush();
    expect(formas.spy).toHaveBeenCalledTimes(1);
    expect(caixas.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(formas.spy).toHaveBeenCalledTimes(1);
    expect(caixas.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R24-T12 — callbacks e argumentos idênticos aos originais", () => {
  it("escutarFormasPagamento recebe setFormasPagamento e escutarCaixas recebe setCaixas, exatamente", async () => {
    const setFormasPagamentoRef = vi.fn();
    const setCaixasRef = vi.fn();
    const formas = makeSpy();
    const caixas = makeSpy();
    const effectFn = buildEffect({
      escutarFormasPagamento: formas.spy,
      escutarCaixas: caixas.spy,
      setFormasPagamento: setFormasPagamentoRef,
      setCaixas: setCaixasRef,
    });
    montar(effectFn);
    await flush();

    expect(formas.spy).toHaveBeenCalledWith(setFormasPagamentoRef);
    expect(caixas.spy).toHaveBeenCalledWith(setCaixasRef);
  });
});
