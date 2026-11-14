// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R74 — Teste permanente do lifecycle Realtime de Produtos
// (bootstrap em src/App.jsx + escutarProdutos em src/lib/supabase.js,
// função standalone).
//
// Escopo estrito: apenas a função `escutarProdutos` em src/lib/supabase.js
// (Guard B funcional introduzida neste microgate) e o call-site já
// existente em src/App.jsx (Guard A, NÃO alterado por este microgate).
//
// Contrato real de escutarProdutos(onMudanca) em src/lib/supabase.js
// (linhas ~212-229): monta o canal (`supabase.channel('ch_produtos_' +
// random).on('postgres_changes', { event: 'INSERT', ... }, reload)
// .on(..., { event: 'UPDATE', ... }, reload).on(..., { event: 'DELETE',
// ... }, reload).subscribe(...)`); em SUBSCRIBED ou em qualquer dos três
// eventos postgres_changes, dispara `reload()` assíncrono via
// `fetchProdutos()` dentro de um try/catch silencioso. Filtro de lista
// vazia pré-existente preservado: se `fetchProdutos()` resolver em um
// array vazio, `onMudanca` NÃO é chamado (evita zerar produtos na UI em
// rede/RLS transitório). Guard B (novo, R74): flag `cancelado` fechada
// na closure, checada logo após o `await fetchProdutos()` (antes do
// filtro de lista vazia) e marcada no cleanup ANTES do `removeChannel`,
// bloqueando qualquer entrega tardia de `onMudanca`.
//
// Call-site real em src/App.jsx (dentro do array `unsubs`, linha ~892):
//   acessosCancelado ? null : escutarProdutos(setProducts)
// Guard A (App.jsx) preservado sem alteração; callback continua sendo a
// referência direta `setProducts` (sem Guard B local em App.jsx — fora de
// escopo deste microgate, conforme autorização).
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
// verificação literal do call-site de Produtos (sem alterar o arquivo;
// apenas leitura).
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

// R74-T6/T11/T15 — localização literal do call-site de escutarProdutos
// (busca EOL-agnóstica via indexOf de pedaços conhecidos, evitando
// hardcode de CRLF/LF). Guard A real é a própria expressão ternária
// (diferente do padrão "if (!acessosCancelado) { try {" usado por
// outros listeners) — ambos preservam a mesma semântica de guarda.
const CALL_MARKER_START = "acessosCancelado ? null : escutarProdutos(setProducts)";
if (!EFFECT_SRC.includes(CALL_MARKER_START)) {
  throw new Error(
    "Extração literal falhou: call-site \"acessosCancelado ? null : escutarProdutos(setProducts)\" " +
    "não encontrado em src/App.jsx — a assinatura real pode ter sido alterada (fora do escopo R74)."
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/.../R73).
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

// fetchProdutos() passa por lerRpcOuSelect (rpc + fallback select), com
// mais saltos de microtask que um select direto — usamos uma folga maior
// e fixa para não acoplar o teste ao número exato de awaits internos.
async function flushMicro(n = 12) {
  for (let i = 0; i < n; i++) await Promise.resolve();
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege o registro (Guard A ternária) de Produtos", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(CALL_MARKER_START);
  });

  it("preserva o callback direto setProducts (assinatura pública inalterada; sem Guard B local em App.jsx)", () => {
    expect(EFFECT_SRC).toContain("escutarProdutos(setProducts)");
  });
});

// R74-T6/T9 — Guard A (App.jsx): unmount antes da conclusão do
// bootstrap não registra o listener.
describe("R74-T6 — Guard A existente (App.jsx): unmount antes do bootstrap não registra o listener", () => {
  it("escutarProdutos nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const produtos = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarProdutos: produtos.spy, fetchProdutos: () => deferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(produtos.spy).not.toHaveBeenCalled();
  });
});

// R74-T1 — mount normal registra exatamente uma assinatura.
describe("R74-T1 — registro único: mount normal registra uma assinatura", () => {
  it("escutarProdutos é chamado exatamente uma vez ao montar", async () => {
    const produtos = makeSpy();
    const effectFn = buildEffect({ escutarProdutos: produtos.spy });
    montar(effectFn);
    await flush();
    expect(produtos.spy).toHaveBeenCalledTimes(1);
  });
});

// R74-T11 — outros listeners do mesmo bootstrap continuam intactos.
describe("R74-T11 — sem alteração de outros listeners do bootstrap", () => {
  it("escutarUsuarios, escutarCategorias e escutarCargos continuam sendo chamados normalmente no mount", async () => {
    const usuarios = makeSpy();
    const categorias = makeSpy();
    const cargos = makeSpy();
    const effectFn = buildEffect({
      escutarUsuarios: usuarios.spy,
      escutarCategorias: categorias.spy,
      escutarCargos: cargos.spy,
    });
    montar(effectFn);
    await flush();
    expect(usuarios.spy).toHaveBeenCalledTimes(1);
    expect(categorias.spy).toHaveBeenCalledTimes(1);
    expect(cargos.spy).toHaveBeenCalledTimes(1);
  });
});

// ────────────────────────────────────────────────────────────
// PARTE 2 — escutarProdutos real (src/lib/supabase.js), com o client
// @supabase/supabase-js mockado.
// ────────────────────────────────────────────────────────────

const mock = vi.hoisted(() => ({ channel: null, removeChannel: null, from: null, rpc: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
    channel: (...args) => mock.channel(...args),
    removeChannel: (...args) => mock.removeChannel(...args),
    from: (...args) => mock.from(...args),
    rpc: (...args) => mock.rpc(...args),
  }),
}));

const { escutarProdutos } = await import("../src/lib/supabase.js");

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

// Mock da cadeia real usada por fetchProdutos(): primeiro
// supabase.rpc('app_listar_produtos') (aqui sempre erro, forçando o
// fallback) e depois supabase.from('tab_produtos').select('*')
// .order('id', { ascending: true }).
function createFromMock({ data = null, error = null, promise = null } = {}) {
  return vi.fn((tabela) => ({
    _tabela: tabela,
    select: () => ({
      order: () => promise ?? Promise.resolve({ data, error }),
    }),
  }));
}

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mock.rpc = vi.fn(async () => ({ data: null, error: { message: "rpc ausente (simulado)" } }));
  mock.from = createFromMock({ data: [] });
});

// R74-T2 — assinatura correta: escutarProdutos(onMudanca).
describe("R74-T2 — assinatura correta", () => {
  it("escutarProdutos aceita (onMudanca) e retorna uma função de cleanup", () => {
    const cleanup = escutarProdutos(vi.fn());
    expect(typeof cleanup).toBe("function");
    cleanup();
  });
});

// R74-T3 — canal, tabela e eventos corretos.
describe("R74-T3 — canal/tabela/eventos corretos", () => {
  it("o canal é registrado com prefixo ch_produtos_ e .on é chamado para INSERT/UPDATE/DELETE em tab_produtos", () => {
    const cleanup = escutarProdutos(vi.fn());
    expect(mock.channel).toHaveBeenCalledTimes(1);
    expect(mock.channel.mock.calls[0][0]).toMatch(/^ch_produtos_/);

    const canal = mock.channel.mock.results[0].value;
    expect(canal._onCalls).toHaveLength(3);
    const eventos = canal._onCalls.map((c) => c.filtro.event);
    expect(eventos).toEqual(["INSERT", "UPDATE", "DELETE"]);
    canal._onCalls.forEach((c) => {
      expect(c.evento).toBe("postgres_changes");
      expect(c.filtro.schema).toBe("public");
      expect(c.filtro.table).toBe("tab_produtos");
    });
    cleanup();
  });

  it("fetchProdutos() consulta tab_produtos (via fallback SELECT, RPC ausente)", async () => {
    mock.from = createFromMock({ data: [{ id: 1, nome: "Pizza", preco: 30, ativo: true }] });
    const onMudanca = vi.fn();
    const cleanup = escutarProdutos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(mock.from).toHaveBeenCalledWith("tab_produtos");
    expect(onMudanca).toHaveBeenCalledTimes(1);
    cleanup();
  });
});

// R74-T4 — callback ativo: SUBSCRIBED entrega dados mapeados.
describe("R74-T4 — callback ativo entrega dados mapeados", () => {
  it("usando o escutarProdutos real, SUBSCRIBED dispara fetchProdutos() e entrega os dados mapeados", async () => {
    mock.from = createFromMock({ data: [{ id: 1, nome: "Pizza", preco: 30, ativo: true, loja_id: 5 }] });
    const onMudanca = vi.fn();

    const cleanup = escutarProdutos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0]).toHaveLength(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 1, name: "Pizza", price: 30, active: true, lojaId: 5 });
    cleanup();
  });

  it("evento postgres_changes (ex.: UPDATE) também dispara reload e entrega dados", async () => {
    mock.from = createFromMock({ data: [{ id: 2, nome: "Suco", preco: 8, ativo: true }] });
    const onMudanca = vi.fn();

    const cleanup = escutarProdutos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(canal._reloadHandlers.length).toBeGreaterThanOrEqual(2);
    canal._reloadHandlers[1](); // UPDATE

    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 2, name: "Suco" });
    cleanup();
  });
});

// Filtro de lista vazia preservado (pré-existente, não alterado por este
// microgate): escutarProdutos NÃO entrega onMudanca quando
// fetchProdutos() resolve em array vazio (evita zerar produtos na UI em
// rede/RLS transitório).
describe("R74 — filtro de lista vazia preservado (sem alteração neste microgate)", () => {
  it("fetchProdutos() resolvendo array vazio: reload NÃO chama onMudanca", async () => {
    mock.from = createFromMock({ data: [] });
    const onMudanca = vi.fn();

    const cleanup = escutarProdutos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await flushMicro();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R74-T7 — cleanup chama removeChannel.
describe("R74-T7 — cleanup preservado", () => {
  it("o cleanup retornado chama supabase.removeChannel exatamente uma vez", () => {
    const cleanup = escutarProdutos(vi.fn());
    expect(mock.removeChannel).not.toHaveBeenCalled();
    cleanup();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R74-T8 — callback tardio após cleanup (Guard B funcional, NOVO neste
// microgate): reload disparado pela assinatura (SUBSCRIBED) resolvido
// DEPOIS do cleanup não deve entregar onMudanca.
describe("R74-T8 — callback tardio após cleanup é bloqueado (Guard B funcional, novo em R74)", () => {
  it("reload via SUBSCRIBED pendente no momento do cleanup: resolver depois do cleanup não chama onMudanca", async () => {
    const deferred = createDeferred();
    mock.from = createFromMock({ promise: deferred.promise });
    const onMudanca = vi.fn();

    const cleanup = escutarProdutos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED"); // dispara reload(), fica pendente em `deferred`

    cleanup(); // cancelado = true ANTES do reload resolver

    deferred.resolve({ data: [{ id: 3, nome: "Tardio", preco: 1, ativo: true }], error: null });
    await flushMicro();

    expect(onMudanca).not.toHaveBeenCalled();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R74-T9 — Promise pendente durante cleanup disparada por evento
// postgres_changes (não pela assinatura inicial).
describe("R74-T9 — promise pendente durante cleanup via evento postgres_changes", () => {
  it("reload disparado por evento remoto (DELETE), pendente no momento do cleanup, não entrega onMudanca após resolver", async () => {
    const deferred = createDeferred();
    mock.from = createFromMock({ promise: deferred.promise });
    const onMudanca = vi.fn();

    const cleanup = escutarProdutos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._reloadHandlers[2](); // DELETE — simula evento remoto (reload pendente)

    cleanup();

    deferred.resolve({ data: [{ id: 4, nome: "Tardio2", preco: 1, ativo: true }], error: null });
    await flushMicro();

    expect(onMudanca).not.toHaveBeenCalled();
  });
});

// R74-T10 — remount: a montagem antiga nunca entrega após o cleanup; a
// nova monta e recebe normalmente.
describe("R74-T10 — remount", () => {
  it("callback capturado da montagem antiga, resolvido após cleanup, não entrega; a nova montagem funciona normalmente", async () => {
    const deferred = createDeferred();
    mock.from = createFromMock({ promise: deferred.promise });
    const onMudanca1 = vi.fn();

    const cleanup1 = escutarProdutos(onMudanca1);
    const canal1 = mock.channel.mock.results[0].value;
    canal1._subscribeCb("SUBSCRIBED");
    cleanup1();

    mock.from = createFromMock({ data: [{ id: 5, nome: "Novo", preco: 20, ativo: true }] });
    const onMudanca2 = vi.fn();
    const cleanup2 = escutarProdutos(onMudanca2);
    const canal2 = mock.channel.mock.results[1].value;
    canal2._subscribeCb("SUBSCRIBED");

    deferred.resolve({ data: [{ id: 99, nome: "Fantasma", preco: 999, ativo: true }], error: null });
    await flushMicro();

    expect(onMudanca1).not.toHaveBeenCalled();
    expect(onMudanca2).toHaveBeenCalledTimes(1);
    expect(onMudanca2.mock.calls[0][0][0]).toMatchObject({ id: 5 });
    cleanup2();
  });
});

// R74-T12 — isolamento entre instâncias: duas instâncias simultâneas não
// compartilham a flag `cancelado` (closures independentes).
describe("R74-T12 — isolamento entre instâncias simultâneas", () => {
  it("cleanup de uma instância não bloqueia a entrega de outra instância ativa", async () => {
    mock.from = createFromMock({ data: [{ id: 6, nome: "A", preco: 10, ativo: true }] });
    const onMudancaA = vi.fn();
    const cleanupA = escutarProdutos(onMudancaA);
    cleanupA(); // instância A cancelada

    mock.from = createFromMock({ data: [{ id: 7, nome: "B", preco: 20, ativo: true }] });
    const onMudancaB = vi.fn();
    const cleanupB = escutarProdutos(onMudancaB);
    const canalB = mock.channel.mock.results[1].value;
    canalB._subscribeCb("SUBSCRIBED");

    await flushMicro();

    expect(onMudancaA).not.toHaveBeenCalled();
    expect(onMudancaB).toHaveBeenCalledTimes(1);
    cleanupB();
  });
});

// R74-T13 — sem callback duplicado: dois reloads distintos e completos
// geram exatamente duas entregas (sem acúmulo/duplicação por disparo).
describe("R74-T13 — sem callback duplicado", () => {
  it("SUBSCRIBED seguido de um evento postgres_changes (INSERT) gera exatamente duas entregas (uma por reload)", async () => {
    mock.from = createFromMock({ data: [{ id: 8, nome: "C", preco: 10, ativo: true }] });
    const onMudanca = vi.fn();

    const cleanup = escutarProdutos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    canal._reloadHandlers[0](); // INSERT
    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(2);
    cleanup();
  });
});

// Falha no fetch é absorvida silenciosamente (try/catch preexistente),
// sem lançar e sem entregar dados inválidos.
describe("R74 — falha no fetch durante reload não entrega dados inválidos (try/catch preservado)", () => {
  it("from() rejeitando: reload absorve via catch silencioso, onMudanca nunca chamado", async () => {
    mock.from = vi.fn(() => ({ select: () => ({ order: () => Promise.reject(new Error("from falhou (simulado)")) }) }));
    const onMudanca = vi.fn();

    const cleanup = escutarProdutos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._subscribeCb("SUBSCRIBED")).not.toThrow();

    await flushMicro();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R74-T14 — SENTINELA: mutação real removendo Guard B deve provocar
// falha do teste. Mutação em memória (sem escrever arquivos históricos):
// construímos uma variante do corpo real de escutarProdutos, lida do
// próprio arquivo fonte, com a checagem "if (cancelado) return" removida
// por substituição de string em memória, e executamos essa variante via
// `new Function` — o mesmo reload-tardio do R74-T8 deve então entregar
// `onMudanca` (prova de que o teste R74-T8 reprovaria se a Guard B real
// fosse removida).
describe("R74-T14 — sentinela: mutação em memória removendo Guard B provoca falha esperada", () => {
  it("o literal fonte de escutarProdutos contém a flag de cancelamento (cancelado) e a checagem pós-await", () => {
    const fnStart = SUPABASE_LIB_SOURCE.indexOf("export function escutarProdutos(onMudanca) {");
    expect(fnStart).toBeGreaterThan(-1);
    const fnEnd = SUPABASE_LIB_SOURCE.indexOf("\n}", fnStart) + 2;
    const fnSrc = SUPABASE_LIB_SOURCE.slice(fnStart, fnEnd);
    expect(fnSrc).toContain("let cancelado = false");
    expect(fnSrc).toContain("if (cancelado) return");
    expect(fnSrc).toContain("cancelado = true");
  });

  it("variante em memória SEM a checagem 'if (cancelado) return' entrega onMudanca tardiamente (prova de que a Guard B real previne isso)", async () => {
    const fnStart = SUPABASE_LIB_SOURCE.indexOf("export function escutarProdutos(onMudanca) {");
    const fnEnd = SUPABASE_LIB_SOURCE.indexOf("\n}", fnStart) + 2;
    const fnSrc = SUPABASE_LIB_SOURCE.slice(fnStart, fnEnd);
    expect(fnSrc).toContain("if (cancelado) return");
    const fnSrcMutado = fnSrc
      .replace(/\r?\n\s*if \(cancelado\) return\r?\n/, "\n")
      .replace(/^export\s+/, "");
    expect(fnSrcMutado).not.toContain("if (cancelado) return");

    const canalFake = { on() { return this; }, subscribe(cb) { this._cb = cb; return this; } };
    const scope = {
      fetchProdutos: async () => [{ id: 10, nome: "mutado" }],
      supabase: {
        channel: () => canalFake,
        removeChannel: vi.fn(),
      },
      Array,
      Math,
    };
    const factory = new Function("scope", `with (scope) { return (${fnSrcMutado}); }`);
    const escutarProdutosMutado = factory(scope);

    const onMudanca = vi.fn();
    const cleanup = escutarProdutosMutado(onMudanca);
    canalFake._cb("SUBSCRIBED"); // dispara reload(), promise já resolvida (fetchProdutos não é deferido aqui)
    cleanup(); // sem a checagem, a entrega pendente de microtask ainda ocorre após este ponto

    await flushMicro();

    // Com a Guard B removida (mutação em memória), a entrega tardia NÃO
    // é bloqueada — ao contrário do comportamento real (R74-T8).
    expect(onMudanca).toHaveBeenCalledTimes(1);
  });
});

// R74-T16 — SENTINELA: mutação em memória removendo o filtro de lista
// vazia (pré-existente) deve provocar entrega com array vazio, ao
// contrário do comportamento real preservado (prova complementar de que
// o filtro de lista vazia continua ativo e é coberto por este arquivo).
describe("R74-T16 — sentinela: mutação em memória removendo o filtro de lista vazia provoca entrega indevida", () => {
  it("variante em memória SEM o filtro de lista vazia entrega onMudanca([]) (prova de que o filtro real previne isso)", async () => {
    const fnStart = SUPABASE_LIB_SOURCE.indexOf("export function escutarProdutos(onMudanca) {");
    const fnEnd = SUPABASE_LIB_SOURCE.indexOf("\n}", fnStart) + 2;
    const fnSrc = SUPABASE_LIB_SOURCE.slice(fnStart, fnEnd);
    expect(fnSrc).toContain("if (Array.isArray(lista) && lista.length === 0) return");
    const fnSrcMutado = fnSrc
      .replace(/\r?\n\s*if \(Array\.isArray\(lista\) && lista\.length === 0\) return\r?\n/, "\n")
      .replace(/^export\s+/, "");
    expect(fnSrcMutado).not.toContain("lista.length === 0");

    const canalFake = { on() { return this; }, subscribe(cb) { this._cb = cb; return this; } };
    const scope = {
      fetchProdutos: async () => [],
      supabase: {
        channel: () => canalFake,
        removeChannel: vi.fn(),
      },
      Array,
      Math,
    };
    const factory = new Function("scope", `with (scope) { return (${fnSrcMutado}); }`);
    const escutarProdutosMutado = factory(scope);

    const onMudanca = vi.fn();
    const cleanup = escutarProdutosMutado(onMudanca);
    canalFake._cb("SUBSCRIBED");

    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca).toHaveBeenCalledWith([]);
    cleanup();
  });
});

// R74-T15 — SENTINELA: mutação real removendo Guard A (App.jsx) deve
// provocar falha do teste. Guard A pertence a App.jsx (não alterado por
// este microgate) — verificado estaticamente: se o marcador literal for
// removido do arquivo fonte, esta asserção falha.
describe("R74-T15 — sentinela: ausência do marcador de Guard A (App.jsx) provoca falha esperada", () => {
  it("o marcador literal da Guard A ('acessosCancelado ? null : escutarProdutos(setProducts)') precisa estar presente", () => {
    expect(EFFECT_SRC).toContain(CALL_MARKER_START);
  });
});

// R74-T5 — assinatura pública inalterada (onMudanca único parâmetro).
describe("R74-T5 — assinatura pública inalterada", () => {
  it("escutarProdutos.length é 1 (apenas onMudanca, sem novos parâmetros)", () => {
    expect(escutarProdutos.length).toBe(1);
  });
});

// Nenhum cenário marcado como skip/todo.
describe("R74 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});
