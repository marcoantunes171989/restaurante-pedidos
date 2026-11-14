// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R72 — Teste permanente do lifecycle Realtime de Formas
// de Pagamento (bootstrap em src/App.jsx + escutarFormasPagamento em
// src/lib/supabase.js, função standalone).
//
// Escopo estrito: apenas a função `escutarFormasPagamento` em
// src/lib/supabase.js (Guard B funcional introduzida neste microgate) e
// o call-site já existente em src/App.jsx (Guard A, NÃO alterado por
// este microgate — preservado como está, sem Guard B local).
//
// Contrato real de escutarFormasPagamento(onMudanca) em
// src/lib/supabase.js (linhas ~2426-2439): monta o canal
// (`supabase.channel('ch_formas_' + random).on('postgres_changes',
// { event: '*', schema: 'public', table: 'tab_formas_pagamento' },
// reload).subscribe(...)`); em SUBSCRIBED ou em qualquer evento
// postgres_changes, dispara `reload()` assíncrono via
// `fetchFormasPagamento()` dentro de um try/catch silencioso. Guard A
// pré-existente: lista vazia é descartada (`if (Array.isArray(lista) &&
// lista.length === 0) return`) — NÃO alterado por este microgate. Guard
// B (novo, R72): flag `cancelado` fechada na closure, checada logo após
// o `await fetchFormasPagamento()` e marcada no cleanup ANTES do
// `removeChannel`, bloqueando qualquer entrega tardia de `onMudanca`.
//
// Call-site real em src/App.jsx (linha 897):
//   if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); }
//     catch { /* Assinatura Realtime best-effort; formas de pagamento já carregadas inicialmente */ } }
// Guard A (App.jsx) preservado sem alteração; callback continua sendo a
// referência direta `setFormasPagamento` (sem Guard B local em
// App.jsx — fora de escopo deste microgate, conforme autorização).
// ════════════════════════════════════════════════════════════

import { act } from "react";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parse } from "@babel/parser";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ────────────────────────────────────────────────────────────
// PARTE 1 — extração AST do useEffect de bootstrap (App.jsx) e
// verificação literal do call-site de FormasPagamento (sem alterar o
// arquivo; apenas leitura).
// ────────────────────────────────────────────────────────────

const APP_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/App.jsx");
const SOURCE = readFileSync(APP_PATH, "utf8");
const SUPABASE_LIB_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/lib/supabase.js");
const SUPABASE_LIB_SOURCE = readFileSync(SUPABASE_LIB_PATH, "utf8");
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
        if (/\bacessosCancelado\b/.test(src) && /\biniciar\s*\(\s*\)/.test(src)) matches.push(callback);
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
    `"acessosCancelado" e a chamada "iniciar()" em src/App.jsx, encontrado ${EFFECT_MATCHES.length}. ` +
    `Se a guarda foi removida ou renomeada, este teste precisa ser revisado (não deve ser ignorado).`
  );
}

const EFFECT_SRC = SOURCE.slice(EFFECT_MATCHES[0].start, EFFECT_MATCHES[0].end);

// R72-T5/T11 — localização literal do call-site de escutarFormasPagamento
// (busca EOL-agnóstica via indexOf de pedaços conhecidos, evitando
// hardcode de CRLF/LF).
const CALL_MARKER_START = "unsubs.push(escutarFormasPagamento(setFormasPagamento));";
if (!EFFECT_SRC.includes(CALL_MARKER_START)) {
  throw new Error(
    "Extração literal falhou: call-site \"unsubs.push(escutarFormasPagamento(setFormasPagamento));\" " +
    "não encontrado em src/App.jsx — a assinatura real pode ter sido alterada (fora do escopo R72)."
  );
}
const GUARD_IDX = EFFECT_SRC.indexOf(CALL_MARKER_START);
const PRECEDING = EFFECT_SRC.slice(Math.max(0, GUARD_IDX - 40), GUARD_IDX);
if (!PRECEDING.includes("if (!acessosCancelado) { try {")) {
  throw new Error(
    "Extração literal falhou: Guard A (\"if (!acessosCancelado) { try {\") não encontrada imediatamente " +
    "antes do call-site de escutarFormasPagamento."
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/.../R57).
const KNOWN_GLOBALS = [
  "console", "Promise", "Map", "Set", "setTimeout", "clearTimeout",
  "setInterval", "clearInterval",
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
  it("o useEffect com a guarda acessosCancelado protege o registro (Guard A) de FormasPagamento, sem Guard B local (fora de escopo R72)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(CALL_MARKER_START);
  });

  it("preserva o callback direto setFormasPagamento (assinatura pública inalterada; sem Guard B local em App.jsx)", () => {
    expect(EFFECT_SRC).toContain("escutarFormasPagamento(setFormasPagamento)");
  });

  it("preserva o comentário original do catch best-effort de FormasPagamento", () => {
    expect(EFFECT_SRC).toContain("Assinatura Realtime best-effort; formas de pagamento já carregadas inicialmente");
  });
});

// R72-T5/T19 — Guard A (App.jsx): unmount antes da conclusão do
// bootstrap não registra o listener.
describe("R72-T5 — Guard A existente (App.jsx): unmount antes do bootstrap não registra o listener", () => {
  it("escutarFormasPagamento nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const formasPagamento = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarFormasPagamento: formasPagamento.spy, fetchProdutos: () => deferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(formasPagamento.spy).not.toHaveBeenCalled();
  });
});

// R72-T1 — mount normal registra exatamente uma assinatura.
describe("R72-T1 — registro único: mount normal registra uma assinatura", () => {
  it("escutarFormasPagamento é chamado exatamente uma vez ao montar", async () => {
    const formasPagamento = makeSpy();
    const effectFn = buildEffect({ escutarFormasPagamento: formasPagamento.spy });
    montar(effectFn);
    await flush();
    expect(formasPagamento.spy).toHaveBeenCalledTimes(1);
  });
});

// R72-T12 — outros listeners do mesmo bootstrap continuam intactos.
describe("R72-T12 — sem alteração de outros listeners do bootstrap", () => {
  it("escutarCategorias, escutarLojas e escutarCargos continuam sendo chamados normalmente no mount", async () => {
    const categorias = makeSpy();
    const lojas = makeSpy();
    const cargos = makeSpy();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      escutarCargos: cargos.spy,
    });
    montar(effectFn);
    await flush();
    expect(categorias.spy).toHaveBeenCalledTimes(1);
    expect(lojas.spy).toHaveBeenCalledTimes(1);
    expect(cargos.spy).toHaveBeenCalledTimes(1);
  });
});

// ────────────────────────────────────────────────────────────
// PARTE 2 — escutarFormasPagamento real (src/lib/supabase.js), com o
// client @supabase/supabase-js mockado.
// ────────────────────────────────────────────────────────────

const mock = vi.hoisted(() => ({ channel: null, removeChannel: null, rpc: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
    channel: (...args) => mock.channel(...args),
    removeChannel: (...args) => mock.removeChannel(...args),
    rpc: (...args) => mock.rpc(...args),
    from: () => ({ select: () => ({ order: async () => ({ data: [], error: null }) }) }),
  }),
}));

const { escutarFormasPagamento } = await import("../src/lib/supabase.js");

function createChannelMock() {
  const canal = {
    _subscribeCb: null,
    _reloadHandlers: [],
    _onCalls: [],
    on(evento, filtro, handler) {
      canal._onCalls.push({ evento, filtro });
      canal._reloadHandlers.push(handler);
      return canal;
    },
    subscribe(cb) {
      canal._subscribeCb = cb;
      return canal;
    },
  };
  return canal;
}

function rpcResolvido(data) {
  return vi.fn(() => Promise.resolve({ data, error: null }));
}

function rpcDeferido() {
  const deferred = createDeferred();
  const rpc = vi.fn(() => deferred.promise);
  return { rpc, deferred };
}

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mock.rpc = rpcResolvido([]);
});

// R72-T2 — assinatura correta: escutarFormasPagamento(onMudanca).
describe("R72-T2 — assinatura correta", () => {
  it("escutarFormasPagamento aceita (onMudanca) e retorna uma função de cleanup", () => {
    const cleanup = escutarFormasPagamento(vi.fn());
    expect(typeof cleanup).toBe("function");
    cleanup();
  });
});

// R72-T3 — canal, tabela e evento corretos.
describe("R72-T3 — tabela/evento corretos", () => {
  it("o canal é registrado com prefixo ch_formas_ e .on é chamado com event:'*', schema:'public', table:'tab_formas_pagamento'", () => {
    const cleanup = escutarFormasPagamento(vi.fn());
    expect(mock.channel).toHaveBeenCalledTimes(1);
    expect(mock.channel.mock.calls[0][0]).toMatch(/^ch_formas_/);

    const canal = mock.channel.mock.results[0].value;
    expect(canal._onCalls).toHaveLength(1);
    expect(canal._onCalls[0].evento).toBe("postgres_changes");
    expect(canal._onCalls[0].filtro).toEqual({ event: "*", schema: "public", table: "tab_formas_pagamento" });
    cleanup();
  });
});

// R72-T4 — callback ativo: SUBSCRIBED entrega dados mapeados.
describe("R72-T4 — callback ativo entrega dados mapeados", () => {
  it("usando o escutarFormasPagamento real, SUBSCRIBED dispara fetchFormasPagamento e entrega os dados mapeados", async () => {
    mock.rpc = rpcResolvido([{ id: 1, nome: "Dinheiro", tipo: "dinheiro", permite_troco: true, ativo: true, loja_id: 5 }]);
    const onMudanca = vi.fn();

    const cleanup = escutarFormasPagamento(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0]).toHaveLength(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 1, nome: "Dinheiro", tipo: "dinheiro", permiteTroco: true, active: true, lojaId: 5 });
    cleanup();
  });

  it("evento postgres_changes também dispara reload e entrega dados", async () => {
    mock.rpc = rpcResolvido([{ id: 2, nome: "Cartão", tipo: "cartao", permite_troco: false, ativo: true, loja_id: null }]);
    const onMudanca = vi.fn();

    const cleanup = escutarFormasPagamento(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(canal._reloadHandlers.length).toBeGreaterThanOrEqual(1);
    canal._reloadHandlers[0]();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 2, nome: "Cartão" });
    cleanup();
  });
});

// Guard A pré-existente (dentro da própria função, não introduzida por
// R72): lista vazia é descartada, onMudanca nunca chamado — preservado
// sem alteração.
describe("Guard pré-existente preservada: lista vazia é descartada (sem alteração neste microgate)", () => {
  it("fetchFormasPagamento resolvendo array vazio: reload NÃO chama onMudanca", async () => {
    mock.rpc = rpcResolvido([]);
    const onMudanca = vi.fn();

    const cleanup = escutarFormasPagamento(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R72-T6 — cleanup chama removeChannel.
describe("R72-T6 — cleanup preservado", () => {
  it("o cleanup retornado chama supabase.removeChannel exatamente uma vez", () => {
    const cleanup = escutarFormasPagamento(vi.fn());
    expect(mock.removeChannel).not.toHaveBeenCalled();
    cleanup();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R72-T7 — callback tardio após cleanup (Guard B funcional, NOVO neste
// microgate): reload disparado pela assinatura (SUBSCRIBED) resolvido
// DEPOIS do cleanup não deve entregar onMudanca.
describe("R72-T7 — callback tardio após cleanup é bloqueado (Guard B funcional, novo em R72)", () => {
  it("reload via SUBSCRIBED pendente no momento do cleanup: resolver depois do cleanup não chama onMudanca", async () => {
    const { rpc, deferred } = rpcDeferido();
    mock.rpc = rpc;
    const onMudanca = vi.fn();

    const cleanup = escutarFormasPagamento(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED"); // dispara reload(), fica pendente em `deferred`

    cleanup(); // cancelado = true ANTES do reload resolver

    deferred.resolve({ data: [{ id: 3, nome: "Pix", tipo: "pix", permite_troco: false, ativo: true, loja_id: null }], error: null });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R72-T8 — Promise pendente durante cleanup disparada por evento
// postgres_changes (não pela assinatura inicial).
describe("R72-T8 — promise pendente durante cleanup via evento postgres_changes", () => {
  it("reload disparado por evento remoto, pendente no momento do cleanup, não entrega onMudanca após resolver", async () => {
    const { rpc, deferred } = rpcDeferido();
    mock.rpc = rpc;
    const onMudanca = vi.fn();

    const cleanup = escutarFormasPagamento(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._reloadHandlers[0](); // simula evento remoto (reload pendente)

    cleanup();

    deferred.resolve({ data: [{ id: 4, nome: "Vale", tipo: "vale", permite_troco: false, ativo: true, loja_id: null }], error: null });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
  });
});

// R72-T9 — remount: a montagem antiga nunca entrega após o cleanup; a
// nova monta e recebe normalmente.
describe("R72-T9 — remount", () => {
  it("callback capturado da montagem antiga, resolvido após cleanup, não entrega; a nova montagem funciona normalmente", async () => {
    const { rpc, deferred } = rpcDeferido();
    mock.rpc = rpc;
    const onMudanca1 = vi.fn();

    const cleanup1 = escutarFormasPagamento(onMudanca1);
    const canal1 = mock.channel.mock.results[0].value;
    canal1._subscribeCb("SUBSCRIBED");
    cleanup1();

    mock.rpc = rpcResolvido([{ id: 5, nome: "Boleto", tipo: "boleto", permite_troco: false, ativo: true, loja_id: null }]);
    const onMudanca2 = vi.fn();
    const cleanup2 = escutarFormasPagamento(onMudanca2);
    const canal2 = mock.channel.mock.results[1].value;
    canal2._subscribeCb("SUBSCRIBED");

    deferred.resolve({ data: [{ id: 99, nome: "Tardio", tipo: "x", permite_troco: false, ativo: true, loja_id: null }], error: null });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca1).not.toHaveBeenCalled();
    expect(onMudanca2).toHaveBeenCalledTimes(1);
    expect(onMudanca2.mock.calls[0][0][0]).toMatchObject({ id: 5, nome: "Boleto" });
    cleanup2();
  });
});

// R72-T10 — isolamento entre instâncias: duas instâncias simultâneas não
// compartilham a flag `cancelado` (closures independentes).
describe("R72-T10 — isolamento entre instâncias simultâneas", () => {
  it("cleanup de uma instância não bloqueia a entrega de outra instância ativa", async () => {
    mock.rpc = rpcResolvido([{ id: 6, nome: "A", tipo: "x", permite_troco: false, ativo: true, loja_id: null }]);
    const onMudancaA = vi.fn();
    const cleanupA = escutarFormasPagamento(onMudancaA);
    cleanupA(); // instância A cancelada

    mock.rpc = rpcResolvido([{ id: 7, nome: "B", tipo: "x", permite_troco: false, ativo: true, loja_id: null }]);
    const onMudancaB = vi.fn();
    const cleanupB = escutarFormasPagamento(onMudancaB);
    const canalB = mock.channel.mock.results[1].value;
    canalB._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudancaA).not.toHaveBeenCalled();
    expect(onMudancaB).toHaveBeenCalledTimes(1);
    cleanupB();
  });
});

// R72-T13 — sem callback duplicado: dois reloads distintos e completos
// geram exatamente duas entregas (sem acúmulo/duplicação por disparo).
describe("R72-T13 — sem callback duplicado", () => {
  it("SUBSCRIBED seguido de um evento postgres_changes gera exatamente duas entregas (uma por reload)", async () => {
    mock.rpc = rpcResolvido([{ id: 8, nome: "C", tipo: "x", permite_troco: false, ativo: true, loja_id: null }]);
    const onMudanca = vi.fn();

    const cleanup = escutarFormasPagamento(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    canal._reloadHandlers[0]();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(2);
    cleanup();
  });
});

// R72-T16/T17 — falha no fetch é absorvida silenciosamente (try/catch
// preexistente), sem lançar e sem entregar dados inválidos.
describe("R72 — falha no fetch durante reload não entrega dados inválidos (try/catch preservado)", () => {
  it("rpc rejeitando: reload absorve via catch silencioso, onMudanca nunca chamado", async () => {
    mock.rpc = vi.fn(() => Promise.reject(new Error("rpc falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarFormasPagamento(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._subscribeCb("SUBSCRIBED")).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R72-T14 — SENTINELA: mutação real removendo Guard B deve provocar
// falha do teste. Mutação em memória (sem escrever arquivos históricos):
// construímos uma variante do corpo real de escutarFormasPagamento, lida
// do próprio arquivo fonte, com a checagem "if (cancelado) return"
// removida por substituição de string em memória, e executamos essa
// variante via `new Function` — o mesmo reload-tardio do R72-T7 deve
// então entregar `onMudanca` (prova de que o teste R72-T7 reprovaria se
// a Guard B real fosse removida).
describe("R72-T14 — sentinela: mutação em memória removendo Guard B provoca falha esperada", () => {
  it("o literal fonte de escutarFormasPagamento contém a flag de cancelamento (cancelado) e a checagem pós-await", () => {
    const fnStart = SUPABASE_LIB_SOURCE.indexOf("export function escutarFormasPagamento(onMudanca) {");
    expect(fnStart).toBeGreaterThan(-1);
    const fnEnd = SUPABASE_LIB_SOURCE.indexOf("\n}", fnStart) + 2;
    const fnSrc = SUPABASE_LIB_SOURCE.slice(fnStart, fnEnd);
    expect(fnSrc).toContain("let cancelado = false");
    expect(fnSrc).toContain("if (cancelado) return");
    expect(fnSrc).toContain("cancelado = true");
  });

  it("variante em memória SEM a checagem 'if (cancelado) return' entrega onMudanca tardiamente (prova de que a Guard B real previne isso)", async () => {
    const fnStart = SUPABASE_LIB_SOURCE.indexOf("export function escutarFormasPagamento(onMudanca) {");
    const fnEnd = SUPABASE_LIB_SOURCE.indexOf("\n}", fnStart) + 2;
    const fnSrc = SUPABASE_LIB_SOURCE.slice(fnStart, fnEnd);
    expect(fnSrc).toContain("if (cancelado) return");
    const fnSrcMutado = fnSrc
      .replace(/\s*if \(cancelado\) return\r?\n?/, "\n")
      .replace(/^export\s+/, "");
    expect(fnSrcMutado).not.toContain("if (cancelado) return");

    const canalFake = { on() { return this; }, subscribe(cb) { this._cb = cb; return this; } };
    const scope = {
      fetchFormasPagamento: async () => [{ id: 10, nome: "Mutado", tipo: "x", permiteTroco: false, active: true, lojaId: null }],
      supabase: {
        channel: () => canalFake,
        removeChannel: vi.fn(),
      },
      Array,
      Math,
    };
    const factory = new Function("scope", `with (scope) { return (${fnSrcMutado}); }`);
    const escutarFormasPagamentoMutado = factory(scope);

    const onMudanca = vi.fn();
    const cleanup = escutarFormasPagamentoMutado(onMudanca);
    canalFake._cb("SUBSCRIBED"); // dispara reload(), promise já resolvida (fetchFormasPagamento não é deferido aqui)
    cleanup(); // sem a checagem, a entrega pendente de microtask ainda ocorre após este ponto

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    // Com a Guard B removida (mutação em memória), a entrega tardia NÃO
    // é bloqueada — ao contrário do comportamento real (R72-T7).
    expect(onMudanca).toHaveBeenCalledTimes(1);
  });
});

// R72-T15 — SENTINELA: mutação real removendo Guard A (App.jsx) deve
// provocar falha do teste. Guard A pertence a App.jsx (não alterado por
// este microgate) — verificado estaticamente: se o marcador literal for
// removido do arquivo fonte, esta asserção falha.
describe("R72-T15 — sentinela: ausência do marcador de Guard A (App.jsx) provoca falha esperada", () => {
  it("o marcador literal da Guard A ('if (!acessosCancelado) { try {' imediatamente antes do call-site) precisa estar presente", () => {
    expect(PRECEDING).toContain("if (!acessosCancelado) { try {");
    expect(EFFECT_SRC).toContain(CALL_MARKER_START);
  });
});

// R72-T11 — assinatura pública inalterada (onMudanca único parâmetro).
describe("R72-T11 — assinatura pública inalterada", () => {
  it("escutarFormasPagamento.length é 1 (apenas onMudanca, sem novos parâmetros)", () => {
    expect(escutarFormasPagamento.length).toBe(1);
  });
});

// Nenhum cenário marcado como skip/todo.
describe("R72 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});
