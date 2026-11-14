// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R23 — Testes permanentes do lifecycle Realtime
// (bootstrap em src/App.jsx), LOTE 1: Produtos, Usuários e Pedidos.
//
// Escopo estrito: apenas as três assinaturas `escutarProdutos`,
// `escutarUsuarios` e `escutarPedidos` dentro do useEffect de
// bootstrap, e a preservação da ordem/guard já existente de Acessos
// (R21). Nenhuma outra assinatura do mesmo useEffect é coberta por
// garantia de lifecycle aqui.
//
// Mesma técnica do R21 (tests/acessos-realtime-lifecycle.test.js):
// extração AST literal do useEffect de bootstrap via @babel/parser,
// execução do código-fonte real via `new Function` + `with(scope)`
// — nenhuma reimplementação manual do algoritmo.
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
  "acessosCancelado ? null : escutarProdutos(setProducts)",
  "acessosCancelado ? null : escutarUsuarios(setUsers)",
  "acessosCancelado ? null : escutarAcessos(handleAcessosRemoto)",
  "acessosCancelado ? null : escutarPedidos(setOrders",
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R23 não encontrado no useEffect extraído: "${MISSING_MARKER}". ` +
    "A proteção de Produtos/Usuários/Acessos/Pedidos pode ter sido removida ou alterada incompativelmente."
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R20).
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
  it("o useEffect com a guarda acessosCancelado protege Produtos/Usuários/Acessos/Pedidos", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarProdutos(setProducts)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarUsuarios(setUsers)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarAcessos(handleAcessosRemoto)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarPedidos(setOrders");
    expect(EFFECT_SRC).toContain("acessosCancelado = true");
  });
});

describe("R23-T1 — mount normal", () => {
  it("Produtos, Usuários e Pedidos registram uma vez cada", async () => {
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

describe("R23-T2 — unmount após registro", () => {
  it("os três unsubscribes são executados", async () => {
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
    expect(produtos.unsub).not.toHaveBeenCalled();
    expect(usuarios.unsub).not.toHaveBeenCalled();
    expect(pedidos.unsub).not.toHaveBeenCalled();
    desmontar();
    expect(produtos.unsub).toHaveBeenCalledTimes(1);
    expect(usuarios.unsub).toHaveBeenCalledTimes(1);
    expect(pedidos.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R23-T3 — unmount antes da conclusão do bootstrap", () => {
  it("nenhuma das três assinaturas é registrada depois do cleanup", async () => {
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
});

describe("R23-T4 — remount após bootstrap pendente da montagem anterior", () => {
  it("nenhuma assinatura órfã de Produtos/Usuários/Pedidos entre ciclos", async () => {
    const produtosUnsubs = [];
    const usuariosUnsubs = [];
    const pedidosUnsubs = [];
    const makeTrackedSpy = (bucket) => vi.fn(() => {
      const u = vi.fn();
      bucket.push(u);
      return u;
    });

    const deferred = createDeferred();
    const produtosSpy1 = makeTrackedSpy(produtosUnsubs);
    const usuariosSpy1 = makeTrackedSpy(usuariosUnsubs);
    const pedidosSpy1 = makeTrackedSpy(pedidosUnsubs);

    let effectFn = buildEffect({
      escutarProdutos: produtosSpy1,
      escutarUsuarios: usuariosSpy1,
      escutarPedidos: pedidosSpy1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    // Resolve o bootstrap da montagem anterior SOMENTE depois do remount —
    // simula a corrida em que o fetch antigo conclui tarde.
    const produtosSpy2 = makeTrackedSpy(produtosUnsubs);
    const usuariosSpy2 = makeTrackedSpy(usuariosUnsubs);
    const pedidosSpy2 = makeTrackedSpy(pedidosUnsubs);
    effectFn = buildEffect({
      escutarProdutos: produtosSpy2,
      escutarUsuarios: usuariosSpy2,
      escutarPedidos: pedidosSpy2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(produtosSpy1).not.toHaveBeenCalled();
    expect(usuariosSpy1).not.toHaveBeenCalled();
    expect(pedidosSpy1).not.toHaveBeenCalled();

    expect(produtosSpy2).toHaveBeenCalledTimes(1);
    expect(usuariosSpy2).toHaveBeenCalledTimes(1);
    expect(pedidosSpy2).toHaveBeenCalledTimes(1);

    desmontar();
    for (const u of [...produtosUnsubs, ...usuariosUnsubs, ...pedidosUnsubs]) {
      expect(u).toHaveBeenCalledTimes(1);
    }
  });
});

describe("R23-T5 — guard de Acessos (R21) preservado", () => {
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

describe("R23-T6 — ordem de registro preservada", () => {
  it("Produtos, Usuários, Acessos e Pedidos são registrados nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarProdutos: () => { order.push("produtos"); return () => {}; },
      escutarUsuarios: () => { order.push("usuarios"); return () => {}; },
      escutarAcessos: () => { order.push("acessos"); return () => {}; },
      escutarPedidos: () => { order.push("pedidos"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual(["produtos", "usuarios", "acessos", "pedidos"]);
  });
});

describe("R23-T7 — demais assinaturas mantêm o comportamento anterior", () => {
  it("escutarCategorias e escutarLojas continuam sendo chamados normalmente no mount", async () => {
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

describe("R23-T8 — registro condicional de Acessos continua correto", () => {
  it("no caminho feliz (sem cleanup precoce), escutarAcessos é chamado normalmente", async () => {
    const acessosSpy = vi.fn(() => () => {});
    const effectFn = buildEffect({ escutarAcessos: acessosSpy });
    montar(effectFn);
    await flush();
    expect(acessosSpy).toHaveBeenCalledTimes(1);
  });
});

describe("R23-T9 — Pedidos não registra callback após cleanup precoce", () => {
  it("escutarPedidos não é invocado se o unmount ocorre antes da conclusão do bootstrap", async () => {
    const pedidosSpy = vi.fn(() => () => {});
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarPedidos: pedidosSpy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(pedidosSpy).not.toHaveBeenCalled();
  });
});

describe("R23-T10 — falha de fetch inicial não causa regressão", () => {
  it("fetch inicial lançando erro: cai no catch e nenhuma das três assinaturas é criada", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const produtos = makeSpy();
    const usuarios = makeSpy();
    const pedidos = makeSpy();
    const effectFn = buildEffect({
      escutarProdutos: produtos.spy,
      escutarUsuarios: usuarios.spy,
      escutarPedidos: pedidos.spy,
      fetchProdutos: async () => { throw new Error("falha simulada de rede"); },
    });

    expect(() => montar(effectFn)).not.toThrow();
    await flush();

    expect(produtos.spy).not.toHaveBeenCalled();
    expect(usuarios.spy).not.toHaveBeenCalled();
    expect(pedidos.spy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe("R23-T11 — cleanup após registro não deixa assinatura ativa", () => {
  it("após unmount, todos os três unsubscribes das funções reais foram chamados", async () => {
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
    desmontar();

    expect(produtos.spy).toHaveBeenCalledTimes(1);
    expect(usuarios.spy).toHaveBeenCalledTimes(1);
    expect(pedidos.spy).toHaveBeenCalledTimes(1);
    expect(produtos.unsub).toHaveBeenCalledTimes(1);
    expect(usuarios.unsub).toHaveBeenCalledTimes(1);
    expect(pedidos.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R23-T12 — nenhum resubscribe indevido por rerender", () => {
  it("múltiplos renders do componente (sem remount) não causam resubscribe das três assinaturas", async () => {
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

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(produtos.spy).toHaveBeenCalledTimes(1);
    expect(usuarios.spy).toHaveBeenCalledTimes(1);
    expect(pedidos.spy).toHaveBeenCalledTimes(1);
  });
});
