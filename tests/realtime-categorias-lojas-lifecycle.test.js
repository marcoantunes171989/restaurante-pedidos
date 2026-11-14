// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R25 — Testes permanentes do lifecycle Realtime
// (bootstrap em src/App.jsx), LOTE 3: Categorias e Lojas.
//
// Escopo estrito: apenas as duas chamadas `escutarCategorias` e
// `escutarLojas` dentro do useEffect de bootstrap, e a preservação
// das guardas/ordem já existentes de Acessos (R21),
// Produtos/Usuários/Pedidos (R23) e Formas de Pagamento/Caixa (R24).
// Nenhuma outra assinatura do mesmo useEffect é coberta por garantia
// de lifecycle aqui.
//
// Particularidade do R25: escutarCategorias/escutarLojas (src/lib/
// supabase.js) são fetch único (fetchX().then(onMudanca).catch(()=>{}))
// sem canal Realtime — não só é preciso impedir o REGISTRO tardio
// (risco A, igual R21/R23/R24), como também impedir que o RESULTADO
// do fetch interno seja ENTREGUE ao estado React após o unmount
// (risco B), já que o callback é invocado assincronamente pelo fetch
// e não por um canal com unsubscribe real. Por isso os testes abaixo
// capturam o callback real passado a escutarCategorias/escutarLojas
// e o invocam diretamente após o desmonte, verificando que o setter
// original não é chamado — confirmando a correção também para B.
//
// Mesma técnica do R21/R23/R24 (tests/acessos-realtime-lifecycle.test.js,
// tests/realtime-bootstrap-core-lifecycle.test.js,
// tests/realtime-caixa-pagamentos-lifecycle.test.js): extração AST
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
  // R25 — guardas novas (Categorias e Lojas), registro E entrega tardia
  "if (!acessosCancelado) { try { unsubs.push(escutarCategorias((dados) => { if (!acessosCancelado) setCategoriasDb(dados); })); } catch {} }",
  "if (!acessosCancelado) { try { unsubs.push(escutarLojas((dados) => { if (!acessosCancelado) setLojas(dados); })); } catch {} }",
  // R24 — guardas anteriores que devem permanecer intactas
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
    `Extração literal falhou: marcador esperado do R25 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Categorias/Lojas/Caixa/FormasPagamento/` +
    "Acessos/Produtos/Usuários/Pedidos pode ter sido removida ou alterada incompativelmente."
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24).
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

// Spy que captura o callback real recebido (necessário para simular
// entrega tardia do fetch interno de escutarCategorias/escutarLojas,
// já que essas funções não têm canal Realtime — ver cabeçalho do arquivo).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Categorias e Lojas (R25)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarCategorias((dados) => { if (!acessosCancelado) setCategoriasDb(dados); })); } catch {} }"
    );
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarLojas((dados) => { if (!acessosCancelado) setLojas(dados); })); } catch {} }"
    );
  });

  it("preserva as guardas anteriores de Formas de Pagamento/Caixa (R24) e Produtos/Usuários/Acessos/Pedidos (R21/R23)", () => {
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarCaixas(setCaixas)); } catch");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarProdutos(setProducts)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarUsuarios(setUsers)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarAcessos(handleAcessosRemoto)");
    expect(EFFECT_SRC).toContain("acessosCancelado ? null : escutarPedidos(setOrders");
  });
});

describe("R25-T1 — mount normal", () => {
  it("Categorias e Lojas registram uma vez cada e entregam dados normalmente enquanto montado", async () => {
    const categorias = makeCapturingSpy();
    const lojas = makeCapturingSpy();
    const setCategoriasDbRef = vi.fn();
    const setLojasRef = vi.fn();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      setCategoriasDb: setCategoriasDbRef,
      setLojas: setLojasRef,
    });
    montar(effectFn);
    await flush();
    expect(categorias.spy).toHaveBeenCalledTimes(1);
    expect(lojas.spy).toHaveBeenCalledTimes(1);

    categorias.getCallback()(["cat-1"]);
    lojas.getCallback()(["loja-1"]);
    expect(setCategoriasDbRef).toHaveBeenCalledWith(["cat-1"]);
    expect(setLojasRef).toHaveBeenCalledWith(["loja-1"]);
  });
});

describe("R25-T2 — unmount antes do bootstrap terminar", () => {
  it("nenhum registro tardio de Categorias ou Lojas", async () => {
    const categorias = makeSpy();
    const lojas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(categorias.spy).not.toHaveBeenCalled();
    expect(lojas.spy).not.toHaveBeenCalled();
  });
});

describe("R25-T3 — unmount após iniciar fetchCategorias (fetch interno pendente)", () => {
  it("resolução posterior do fetch de Categorias não entrega dados ao estado", async () => {
    const setCategoriasDbRef = vi.fn();
    const categorias = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      setCategoriasDb: setCategoriasDbRef,
    });

    montar(effectFn);
    await flush();
    expect(categorias.spy).toHaveBeenCalledTimes(1);
    // Descarta a chamada da carga inicial não-realtime (linha 839 do
    // App.jsx: `setCategoriasDb(await fetchCategorias())`, fora do
    // escopo deste teste) para isolar apenas a entrega via Realtime.
    setCategoriasDbRef.mockClear();

    desmontar();
    categorias.getCallback()(["cat-tardio"]);

    expect(setCategoriasDbRef).not.toHaveBeenCalled();
  });
});

describe("R25-T4 — unmount após iniciar fetchLojas (fetch interno pendente)", () => {
  it("resolução posterior do fetch de Lojas não entrega dados ao estado", async () => {
    const setLojasRef = vi.fn();
    const lojas = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarLojas: lojas.spy,
      setLojas: setLojasRef,
    });

    montar(effectFn);
    await flush();
    expect(lojas.spy).toHaveBeenCalledTimes(1);
    // Descarta a chamada da carga inicial não-realtime (linha 840 do
    // App.jsx: `setLojas(await fetchLojas())`, fora do escopo deste teste).
    setLojasRef.mockClear();

    desmontar();
    lojas.getCallback()(["loja-tardia"]);

    expect(setLojasRef).not.toHaveBeenCalled();
  });
});

describe("R25-T5 — unmount com ambos os fetches pendentes", () => {
  it("nenhuma entrega tardia de Categorias ou Lojas", async () => {
    const setCategoriasDbRef = vi.fn();
    const setLojasRef = vi.fn();
    const categorias = makeCapturingSpy();
    const lojas = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      setCategoriasDb: setCategoriasDbRef,
      setLojas: setLojasRef,
    });

    montar(effectFn);
    await flush();
    expect(categorias.spy).toHaveBeenCalledTimes(1);
    expect(lojas.spy).toHaveBeenCalledTimes(1);
    // Descarta as chamadas da carga inicial não-realtime (fora do escopo).
    setCategoriasDbRef.mockClear();
    setLojasRef.mockClear();

    desmontar();
    categorias.getCallback()(["cat-tardio"]);
    lojas.getCallback()(["loja-tardia"]);

    expect(setCategoriasDbRef).not.toHaveBeenCalled();
    expect(setLojasRef).not.toHaveBeenCalled();
  });
});

describe("R25-T6 — remount com promises da montagem anterior ainda pendentes", () => {
  it("apenas a montagem nova registra e recebe seus dados; a antiga não registra nem entrega", async () => {
    const setCategoriasDbRef1 = vi.fn();
    const setLojasRef1 = vi.fn();
    const categorias1 = makeSpy();
    const lojas1 = makeSpy();
    const deferred = createDeferred();

    let effectFn = buildEffect({
      escutarCategorias: categorias1.spy,
      escutarLojas: lojas1.spy,
      setCategoriasDb: setCategoriasDbRef1,
      setLojas: setLojasRef1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setCategoriasDbRef2 = vi.fn();
    const setLojasRef2 = vi.fn();
    const categorias2 = makeCapturingSpy();
    const lojas2 = makeCapturingSpy();
    effectFn = buildEffect({
      escutarCategorias: categorias2.spy,
      escutarLojas: lojas2.spy,
      setCategoriasDb: setCategoriasDbRef2,
      setLojas: setLojasRef2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    // Montagem antiga: cleanup já rodou antes do bootstrap terminar — nunca registra.
    expect(categorias1.spy).not.toHaveBeenCalled();
    expect(lojas1.spy).not.toHaveBeenCalled();

    // Montagem nova: registra e entrega normalmente.
    expect(categorias2.spy).toHaveBeenCalledTimes(1);
    expect(lojas2.spy).toHaveBeenCalledTimes(1);
    categorias2.getCallback()(["cat-novo"]);
    lojas2.getCallback()(["loja-novo"]);
    expect(setCategoriasDbRef2).toHaveBeenCalledWith(["cat-novo"]);
    expect(setLojasRef2).toHaveBeenCalledWith(["loja-novo"]);
  });
});

describe("R25-T7 — guard de Acessos (R21) preservado", () => {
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

describe("R25-T8 — guardas de Produtos/Usuários/Pedidos (R23) preservadas", () => {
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

describe("R25-T9 — guardas de Formas de Pagamento/Caixa (R24) preservadas", () => {
  it("nenhuma das duas é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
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

  it("no caminho feliz, as duas continuam registrando normalmente", async () => {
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

describe("R25-T10 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("Produtos, Usuários, Acessos, Pedidos, FormasPagamento, Categorias, Lojas, Cargos nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarProdutos: () => { order.push("produtos"); return () => {}; },
      escutarUsuarios: () => { order.push("usuarios"); return () => {}; },
      escutarAcessos: () => { order.push("acessos"); return () => {}; },
      escutarPedidos: () => { order.push("pedidos"); return () => {}; },
      escutarFormasPagamento: () => { order.push("formasPagamento"); return () => {}; },
      escutarCategorias: () => { order.push("categorias"); return () => {}; },
      escutarLojas: () => { order.push("lojas"); return () => {}; },
      escutarCargos: () => { order.push("cargos"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual([
      "produtos", "usuarios", "acessos", "pedidos",
      "formasPagamento", "categorias", "lojas", "cargos",
    ]);
  });
});

describe("R25-T11 — callbacks e argumentos originais preservados", () => {
  it("o callback original (setCategoriasDb/setLojas) recebe exatamente o dado entregue, sem transformação", async () => {
    const setCategoriasDbRef = vi.fn();
    const setLojasRef = vi.fn();
    const categorias = makeCapturingSpy();
    const lojas = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      setCategoriasDb: setCategoriasDbRef,
      setLojas: setLojasRef,
    });
    montar(effectFn);
    await flush();
    // Descarta as chamadas da carga inicial não-realtime (fora do escopo)
    // para isolar apenas a entrega feita pelo callback de escutarCategorias/
    // escutarLojas sob teste.
    setCategoriasDbRef.mockClear();
    setLojasRef.mockClear();

    const dadosCategorias = [{ id: 1, nome: "Bebidas" }];
    const dadosLojas = [{ id: 9, nome: "Loja Centro" }];
    categorias.getCallback()(dadosCategorias);
    lojas.getCallback()(dadosLojas);

    expect(setCategoriasDbRef).toHaveBeenCalledTimes(1);
    expect(setCategoriasDbRef).toHaveBeenCalledWith(dadosCategorias);
    expect(setLojasRef).toHaveBeenCalledTimes(1);
    expect(setLojasRef).toHaveBeenCalledWith(dadosLojas);
  });
});

describe("R25-T12 — falha de fetch inicial não gera registro tardio", () => {
  it("fetch inicial lançando erro: cai no catch e nenhuma das duas assinaturas é criada", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const categorias = makeSpy();
    const lojas = makeSpy();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      fetchProdutos: async () => { throw new Error("falha simulada de rede"); },
    });

    expect(() => montar(effectFn)).not.toThrow();
    await flush();

    expect(categorias.spy).not.toHaveBeenCalled();
    expect(lojas.spy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe("R25-T13 — rerender não gera registro adicional", () => {
  it("múltiplos renders do componente (sem remount) não causam novo registro de Categorias ou Lojas", async () => {
    const categorias = makeSpy();
    const lojas = makeSpy();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
    });
    montar(effectFn);
    await flush();
    expect(categorias.spy).toHaveBeenCalledTimes(1);
    expect(lojas.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(categorias.spy).toHaveBeenCalledTimes(1);
    expect(lojas.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R25-T14 — cleanup não tenta executar unsubscribe inexistente", () => {
  it("unmount antes da conclusão do bootstrap não lança e não chama unsubscribe de nada ainda não registrado", async () => {
    const categorias = makeSpy();
    const lojas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    expect(categorias.unsub).not.toHaveBeenCalled();
    expect(lojas.unsub).not.toHaveBeenCalled();
  });

  it("unmount depois do registro executa o unsubscribe (no-op) de ambas sem lançar", async () => {
    const categorias = makeSpy();
    const lojas = makeSpy();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
    });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(categorias.unsub).toHaveBeenCalledTimes(1);
    expect(lojas.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R25-T15 — demais chamadas não foram alteradas pelo R25", () => {
  it("escutarCargos (chamada adjacente, fora do escopo do R25) registra normalmente no mount", async () => {
    const cargosSpy = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarCargos: cargosSpy,
    });
    montar(effectFn);
    await flush();
    expect(cargosSpy).toHaveBeenCalledTimes(1);
  });

  // Atualizado no MICROGATE 10D-R59: escutarCargos passou a receber Guard
  // A+B (ver tests/realtime-cargos-lifecycle.test.js para a cobertura
  // completa do novo comportamento). Este teste documentava o
  // comportamento PRÉ-R59 (chamada mesmo após cleanup); mantido aqui
  // apenas como sentinela de que a guarda nova não foi revertida.
  it("escutarCargos NÃO é chamado se o cleanup ocorre antes da conclusão do bootstrap (Guard A, R59)", async () => {
    const cargosSpy = vi.fn(() => () => {});
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarCargos: cargosSpy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(cargosSpy).not.toHaveBeenCalled();
  });
});
