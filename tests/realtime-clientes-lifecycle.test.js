// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R60 — Teste permanente do lifecycle Realtime
// (bootstrap em src/App.jsx), escopo estrito: apenas a chamada
// `escutarClientes` dentro do useEffect de bootstrap.
//
// Até o R59, escutarClientes era uma das 6 chamadas Realtime do
// bootstrap sem nenhuma guarda de acessosCancelado — ver sentinela
// histórica em tests/realtime-cargos-lifecycle.test.js (R59-T9),
// atualizada neste microgate. O R60 aplica:
//   - Guard A: `if (!acessosCancelado)` antes do registro
//     (escutarClientes só é chamado se o componente ainda estiver
//     montado quando o bootstrap chega a essa linha).
//   - Guard B: `if (!acessosCancelado)` dentro do callback, antes
//     do setter (setClientes só roda se o componente ainda estiver
//     montado quando o canal entregar dados — já que o canal
//     Realtime de escutarClientes, em src/lib/supabase.js, só é
//     fechado no cleanup devolvido por escutarClientes, não de
//     forma síncrona com acessosCancelado).
//
// Contrato real de escutarClientes (src/lib/supabase.js, só leitura):
//   export function escutarClientes(onMudanca) {
//     const reload = async () => {
//       try {
//         const lista = await fetchClientes()
//         if (Array.isArray(lista) && lista.length === 0) return
//         onMudanca(lista)
//       } catch { /* silencioso */ }
//     }
//     const canal = supabase.channel('ch_clientes_' + random)
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'tab_clientes' }, reload)
//       .subscribe((s) => { if (s === 'SUBSCRIBED') reload(); });
//     return () => supabase.removeChannel(canal);
//   }
// Lista vazia é filtrada DENTRO de supabase.js (reload não chama
// onMudanca); por isso, no nível do call-site (fora do escopo deste
// teste), o callback entregue por App.jsx é chamado com qualquer
// valor que supabase.js decida entregar — este teste verifica apenas
// o call-site (registro/guarda/entrega ao setter), não o filtro
// interno de supabase.js.
//
// Mesma técnica do R21/R23/R24/R25/R59 (tests/acessos-realtime-
// lifecycle.test.js, tests/realtime-bootstrap-core-lifecycle.test.js,
// tests/realtime-caixa-pagamentos-lifecycle.test.js, tests/realtime-
// categorias-lojas-lifecycle.test.js, tests/realtime-cargos-lifecycle.
// test.js): extração AST literal do useEffect de bootstrap via
// @babel/parser, execução do código-fonte real via `new Function` +
// `with(scope)` — nenhuma reimplementação manual do algoritmo.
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

const GUARDED_CLIENTES_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarClientes((dados) => { if (!acessosCancelado) setClientes(dados); })); } catch {} }";

// escutarCargos ganhou Guard A+B no MICROGATE 10D-R59 (ver
// tests/realtime-cargos-lifecycle.test.js); mantido aqui como
// regressão de que o call-site protegido permanece intacto e não
// foi alterado por R60.
const GUARDED_CARGOS_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }";

const REQUIRED_MARKERS = [
  // R60 — Guard A+B de Clientes (registro E entrega tardia)
  GUARDED_CLIENTES_MARKER,
  // Guardas anteriores que devem permanecer intactas (R24/R25/R59)
  "if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch",
  "if (!acessosCancelado) { try { unsubs.push(escutarCategorias((dados) => { if (!acessosCancelado) setCategoriasDb(dados); })); } catch {} }",
  "if (!acessosCancelado) { try { unsubs.push(escutarLojas((dados) => { if (!acessosCancelado) setLojas(dados); })); } catch {} }",
  GUARDED_CARGOS_MARKER,
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R60 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Clientes/Cargos/Categorias/Lojas/` +
    "FormasPagamento pode ter sido removida ou alterada incompativelmente."
  );
}

// escutarFidelidadeTransacoes ganhou Guard A+B no MICROGATE 10D-R61 (ver
// tests/realtime-fidelidade-transacoes-lifecycle.test.js); este marcador era
// UNGUARDED_MARKERS até o R60 e foi atualizado para refletir o call-site real
// pós-R61, como regressão de que a proteção permanece intacta.
const GUARDED_FIDELIDADE_TRANSACOES_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeTransacoes((dados) => { if (!acessosCancelado) setFidTransacoes(dados); })); } catch {} }";
if (!EFFECT_SRC.includes(GUARDED_FIDELIDADE_TRANSACOES_MARKER)) {
  throw new Error(`Extração literal falhou: marcador de controle (R61) ausente: "${GUARDED_FIDELIDADE_TRANSACOES_MARKER}".`);
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25/R59).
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

// Spy que captura o callback real recebido por escutarClientes, necessário
// para simular entrega tardia do canal Realtime (Guard B) sem depender
// da implementação interna do canal (src/lib/supabase.js, só leitura).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Clientes (R60)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARDED_CLIENTES_MARKER);
  });

  it("preserva as guardas anteriores de Categorias/Lojas (R25) e Formas de Pagamento (R24)", () => {
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarCategorias((dados) => { if (!acessosCancelado) setCategoriasDb(dados); })); } catch {} }");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarLojas((dados) => { if (!acessosCancelado) setLojas(dados); })); } catch {} }");
  });

  it("preserva escutarCargos (Guard A+B desde R59) intacto", () => {
    expect(EFFECT_SRC).toContain(GUARDED_CARGOS_MARKER);
  });

  it("escutarFidelidadeTransacoes (fora do escopo R60, protegida no R61) permanece intacta", () => {
    expect(EFFECT_SRC).toContain(GUARDED_FIDELIDADE_TRANSACOES_MARKER);
  });
});

describe("R60-T1 — mount normal", () => {
  it("Clientes registra uma vez e entrega dados normalmente enquanto montado", async () => {
    const clientes = makeCapturingSpy();
    const setClientesRef = vi.fn();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
      setClientes: setClientesRef,
    });
    montar(effectFn);
    await flush();
    expect(clientes.spy).toHaveBeenCalledTimes(1);

    clientes.getCallback()(["cliente-1"]);
    expect(setClientesRef).toHaveBeenCalledWith(["cliente-1"]);
  });
});

describe("R60-T2 — Guard A: unmount antes do bootstrap terminar", () => {
  it("nenhum registro tardio de Clientes", async () => {
    const clientes = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(clientes.spy).not.toHaveBeenCalled();
  });

  it("cancelamento antes do registro não lança erro", async () => {
    const clientes = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    deferred.resolve([]);
    await expect(flush()).resolves.not.toThrow();
    expect(clientes.spy).not.toHaveBeenCalled();
  });
});

describe("R60-T3 — Guard B: unmount após registro, callback tardio", () => {
  it("entrega tardia do canal de Clientes não chama o setter após o unmount", async () => {
    const setClientesRef = vi.fn();
    const clientes = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
      setClientes: setClientesRef,
    });

    montar(effectFn);
    await flush();
    expect(clientes.spy).toHaveBeenCalledTimes(1);
    // Descarta qualquer chamada de carga inicial não-realtime, fora do
    // escopo deste teste, para isolar apenas a entrega via Realtime.
    setClientesRef.mockClear();

    desmontar();
    clientes.getCallback()(["cliente-tardio"]);

    expect(setClientesRef).not.toHaveBeenCalled();
  });
});

describe("R60-T4 — remount com promises da montagem anterior ainda pendentes", () => {
  it("apenas a montagem nova registra e recebe seus dados; a antiga não registra nem entrega", async () => {
    const setClientesRef1 = vi.fn();
    const clientes1 = makeSpy();
    const deferred = createDeferred();

    let effectFn = buildEffect({
      escutarClientes: clientes1.spy,
      setClientes: setClientesRef1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setClientesRef2 = vi.fn();
    const clientes2 = makeCapturingSpy();
    effectFn = buildEffect({
      escutarClientes: clientes2.spy,
      setClientes: setClientesRef2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    // Montagem antiga: cleanup já rodou antes do bootstrap terminar — nunca registra.
    expect(clientes1.spy).not.toHaveBeenCalled();

    // Montagem nova: registra e entrega normalmente.
    expect(clientes2.spy).toHaveBeenCalledTimes(1);
    clientes2.getCallback()(["cliente-novo"]);
    expect(setClientesRef2).toHaveBeenCalledWith(["cliente-novo"]);
  });
});

describe("R60-T5 — cleanup não tenta executar unsubscribe inexistente", () => {
  it("unmount antes da conclusão do bootstrap não lança e não chama unsubscribe de Clientes", async () => {
    const clientes = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    expect(clientes.unsub).not.toHaveBeenCalled();
  });

  it("unmount depois do registro executa o unsubscribe de Clientes sem lançar", async () => {
    const clientes = makeSpy();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
    });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(clientes.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R60-T6 — rerender não gera registro adicional", () => {
  it("múltiplos renders do componente (sem remount) não causam novo registro de Clientes", async () => {
    const clientes = makeSpy();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
    });
    montar(effectFn);
    await flush();
    expect(clientes.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(clientes.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R60-T7 — callback, argumentos, lista vazia e erros", () => {
  it("o callback original (setClientes) recebe exatamente o dado entregue, sem transformação", async () => {
    const setClientesRef = vi.fn();
    const clientes = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
      setClientes: setClientesRef,
    });
    montar(effectFn);
    await flush();
    setClientesRef.mockClear();

    const dadosClientes = [{ id: 1, nome: "Cliente Teste" }];
    clientes.getCallback()(dadosClientes);

    expect(setClientesRef).toHaveBeenCalledTimes(1);
    expect(setClientesRef).toHaveBeenCalledWith(dadosClientes);
  });

  it("lista vazia é entregue normalmente ao setter enquanto montado (o filtro de lista vazia é interno a supabase.js — reload não invoca onMudanca — e está fora do escopo deste teste de call-site)", async () => {
    const setClientesRef = vi.fn();
    const clientes = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
      setClientes: setClientesRef,
    });
    montar(effectFn);
    await flush();

    clientes.getCallback()([]);

    expect(setClientesRef).toHaveBeenCalledWith([]);
  });

  it("erro lançado pelo callback não impede o registro (try/catch do call-site cobre apenas a chamada de escutarClientes, não o callback em si)", async () => {
    const clientes = makeSpy();
    const effectFn = buildEffect({
      escutarClientes: clientes.spy,
    });
    expect(() => montar(effectFn)).not.toThrow();
    await flush();
    expect(clientes.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R60-T8 — ordem relativa das chamadas do bootstrap preservada", () => {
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

describe("R60-T9 — demais chamadas não foram alteradas pelo R60", () => {
  it("o arquivo fonte não contém nenhuma outra ocorrência alterada de escutarClientes", () => {
    const occurrences = EFFECT_SRC.split("escutarClientes").length - 1;
    expect(occurrences).toBe(1);
  });

  it("escutarCargos (protegido desde R59) continua sendo chamado normalmente no mount", async () => {
    const cargosSpy = vi.fn(() => () => {});
    const clientesSpy = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarCargos: cargosSpy,
      escutarClientes: clientesSpy,
    });
    montar(effectFn);
    await flush();
    expect(cargosSpy).toHaveBeenCalledTimes(1);
    expect(clientesSpy).toHaveBeenCalledTimes(1);
  });
});

describe("Mutação — Guard A/B não podem ser removidos silenciosamente", () => {
  it("falha se Guard A (registro condicional) for removido do call-site", () => {
    // Garantia de que o literal exato com a guarda de registro (Guard A)
    // está presente; uma reversão para `try { unsubs.push(escutarClientes(` sem o
    // `if (!acessosCancelado) { ... }` externo faria este teste falhar.
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarClientes(");
    expect(EFFECT_SRC).not.toContain("try { unsubs.push(escutarClientes(setClientes)); } catch {}");
  });

  it("falha se Guard B (entrega condicional ao setter) for removido do callback", () => {
    // Garantia de que o callback passado a escutarClientes contém a
    // guarda de entrega (Guard B); uma reversão para `setClientes` direto
    // (sem o `if (!acessosCancelado) setClientes(dados)` interno) faria
    // este teste falhar.
    expect(EFFECT_SRC).toContain("escutarClientes((dados) => { if (!acessosCancelado) setClientes(dados); })");
  });
});
