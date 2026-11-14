// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R58 — Teste permanente do lifecycle Realtime de
// ImpressoesCozinha (bootstrap em src/App.jsx + escutarImpressoesCozinha
// real em src/lib/supabase.js, função standalone).
//
// Escopo estrito: a chamada `escutarImpressoesCozinha` dentro do
// useEffect de bootstrap principal (GUARD A: registro tardio; GUARD B:
// entrega tardia via callback), preservando todas as guardas já
// existentes de R21/.../R57 (incluindo Impressoras, protegida pelo
// microgate 10D-R57 — ver tests/realtime-impressoras-lifecycle.test.js).
//
// Contrato real de escutarImpressoesCozinha(onMudanca, lojaId = null) em
// src/lib/supabase.js: monta o canal (`supabase.channel('ch_impressoes_'
// + ...).on('postgres_changes', { event: '*', schema: 'public', table:
// 'tab_impressoes_cozinha' }, reload).subscribe(...)`) e, em SUBSCRIBED
// ou em qualquer evento postgres_changes, dispara `reload()` assíncrono
// via `fetchImpressoesCozinha(lojaId)` dentro de um try/catch silencioso
// (`catch { /* ignore */ }`). NÃO HÁ descarte de lista vazia — uma lista
// vazia É entregue normalmente via onMudanca([]) (mesmo padrão de
// escutarImpressoras/R57). O call-site real em App.jsx chamava
// `escutarImpressoesCozinha(setImpressoesCozinha, lojaAtual)` com DOIS
// argumentos (onMudanca, lojaId) e `catch {}` SEM comentário; a Guard
// A+B aplicada neste microgate envolve essa mesma chamada sem alterar
// assinatura nem o segundo argumento `lojaAtual`, preservando o catch
// vazio original.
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
        // R58 (igual R21/.../R57): exige a presença do helper real de
        // bootstrap (`iniciar()` + `acessosCancelado`) para não confundir
        // este useEffect com o de VersoesAdmin ou qualquer outro
        // componente que também declare `acessosCancelado`.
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

// R58 — Guard A (registro) + Guard B (entrega) sobre escutarImpressoesCozinha.
// Extraído literalmente do bloco real (evita hardcode de EOL: o arquivo
// fonte usa CRLF).
const CALL_START = SOURCE.indexOf("if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarImpressoesCozinha(");
if (CALL_START === -1) {
  throw new Error("Extração literal falhou: bloco Guard A de escutarImpressoesCozinha não encontrado em src/App.jsx (R58).");
}
const CALL_END = SOURCE.indexOf("\r\n        }", CALL_START) + "\r\n        }".length;
const GUARD_A_MARKER = SOURCE.slice(CALL_START, CALL_END);
const GUARD_B_MARKER = "if (!acessosCancelado) setImpressoesCozinha(dados);";

const REQUIRED_MARKERS = [
  // R58 — nova guarda (ImpressoesCozinha), registro E entrega tardia
  GUARD_A_MARKER,
  // R57 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarImpressoras(",
  // R56 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarSetoresCozinha(",
  // R55 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalTemplateRegras(",
  // R54 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalTemplates(",
  // R53 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarLojaFiscalRegras(",
  // R52 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalRegraVersoes(",
  // R51 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalRegras(",
  // R21/R23 — guardas anteriores que devem permanecer intactas
  "acessosCancelado ? null : escutarProdutos(setProducts)",
  "acessosCancelado ? null : escutarUsuarios(setUsers)",
  "acessosCancelado ? null : escutarAcessos(handleAcessosRemoto)",
  "acessosCancelado ? null : escutarPedidos(setOrders",
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R58 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Impressoras/SetoresCozinha/` +
    "FiscalTemplateRegras/FiscalTemplates/LojaFiscalRegras/FiscalRegraVersoes/FiscalRegras/Acessos/" +
    "Produtos/Usuários/Pedidos pode ter sido removida ou alterada incompativelmente."
  );
}

// R58-T5/T6: preservação do try/catch original SEM comentário (nenhum
// comentário existia no call-site real antes de R58).
if (!EFFECT_SRC.includes(GUARD_A_MARKER) || !GUARD_A_MARKER.trimEnd().endsWith("} catch {}\r\n        }")) {
  throw new Error(
    'Extração literal falhou: catch de escutarImpressoesCozinha deveria permanecer vazio ("} catch {}"), sem comentário adicionado.'
  );
}

// R58: segundo argumento `lojaAtual` preservado (assinatura original).
if (!GUARD_A_MARKER.includes("escutarImpressoesCozinha((dados) => {") || !GUARD_A_MARKER.includes("}, lojaAtual));")) {
  throw new Error("Extração literal falhou: segundo argumento `lojaAtual` de escutarImpressoesCozinha não foi preservado.");
}

// GUARDED_CARGOS_MARKER: escutarCargos ganhou Guard A+B no MICROGATE
// 10D-R59 (ver tests/realtime-cargos-lifecycle.test.js); mantido aqui
// apenas como regressão de que o call-site protegido permanece intacto
// e não foi alterado por R58.
const GUARDED_CARGOS_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }";
// escutarClientes ganhou Guard A+B no MICROGATE 10D-R60 (ver
// tests/realtime-clientes-lifecycle.test.js); mantido aqui como
// regressao de que o call-site protegido permanece intacto.
const GUARDED_CLIENTES_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarClientes((dados) => { if (!acessosCancelado) setClientes(dados); })); } catch {} }";
const UNGUARDED_MARKERS = [];
if (!EFFECT_SRC.includes(GUARDED_CARGOS_MARKER)) {
  throw new Error(`Extração literal falhou: marcador protegido de escutarCargos (Guard A+B, R59) ausente: "${GUARDED_CARGOS_MARKER}".`);
}
if (!EFFECT_SRC.includes(GUARDED_CLIENTES_MARKER)) {
  throw new Error(`Extração literal falhou: marcador protegido de escutarClientes (Guard A+B, R60) ausente: "${GUARDED_CLIENTES_MARKER}".`);
}
for (const marker of UNGUARDED_MARKERS) {
  if (!EFFECT_SRC.includes(marker)) {
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R58) ausente: "${marker}".`);
  }
}

// As demais chamadas `escutar*` do bootstrap (fora de ImpressoesCozinha)
// continuam exatamente como antes do R58 — verificado via contagem
// total de call-sites `unsubs.push(escutar` + os 4 iniciais em array.
const TOTAL_ARRAY_CALLS = 4; // escutarProdutos/Usuarios/Acessos/Pedidos (array `unsubs = [...]`)
const TOTAL_PUSH_CALLS = (EFFECT_SRC.match(/unsubs\.push\(escutar/g) || []).length;
if (TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS !== 44) {
  throw new Error(
    `Extração literal falhou: esperado 44 chamadas escutar* no total (4 no array + ${TOTAL_PUSH_CALLS} via unsubs.push), ` +
    `encontrado ${TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS}. O R58 não deve alterar a contagem total de call-sites.`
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

// Spy que captura o callback real recebido por escutarImpressoesCozinha
// (necessário para simular entrega tardia do canal diretamente no
// nível do bootstrap, sem depender do client Supabase mockado).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege ImpressoesCozinha (R58) com Guard A e Guard B", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARD_A_MARKER);
    expect(EFFECT_SRC).toContain(GUARD_B_MARKER);
  });

  it("preserva o try/catch original vazio (sem comentário) do call-site de ImpressoesCozinha", () => {
    expect(GUARD_A_MARKER).toContain("} catch {}");
  });

  it("preserva o segundo argumento lojaAtual na chamada de escutarImpressoesCozinha", () => {
    expect(GUARD_A_MARKER).toContain("escutarImpressoesCozinha((dados) => {");
    expect(GUARD_A_MARKER).toContain("}, lojaAtual));");
  });

  it("preserva as guardas anteriores de Impressoras (R57), SetoresCozinha (R56), FiscalTemplateRegras (R55), FiscalTemplates (R54), LojaFiscalRegras (R53), FiscalRegraVersoes (R52), FiscalRegras (R51) e Acessos/Produtos/Usuários/Pedidos (R21/R23)", () => {
    for (const marker of REQUIRED_MARKERS) {
      expect(EFFECT_SRC).toContain(marker);
    }
  });
});

// ────────────────────────────────────────────────────────────
// PARTE 2 — escutarImpressoesCozinha real (src/lib/supabase.js), com o
// client @supabase/supabase-js mockado.
// ────────────────────────────────────────────────────────────

const mock = vi.hoisted(() => ({ channel: null, removeChannel: null, from: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
    channel: (...args) => mock.channel(...args),
    removeChannel: (...args) => mock.removeChannel(...args),
    rpc: () => Promise.resolve({ data: null, error: null }),
    from: (...args) => mock.from(...args),
  }),
}));

const { escutarImpressoesCozinha } = await import("../src/lib/supabase.js");

function createChannelMock() {
  const canal = {
    _subscribeCb: null,
    _reloadHandlers: [],
    on(_evento, _filtro, handler) {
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

// Controla o retorno de supabase.from('tab_impressoes_cozinha').select('*')
// .order('criado_em', ...).limit(limite)[.eq('loja_id', ...)] — caminho
// único de fetchImpressoesCozinha(lojaId). `.eq` é opcional (só chamado
// quando lojaId != null ou status informado): a promessa final já
// resolve o resultado e também expõe `.eq()` retornando a si mesma,
// cobrindo todos os caminhos.
function mockFrom(result) {
  const settle = () => (result instanceof Promise ? result : Promise.resolve(result));
  function makeFinal() {
    const p = settle();
    p.eq = () => p;
    return p;
  }
  mock.from = vi.fn(() => ({
    select: () => ({
      order: () => ({
        limit: () => makeFinal(),
      }),
    }),
  }));
}

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mockFrom({ data: [], error: null });
});

// R58-T1/T7 — Call-site real: mount normal registra uma assinatura.
describe("R58-T1/T7 — call-site real; mount normal registra uma assinatura", () => {
  it("escutarImpressoesCozinha é chamado exatamente uma vez ao montar", async () => {
    const impressoesCozinha = makeSpy();
    const effectFn = buildEffect({ escutarImpressoesCozinha: impressoesCozinha.spy });
    montar(effectFn);
    await flush();
    expect(impressoesCozinha.spy).toHaveBeenCalledTimes(1);
  });
});

// R58-T8 — Status SUBSCRIBED dispara reload e entrega dados.
describe("R58-T8 — status SUBSCRIBED dispara reload e entrega dados", () => {
  it("usando o escutarImpressoesCozinha real, SUBSCRIBED dispara fetchImpressoesCozinha e entrega os dados mapeados", async () => {
    mockFrom({ data: [{ id: 1, loja_id: 5, pedido_id: "9", setor_nome: "Cozinha", status: "pendente" }], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarImpressoesCozinha(onMudanca, 5);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0]).toHaveLength(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 1, lojaId: 5, pedidoId: "9", setorNome: "Cozinha", status: "pendente" });
    cleanup();
  });
});

// R58-T9 — Evento postgres_changes dispara reload.
describe("R58-T9 — evento postgres_changes dispara reload", () => {
  it("disparar um handler registrado via .on('postgres_changes', ...) aciona novo reload", async () => {
    mockFrom({ data: [{ id: 2, loja_id: 6, pedido_id: "10", setor_nome: "Bar", status: "impresso" }], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarImpressoesCozinha(onMudanca, 6);
    const canal = mock.channel.mock.results[0].value;
    expect(canal._reloadHandlers.length).toBeGreaterThanOrEqual(1);

    canal._reloadHandlers[0]();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 2, lojaId: 6, setorNome: "Bar" });
    cleanup();
  });
});

// R58-T10 — Lista vazia É ENTREGUE normalmente (sem descarte interno,
// mesmo padrão de escutarImpressoras/R57).
describe("R58-T10 — lista vazia É entregue normalmente (sem descarte interno, mesmo padrão do R57)", () => {
  it("fetchImpressoesCozinha resolvendo array vazio: reload chama onMudanca([])", async () => {
    mockFrom({ data: [], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarImpressoesCozinha(onMudanca, null);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0]).toEqual([]);
    cleanup();
  });
});

// R58-T11 — Unmount antes do bootstrap concluir não registra canal.
describe("R58-T11 — unmount antes do bootstrap concluir não registra canal", () => {
  it("escutarImpressoesCozinha nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const impressoesCozinha = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarImpressoesCozinha: impressoesCozinha.spy, fetchProdutos: () => deferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(impressoesCozinha.spy).not.toHaveBeenCalled();
  });
});

// R58-T12 — Callback de reload resolvido após unmount não chama setImpressoesCozinha.
describe("R58-T12 — reload em voo (SUBSCRIBED) resolvido após cleanup não entrega estado", () => {
  it("usando o escutarImpressoesCozinha real com fetch deferido: cleanup ANTES da resolução bloqueia a entrega via Guard B do bootstrap", async () => {
    const deferred = createDeferred();
    const settle = () => deferred.promise;
    mock.from = vi.fn(() => ({
      select: () => ({
        order: () => ({
          limit: () => ({ then: (res, rej) => settle().then(res, rej) }),
        }),
      }),
    }));
    const setImpressoesCozinhaRef = vi.fn();
    const effectFn = buildEffect({ escutarImpressoesCozinha, setImpressoesCozinha: setImpressoesCozinhaRef });

    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (fora do escopo
    // deste teste) para isolar apenas a entrega via Realtime.
    setImpressoesCozinhaRef.mockClear();

    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED"); // dispara reload(), que fica pendente em `deferred`
    await flush(5);

    desmontar(); // acessosCancelado = true ANTES do reload resolver

    deferred.resolve({ data: [{ id: 3, loja_id: 7, pedido_id: "11", setor_nome: "Nova", status: "pendente" }], error: null });
    await flush();

    expect(setImpressoesCozinhaRef).not.toHaveBeenCalled();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R58-T13 — Cleanup chama unsubscribe registrado.
describe("R58-T13 — unmount após inscrição chama unsubscribe", () => {
  it("o unsubscribe retornado por escutarImpressoesCozinha é chamado exatamente uma vez no cleanup", async () => {
    const impressoesCozinha = makeSpy();
    const effectFn = buildEffect({ escutarImpressoesCozinha: impressoesCozinha.spy });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(impressoesCozinha.unsub).toHaveBeenCalledTimes(1);
  });
});

// R58-T14 — Remount permite nova assinatura válida.
describe("R58-T14 — remount rápido não permite entrega da instância antiga", () => {
  it("a montagem antiga nunca registra (cleanup antes do bootstrap concluir); a nova registra e recebe normalmente", async () => {
    const impressoesCozinha1 = makeSpy();
    const deferred = createDeferred();
    let effectFn = buildEffect({ escutarImpressoesCozinha: impressoesCozinha1.spy, fetchProdutos: () => deferred.promise });
    montar(effectFn);
    await flush(5);
    desmontar();

    const impressoesCozinha2 = makeCapturingSpy();
    const setImpressoesCozinhaRef2 = vi.fn();
    effectFn = buildEffect({ escutarImpressoesCozinha: impressoesCozinha2.spy, setImpressoesCozinha: setImpressoesCozinhaRef2 });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(impressoesCozinha1.spy).not.toHaveBeenCalled();
    expect(impressoesCozinha2.spy).toHaveBeenCalledTimes(1);
    impressoesCozinha2.getCallback()(["fila-nova"]);
    expect(setImpressoesCozinhaRef2).toHaveBeenCalledWith(["fila-nova"]);
  });
});

// R58-T15 — Callback de mount anterior não altera mount posterior.
describe("R58-T15 — callback capturado de uma montagem antiga não altera o estado de uma montagem posterior", () => {
  it("invocar o callback antigo após um remount não chama o setter do remount", async () => {
    const impressoesCozinha1 = makeCapturingSpy();
    const setImpressoesCozinhaRef1 = vi.fn();
    let effectFn = buildEffect({ escutarImpressoesCozinha: impressoesCozinha1.spy, setImpressoesCozinha: setImpressoesCozinhaRef1 });
    montar(effectFn);
    await flush();
    setImpressoesCozinhaRef1.mockClear();
    desmontar();

    const impressoesCozinha2 = makeCapturingSpy();
    const setImpressoesCozinhaRef2 = vi.fn();
    effectFn = buildEffect({ escutarImpressoesCozinha: impressoesCozinha2.spy, setImpressoesCozinha: setImpressoesCozinhaRef2 });
    montar(effectFn);
    await flush();
    setImpressoesCozinhaRef2.mockClear();

    // Callback capturado da MONTAGEM ANTIGA (closure com acessosCancelado=true
    // daquela instância) é invocado tardiamente — não deve afetar o setter
    // da montagem nova nem o antigo (Guard B fechou sobre o acessosCancelado
    // da própria instância).
    impressoesCozinha1.getCallback()(["tardio-da-antiga"]);
    expect(setImpressoesCozinhaRef1).not.toHaveBeenCalled();
    expect(setImpressoesCozinhaRef2).not.toHaveBeenCalled();
  });
});

// R58-T16 — Falha no fetch (reload via SUBSCRIBED) é absorvida
// silenciosamente pelo try/catch de reload(); onMudanca nunca chamado.
describe("R58-T16 — falha no fetch durante reload inicial (SUBSCRIBED) não entrega dados inválidos", () => {
  it("from() lançando/rejeitando: reload absorve via catch silencioso, onMudanca nunca chamado", async () => {
    mockFrom(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarImpressoesCozinha(onMudanca, null);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._subscribeCb("SUBSCRIBED")).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R58-T17 — Mesma falha, mas disparada pelo evento postgres_changes.
describe("R58-T17 — falha no fetch no reload disparado por evento não entrega dados inválidos", () => {
  it("from() rejeitando no reload disparado por postgres_changes: onMudanca nunca chamado", async () => {
    mockFrom(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarImpressoesCozinha(onMudanca, null);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._reloadHandlers[0]()).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R58-T18 — Ordem relativa das chamadas preservada (... → Impressoras → ImpressoesCozinha → Caixas).
describe("R58-T18 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("Impressoras, ImpressoesCozinha e Caixas nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarImpressoras: () => { order.push("impressoras"); return () => {}; },
      escutarImpressoesCozinha: () => { order.push("impressoesCozinha"); return () => {}; },
      escutarCaixas: () => { order.push("caixas"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual(["impressoras", "impressoesCozinha", "caixas"]);
  });
});

// R58-T19 — Guardas anteriores (R21/.../R57) continuam presentes e funcionais.
describe("R58-T19 — guardas anteriores continuam presentes e funcionais", () => {
  it("nenhuma das guardas anteriores (Acessos, Produtos/Usuários/Pedidos, FiscalRegras, SetoresCozinha, Impressoras) é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const acessosSpy = vi.fn(() => () => {});
    const produtos = makeSpy();
    const usuarios = makeSpy();
    const pedidos = makeSpy();
    const fiscalRegras = makeSpy();
    const setoresCozinha = makeSpy();
    const impressoras = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarAcessos: acessosSpy,
      escutarProdutos: produtos.spy,
      escutarUsuarios: usuarios.spy,
      escutarPedidos: pedidos.spy,
      escutarFiscalRegras: fiscalRegras.spy,
      escutarSetoresCozinha: setoresCozinha.spy,
      escutarImpressoras: impressoras.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(acessosSpy).not.toHaveBeenCalled();
    expect(produtos.spy).not.toHaveBeenCalled();
    expect(usuarios.spy).not.toHaveBeenCalled();
    expect(pedidos.spy).not.toHaveBeenCalled();
    expect(fiscalRegras.spy).not.toHaveBeenCalled();
    expect(setoresCozinha.spy).not.toHaveBeenCalled();
    expect(impressoras.spy).not.toHaveBeenCalled();
  });
});

// R58-T20 — Cargos e Clientes continuam fora do escopo de R58 (sem
// guarda), e as demais chamadas escutar* não são modificadas: contagem
// total de call-sites permanece 44.
describe("R58-T20 — Cargos (Guard A+B desde R59) e Clientes continuam fora do escopo de R58; demais chamadas intactas", () => {
  it("escutarCargos e escutarClientes (ambos protegidos por Guard A+B desde R59/R60) são chamados normalmente no mount", async () => {
    expect(EFFECT_SRC).toContain(GUARDED_CARGOS_MARKER);
    expect(EFFECT_SRC).toContain(GUARDED_CLIENTES_MARKER);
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

  it("o useEffect contém exatamente uma ocorrência de escutarImpressoesCozinha( e o total de 44 call-sites escutar* é preservado", () => {
    const occurrences = EFFECT_SRC.split("escutarImpressoesCozinha(").length - 1;
    expect(occurrences).toBe(1);
    expect(TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS).toBe(44);
  });
});

// R58-T21 — Extração AST não confunde VersoesAdmin com o bootstrap principal.
describe("R58-T21 — extração AST não confunde outro componente/useEffect com o bootstrap principal", () => {
  it("nenhum outro useEffect do arquivo (ex.: de VersoesAdmin ou qualquer outro componente) é confundido com o bootstrap — exatamente 1 match, contendo iniciar() e setDbReady", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain("iniciar()");
    expect(EFFECT_SRC).toContain("setDbReady(true)");
  });
});

// R58-T22 — Teste de mutação: falha se Guard A for removida.
describe("R58-T22 — sentinela de mutação: falha caso a Guard A (registro) seja removida do call-site", () => {
  it("o marcador literal da Guard A precisa estar presente; sem ele, este teste reprova de propósito", () => {
    const guardAPresente = EFFECT_SRC.includes(
      "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarImpressoesCozinha("
    );
    expect(guardAPresente).toBe(true);
  });
});

// R58-T23 — Teste de mutação: falha se Guard B for removida.
describe("R58-T23 — sentinela de mutação: falha caso a Guard B (entrega) seja removida do callback", () => {
  it("o marcador literal da Guard B (if (!acessosCancelado) setImpressoesCozinha(dados);) precisa estar presente dentro do callback de escutarImpressoesCozinha", () => {
    const inicioChamada = EFFECT_SRC.indexOf("unsubs.push(escutarImpressoesCozinha(");
    expect(inicioChamada).toBeGreaterThan(-1);
    const trechoChamada = EFFECT_SRC.slice(inicioChamada, inicioChamada + 180);
    expect(trechoChamada).toContain("if (!acessosCancelado) setImpressoesCozinha(dados);");
  });
});

// R58-T24 — Nenhuma alteração necessária em supabase.js: a implementação
// real de escutarImpressoesCozinha usada nos testes acima (T8/T9/T10/
// T16/T17) é importada sem nenhum mock de módulo local — apenas o
// client @supabase/supabase-js é mockado (mesmo padrão de R36/.../R57).
describe("R58-T24 — nenhuma alteração necessária em supabase.js", () => {
  it("escutarImpressoesCozinha real (importado sem mocks locais) está disponível e é uma função", () => {
    expect(typeof escutarImpressoesCozinha).toBe("function");
  });
});

// R58-T25 — Nenhum cenário marcado como skip/todo.
describe("R58-T25 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});
