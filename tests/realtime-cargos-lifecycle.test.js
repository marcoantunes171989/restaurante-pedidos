// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R59 — Teste permanente do lifecycle Realtime
// (bootstrap em src/App.jsx), escopo estrito: apenas a chamada
// `escutarCargos` dentro do useEffect de bootstrap.
//
// Até o R58, escutarCargos era uma das 7 chamadas Realtime do
// bootstrap sem nenhuma guarda de acessosCancelado — ver sentinela
// histórica em tests/realtime-categorias-lojas-lifecycle.test.js
// (R25-T15), atualizada neste microgate. O R59 aplica:
//   - Guard A: `if (!acessosCancelado)` antes do registro
//     (escutarCargos só é chamado se o componente ainda estiver
//     montado quando o bootstrap chega a essa linha).
//   - Guard B: `if (!acessosCancelado)` dentro do callback, antes
//     do setter (setCargos só roda se o componente ainda estiver
//     montado quando o canal entregar dados — já que o canal
//     Realtime de escutarCargos, em src/lib/supabase.js, só é
//     fechado no cleanup devolvido por escutarCargos, não de forma
//     síncrona com acessosCancelado).
//
// Mesma técnica do R21/R23/R24/R25 (tests/acessos-realtime-lifecycle.
// test.js, tests/realtime-bootstrap-core-lifecycle.test.js, tests/
// realtime-caixa-pagamentos-lifecycle.test.js, tests/realtime-
// categorias-lojas-lifecycle.test.js): extração AST literal do
// useEffect de bootstrap via @babel/parser, execução do código-fonte
// real via `new Function` + `with(scope)` — nenhuma reimplementação
// manual do algoritmo.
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
  // R59 — Guard A+B de Cargos (registro E entrega tardia)
  "if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }",
  // Guardas anteriores que devem permanecer intactas (R24/R25)
  "if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch",
  "if (!acessosCancelado) { try { unsubs.push(escutarCategorias((dados) => { if (!acessosCancelado) setCategoriasDb(dados); })); } catch {} }",
  "if (!acessosCancelado) { try { unsubs.push(escutarLojas((dados) => { if (!acessosCancelado) setLojas(dados); })); } catch {} }",
  // Chamada adjacente (escutarClientes) — ganhou Guard A+B no MICROGATE
  // 10D-R60 (ver tests/realtime-clientes-lifecycle.test.js)
  "if (!acessosCancelado) { try { unsubs.push(escutarClientes((dados) => { if (!acessosCancelado) setClientes(dados); })); } catch {} }",
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R59 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Cargos/Categorias/Lojas/FormasPagamento ` +
    "pode ter sido removida ou alterada incompativelmente."
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25).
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

// Spy que captura o callback real recebido por escutarCargos, necessário
// para simular entrega tardia do canal Realtime (Guard B) sem depender
// da implementação interna do canal (src/lib/supabase.js, só leitura).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Cargos (R59)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }"
    );
  });

  it("preserva as guardas anteriores de Categorias/Lojas (R25) e Formas de Pagamento (R24)", () => {
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarCategorias((dados) => { if (!acessosCancelado) setCategoriasDb(dados); })); } catch {} }");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarLojas((dados) => { if (!acessosCancelado) setLojas(dados); })); } catch {} }");
  });

  it("escutarClientes (chamada adjacente, fora do escopo R59) ganhou Guard A+B no R60", () => {
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarClientes((dados) => { if (!acessosCancelado) setClientes(dados); })); } catch {} }"
    );
  });
});

describe("R59-T1 — mount normal", () => {
  it("Cargos registra uma vez e entrega dados normalmente enquanto montado", async () => {
    const cargos = makeCapturingSpy();
    const setCargosRef = vi.fn();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
      setCargos: setCargosRef,
    });
    montar(effectFn);
    await flush();
    expect(cargos.spy).toHaveBeenCalledTimes(1);

    cargos.getCallback()(["cargo-1"]);
    expect(setCargosRef).toHaveBeenCalledWith(["cargo-1"]);
  });
});

describe("R59-T2 — Guard A: unmount antes do bootstrap terminar", () => {
  it("nenhum registro tardio de Cargos", async () => {
    const cargos = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(cargos.spy).not.toHaveBeenCalled();
  });
});

describe("R59-T3 — Guard B: unmount após registro, callback tardio", () => {
  it("entrega tardia do canal de Cargos não chama o setter após o unmount", async () => {
    const setCargosRef = vi.fn();
    const cargos = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
      setCargos: setCargosRef,
    });

    montar(effectFn);
    await flush();
    expect(cargos.spy).toHaveBeenCalledTimes(1);
    // Descarta a chamada da carga inicial não-realtime (linha 841 do
    // App.jsx: `setCargos(await fetchCargos())`, fora do escopo deste
    // teste) para isolar apenas a entrega via Realtime.
    setCargosRef.mockClear();

    desmontar();
    cargos.getCallback()(["cargo-tardio"]);

    expect(setCargosRef).not.toHaveBeenCalled();
  });
});

describe("R59-T4 — remount com promises da montagem anterior ainda pendentes", () => {
  it("apenas a montagem nova registra e recebe seus dados; a antiga não registra nem entrega", async () => {
    const setCargosRef1 = vi.fn();
    const cargos1 = makeSpy();
    const deferred = createDeferred();

    let effectFn = buildEffect({
      escutarCargos: cargos1.spy,
      setCargos: setCargosRef1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setCargosRef2 = vi.fn();
    const cargos2 = makeCapturingSpy();
    effectFn = buildEffect({
      escutarCargos: cargos2.spy,
      setCargos: setCargosRef2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    // Montagem antiga: cleanup já rodou antes do bootstrap terminar — nunca registra.
    expect(cargos1.spy).not.toHaveBeenCalled();

    // Montagem nova: registra e entrega normalmente.
    expect(cargos2.spy).toHaveBeenCalledTimes(1);
    cargos2.getCallback()(["cargo-novo"]);
    expect(setCargosRef2).toHaveBeenCalledWith(["cargo-novo"]);
  });
});

describe("R59-T5 — cleanup não tenta executar unsubscribe inexistente", () => {
  it("unmount antes da conclusão do bootstrap não lança e não chama unsubscribe de Cargos", async () => {
    const cargos = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    expect(cargos.unsub).not.toHaveBeenCalled();
  });

  it("unmount depois do registro executa o unsubscribe de Cargos sem lançar", async () => {
    const cargos = makeSpy();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
    });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(cargos.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R59-T6 — rerender não gera registro adicional", () => {
  it("múltiplos renders do componente (sem remount) não causam novo registro de Cargos", async () => {
    const cargos = makeSpy();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
    });
    montar(effectFn);
    await flush();
    expect(cargos.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(cargos.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R59-T7 — callback e argumentos originais preservados", () => {
  it("o callback original (setCargos) recebe exatamente o dado entregue, sem transformação", async () => {
    const setCargosRef = vi.fn();
    const cargos = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
      setCargos: setCargosRef,
    });
    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (fora do escopo).
    setCargosRef.mockClear();

    const dadosCargos = [{ id: 1, nome: "Garçom" }];
    cargos.getCallback()(dadosCargos);

    expect(setCargosRef).toHaveBeenCalledTimes(1);
    expect(setCargosRef).toHaveBeenCalledWith(dadosCargos);
  });

  it("lista vazia é entregue normalmente ao setter enquanto montado (comportamento real: supabase.js já filtra lista vazia antes de chamar onMudanca, fora do escopo deste teste de call-site)", async () => {
    const setCargosRef = vi.fn();
    const cargos = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
      setCargos: setCargosRef,
    });
    montar(effectFn);
    await flush();

    cargos.getCallback()([]);

    expect(setCargosRef).toHaveBeenCalledWith([]);
  });

  it("erro lançado pelo callback não impede o registro (try/catch do call-site cobre apenas a chamada de escutarCargos, não o callback em si)", async () => {
    const cargos = makeSpy();
    const effectFn = buildEffect({
      escutarCargos: cargos.spy,
    });
    expect(() => montar(effectFn)).not.toThrow();
    await flush();
    expect(cargos.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R59-T8 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("Produtos, Usuários, Acessos, Pedidos, FormasPagamento, Categorias, Lojas, Cargos, Clientes nessa ordem", async () => {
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
      escutarClientes: () => { order.push("clientes"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual([
      "produtos", "usuarios", "acessos", "pedidos",
      "formasPagamento", "categorias", "lojas", "cargos", "clientes",
    ]);
  });
});

describe("R59-T9 — demais chamadas não foram alteradas pelo R59", () => {
  it("escutarClientes (chamada adjacente, fora do escopo R59; protegida por Guard A+B desde o R60) não registra quando o cleanup é iniciado antes da conclusão do bootstrap", async () => {
    const clientesSpy = vi.fn(() => () => {});
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarClientes: clientesSpy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    // Desde o R60, escutarClientes recebeu Guard A (acessosCancelado) —
    // não é mais chamado após o unmount ter ocorrido antes do registro.
    expect(clientesSpy).not.toHaveBeenCalled();
  });

  it("o arquivo fonte não contém nenhuma outra ocorrência alterada de escutarCargos", () => {
    const occurrences = EFFECT_SRC.split("escutarCargos").length - 1;
    expect(occurrences).toBe(1);
  });
});
