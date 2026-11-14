// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R36 — Teste permanente do lifecycle Realtime de
// Fiscal ICMS (bootstrap em src/App.jsx:912 + escutarFiscalIcms real
// em src/lib/supabase.js:669).
//
// Escopo estrito: a assinatura `escutarFiscalIcms` dentro do
// useEffect de bootstrap principal (GUARD A: registro tardio;
// GUARD B: entrega tardia via callback), e a preservação das
// guardas/ordem já existentes de Acessos (R21), Produtos/Usuários/
// Pedidos (R23), Formas de Pagamento/Caixa (R24), Categorias/Lojas
// (R25), Promoções/Grupos de Opções/Opções (R27), Dispositivos
// (R29), Comandas (R31) e Assinaturas (R32). As demais chamadas
// (Clientes) permanecem fora de escopo e sem guarda. escutarCargos ganhou Guard A+B no MICROGATE 10D-R59 (ver
// tests/realtime-cargos-lifecycle.test.js) e não faz mais parte deste
// controle.
//
// Particularidade do R36: assim como Comandas (R31) e Assinaturas
// (R32), escutarFiscalIcms usa um canal Realtime real
// (`supabase.channel(...).on('postgres_changes', ...).subscribe(...)`)
// com `reload()` assíncrono via `fetchFiscalIcms()` — sem guard
// interno de cancelamento (ver cabeçalho da autorização, seção 3).
// Igual a escutarAssinaturas, o reload de Fiscal ICMS NÃO descarta
// lista vazia — `onMudanca(await fetchFiscalIcms())` é chamado
// incondicionalmente dentro do try/catch, mesmo com array vazio
// (ver T9). Por isso, para os cenários que dependem da semântica
// real de reload, os testes importam o `escutarFiscalIcms` REAL de
// src/lib/supabase.js com o client @supabase/supabase-js mockado
// (mesmo padrão de tests/realtime-assinaturas-lifecycle.test.js,
// PARTE 2) — nenhuma reimplementação do algoritmo real. Os demais
// cenários (guarda de registro/ordem/preservação de gates
// anteriores) usam spies simples, mesmo padrão do
// R21/R23/R24/R25/R27/R29/R31/R32, via extração AST literal do
// useEffect de bootstrap.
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
        // R36-T21: exige a presença do helper real de bootstrap
        // (`iniciar()` + `acessosCancelado`) para não confundir este
        // useEffect com o de VersoesAdmin ou qualquer outro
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

// R36 — Guard A (registro) + Guard B (entrega) sobre escutarFiscalIcms.
// Extraído literalmente do bloco real (evita hardcode de EOL: o arquivo
// fonte usa CRLF).
const CALL_START = SOURCE.indexOf("if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalIcms(");
if (CALL_START === -1) {
  throw new Error("Extração literal falhou: bloco Guard A de escutarFiscalIcms não encontrado em src/App.jsx (R36).");
}
const CALL_END = SOURCE.indexOf("\r\n        }", CALL_START) + "\r\n        }".length;
const GUARD_A_MARKER = SOURCE.slice(CALL_START, CALL_END);
const GUARD_B_MARKER = "if (!acessosCancelado) setFiscalIcms(dados);";

const REQUIRED_MARKERS = [
  // R36 — nova guarda (Fiscal ICMS), registro E entrega tardia
  GUARD_A_MARKER,
  // R32 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) { try { unsubs.push(escutarAssinaturas((dados) => { if (!acessosCancelado) setAssinaturas(dados); })); } catch {} }",
  // R31 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) { try { unsubs.push(escutarComandas((dados) => { if (!acessosCancelado) setComandas(dados); })); } catch {} }",
  // R29 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) { try { unsubs.push(escutarDispositivos(setDispositivos)); } catch {} }",
  // R27 — guardas anteriores que devem permanecer intactas
  "if (!acessosCancelado) { try { unsubs.push(escutarPromocoes((dados) => { if (!acessosCancelado) setPromocoes(dados); })); } catch {} }",
  "if (!acessosCancelado) { try { unsubs.push(escutarGruposOpcoes((dados) => { if (!acessosCancelado) setGruposOpcoes(dados); })); } catch {} }",
  "if (!acessosCancelado) { try { unsubs.push(escutarOpcoes((dados) => { if (!acessosCancelado) setOpcoes(dados); })); } catch {",
  // R25 — guardas anteriores que devem permanecer intactas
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
    `Extração literal falhou: marcador esperado do R36 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Fiscal ICMS/Assinaturas/Comandas/` +
    "Dispositivos/Promoções/GruposOpcoes/Opções/Categorias/Lojas/Caixa/FormasPagamento/Acessos/" +
    "Produtos/Usuários/Pedidos pode ter sido removida ou alterada incompativelmente."
  );
}

// R36-T4/T18: preservação do try/catch original e do comentário
// "migration 081 pendente" exatamente como no call-site anterior a R36.
if (!EFFECT_SRC.includes("} catch { /* migration 081 pendente */ }")) {
  throw new Error(
    'Extração literal falhou: comentário "/* migration 081 pendente */" não encontrado junto ao catch de Fiscal ICMS.'
  );
}

// GUARDED_CARGOS_MARKER: escutarCargos ganhou Guard A+B no MICROGATE
// 10D-R59 (ver tests/realtime-cargos-lifecycle.test.js); mantido aqui
// apenas como regressão de que o call-site protegido permanece intacto
// e não foi alterado por R36.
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
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R36) ausente: "${marker}".`);
  }
}

// R36-T20: as outras 29 chamadas `escutar*` do bootstrap (fora de Fiscal
// ICMS) continuam exatamente como antes do R36 — verificado via contagem
// total de call-sites `unsubs.push(escutar` + os 4 iniciais em array.
const TOTAL_ARRAY_CALLS = 4; // escutarProdutos/Usuarios/Acessos/Pedidos (array `unsubs = [...]`)
const TOTAL_PUSH_CALLS = (EFFECT_SRC.match(/unsubs\.push\(escutar/g) || []).length;
if (TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS !== 44) {
  throw new Error(
    `Extração literal falhou: esperado 44 chamadas escutar* no total (4 no array + ${TOTAL_PUSH_CALLS} via unsubs.push), ` +
    `encontrado ${TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS}. O R36 não deve alterar a contagem total de call-sites.`
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25/R27/R29/R31/R32).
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

// Spy que captura o callback real recebido por escutarFiscalIcms
// (necessário para simular entrega tardia do canal diretamente no
// nível do bootstrap, sem depender do client Supabase mockado).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Fiscal ICMS (R36) com Guard A e Guard B", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARD_A_MARKER);
    expect(EFFECT_SRC).toContain(GUARD_B_MARKER);
  });

  it("preserva o try/catch original e o comentário 'migration 081 pendente'", () => {
    expect(EFFECT_SRC).toContain("} catch { /* migration 081 pendente */ }");
  });

  it("preserva as guardas anteriores de Assinaturas (R32), Comandas (R31), Dispositivos (R29), Promoções/Grupos de Opções/Opções (R27), Categorias/Lojas (R25), Formas de Pagamento/Caixa (R24) e Produtos/Usuários/Acessos/Pedidos (R21/R23)", () => {
    for (const marker of REQUIRED_MARKERS) {
      expect(EFFECT_SRC).toContain(marker);
    }
  });
});

// ────────────────────────────────────────────────────────────
// PARTE 2 — escutarFiscalIcms real (src/lib/supabase.js), com o
// client @supabase/supabase-js mockado. Usado pelos cenários que
// dependem da semântica real de reload (T7, T8, T9, T15, T16).
// ────────────────────────────────────────────────────────────

const mock = vi.hoisted(() => ({ channel: null, removeChannel: null, rpc: null, from: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
    channel: (...args) => mock.channel(...args),
    removeChannel: (...args) => mock.removeChannel(...args),
    rpc: (...args) => mock.rpc(...args),
    from: (...args) => mock.from(...args),
  }),
}));

const { escutarFiscalIcms } = await import("../src/lib/supabase.js");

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

// Controla o retorno de fetchFiscalIcms() (supabase.from('tab_fiscal_icms')
// .select('*').order('nome', ...)).
function mockSelect(result) {
  mock.from = vi.fn(() => ({ select: () => ({ order: () => result }) }));
}

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mockSelect({ data: [], error: null });
});

// R36-T6 — Mount normal registra uma assinatura.
describe("R36-T6 — mount normal registra uma assinatura", () => {
  it("escutarFiscalIcms é chamado exatamente uma vez ao montar", async () => {
    const fiscalIcms = makeSpy();
    const effectFn = buildEffect({ escutarFiscalIcms: fiscalIcms.spy });
    montar(effectFn);
    await flush();
    expect(fiscalIcms.spy).toHaveBeenCalledTimes(1);
  });
});

// R36-T7 — Status SUBSCRIBED dispara reload e entrega dados.
describe("R36-T7 — status SUBSCRIBED dispara reload e entrega dados", () => {
  it("usando o escutarFiscalIcms real, SUBSCRIBED dispara fetchFiscalIcms e entrega os dados mapeados", async () => {
    mockSelect({
      data: [{ id: 1, loja_id: 7, nome: "ICMS Padrão", origem: "0", cst: "00", csosn: "", aliquota: 18, reducao_base: 0, icms_st: false, mva: 0, fcp: 0, uf_origem: "SP", uf_destino: "SP", ativo: true }],
      error: null,
    });
    const onMudanca = vi.fn();

    const cleanup = escutarFiscalIcms(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca).toHaveBeenCalledWith([
      {
        id: 1, lojaId: 7, nome: "ICMS Padrão", origem: "0", cst: "00", csosn: "",
        aliquota: 18, reducaoBase: 0, icmsSt: false, mva: 0, fcp: 0,
        ufOrigem: "SP", ufDestino: "SP", ativo: true,
      },
    ]);
    cleanup();
  });
});

// R36-T8 — Evento postgres_changes dispara reload.
describe("R36-T8 — evento postgres_changes dispara reload", () => {
  it("disparar um handler registrado via .on('postgres_changes', ...) aciona novo reload", async () => {
    mockSelect({
      data: [{ id: 2, loja_id: 3, nome: "ICMS ST", origem: "1", cst: "10", csosn: "", aliquota: 12, reducao_base: 0, icms_st: true, mva: 40, fcp: 0, uf_origem: "RJ", uf_destino: "RJ", ativo: true }],
      error: null,
    });
    const onMudanca = vi.fn();

    const cleanup = escutarFiscalIcms(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(canal._reloadHandlers.length).toBeGreaterThanOrEqual(1);

    canal._reloadHandlers[0]();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 2, lojaId: 3, nome: "ICMS ST", cst: "10" });
    cleanup();
  });
});

// R36-T9 — Lista vazia é entregue normalmente enquanto montado (sem
// descarte interno, mesma regra de escutarAssinaturas real).
describe("R36-T9 — lista vazia é entregue normalmente (regra interna de escutarFiscalIcms real)", () => {
  it("select resolvendo array vazio: reload chama onMudanca com array vazio (sem descarte interno)", async () => {
    mockSelect({ data: [], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarFiscalIcms(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca).toHaveBeenCalledWith([]);
    cleanup();
  });
});

// R36-T10 — Unmount antes do bootstrap concluir não registra canal.
describe("R36-T10 — unmount antes do bootstrap concluir não registra canal", () => {
  it("escutarFiscalIcms nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const fiscalIcms = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarFiscalIcms: fiscalIcms.spy, fetchProdutos: () => deferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(fiscalIcms.spy).not.toHaveBeenCalled();
  });
});

// R36-T11 — Callback de reload resolvido após unmount não chama setFiscalIcms.
describe("R36-T11 — reload em voo (SUBSCRIBED) resolvido após cleanup não entrega estado", () => {
  it("usando o escutarFiscalIcms real com select deferido: cleanup ANTES da resolução bloqueia a entrega via Guard B do bootstrap", async () => {
    const deferred = createDeferred();
    mockSelect(deferred.promise);
    const setFiscalIcmsRef = vi.fn();
    const effectFn = buildEffect({ escutarFiscalIcms, setFiscalIcms: setFiscalIcmsRef });

    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (App.jsx:859:
    // `setFiscalIcms(await fetchFiscalIcms())`, fora do escopo deste
    // teste) para isolar apenas a entrega via Realtime.
    setFiscalIcmsRef.mockClear();

    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED"); // dispara reload(), que fica pendente em `deferred`
    await flush(5);

    desmontar(); // acessosCancelado = true ANTES do reload resolver

    deferred.resolve({ data: [{ id: 3, loja_id: 1, nome: "ICMS X" }], error: null });
    await flush();

    expect(setFiscalIcmsRef).not.toHaveBeenCalled();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R36-T12 — Cleanup chama unsubscribe registrado.
describe("R36-T12 — unmount após inscrição chama unsubscribe", () => {
  it("o unsubscribe retornado por escutarFiscalIcms é chamado exatamente uma vez no cleanup", async () => {
    const fiscalIcms = makeSpy();
    const effectFn = buildEffect({ escutarFiscalIcms: fiscalIcms.spy });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(fiscalIcms.unsub).toHaveBeenCalledTimes(1);
  });
});

// R36-T13 — Remount permite nova assinatura válida.
describe("R36-T13 — remount rápido não permite entrega da instância antiga", () => {
  it("a montagem antiga nunca registra (cleanup antes do bootstrap concluir); a nova registra e recebe normalmente", async () => {
    const fiscalIcms1 = makeSpy();
    const deferred = createDeferred();
    let effectFn = buildEffect({ escutarFiscalIcms: fiscalIcms1.spy, fetchProdutos: () => deferred.promise });
    montar(effectFn);
    await flush(5);
    desmontar();

    const fiscalIcms2 = makeCapturingSpy();
    const setFiscalIcmsRef2 = vi.fn();
    effectFn = buildEffect({ escutarFiscalIcms: fiscalIcms2.spy, setFiscalIcms: setFiscalIcmsRef2 });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(fiscalIcms1.spy).not.toHaveBeenCalled();
    expect(fiscalIcms2.spy).toHaveBeenCalledTimes(1);
    fiscalIcms2.getCallback()(["icms-novo"]);
    expect(setFiscalIcmsRef2).toHaveBeenCalledWith(["icms-novo"]);
  });
});

// R36-T14 — Callback de mount anterior não altera mount posterior.
describe("R36-T14 — callback capturado de uma montagem antiga não altera o estado de uma montagem posterior", () => {
  it("invocar o callback antigo após um remount não chama o setter do remount", async () => {
    const fiscalIcms1 = makeCapturingSpy();
    const setFiscalIcmsRef1 = vi.fn();
    let effectFn = buildEffect({ escutarFiscalIcms: fiscalIcms1.spy, setFiscalIcms: setFiscalIcmsRef1 });
    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (App.jsx:859:
    // `setFiscalIcms(await fetchFiscalIcms())`, fora do escopo deste
    // teste) para isolar apenas a entrega via Realtime.
    setFiscalIcmsRef1.mockClear();
    desmontar();

    const fiscalIcms2 = makeCapturingSpy();
    const setFiscalIcmsRef2 = vi.fn();
    effectFn = buildEffect({ escutarFiscalIcms: fiscalIcms2.spy, setFiscalIcms: setFiscalIcmsRef2 });
    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (App.jsx:859,
    // fora do escopo deste teste) para isolar apenas a entrega via Realtime.
    setFiscalIcmsRef2.mockClear();

    // Callback capturado da MONTAGEM ANTIGA (closure com acessosCancelado=true
    // daquela instância) é invocado tardiamente — não deve afetar o setter
    // da montagem nova nem o antigo (Guard B fechou sobre o acessosCancelado
    // da própria instância).
    fiscalIcms1.getCallback()(["tardio-da-antiga"]);
    expect(setFiscalIcmsRef1).not.toHaveBeenCalled();
    expect(setFiscalIcmsRef2).not.toHaveBeenCalled();
  });
});

// R36-T15 — Falha de fetch não gera atualização indevida (reload via SUBSCRIBED).
describe("R36-T15 — falha no reload inicial (SUBSCRIBED) não entrega dados inválidos", () => {
  it("select falhando: catch silencioso de escutarFiscalIcms real, onMudanca nunca chamado", async () => {
    mockSelect(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarFiscalIcms(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._subscribeCb("SUBSCRIBED")).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R36-T16 — Falha de subscribe (reload via evento postgres_changes) não gera atualização indevida.
describe("R36-T16 — falha no reload disparado por evento não entrega dados inválidos", () => {
  it("select falhando no reload disparado por postgres_changes: catch silencioso, onMudanca nunca chamado", async () => {
    mockSelect(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarFiscalIcms(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._reloadHandlers[0]()).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R36-T17 — Ordem relativa das chamadas preservada (Assinaturas → Promoções →
// Grupos de Opções → Opções → Fiscal ICMS), conforme R27-T16.
describe("R36-T17 — ordem relativa das chamadas do bootstrap preservada (R27-T16)", () => {
  it("Assinaturas, Promoções, Grupos de Opções, Opções e Fiscal ICMS nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarAssinaturas: () => { order.push("assinaturas"); return () => {}; },
      escutarPromocoes: () => { order.push("promocoes"); return () => {}; },
      escutarGruposOpcoes: () => { order.push("gruposOpcoes"); return () => {}; },
      escutarOpcoes: () => { order.push("opcoes"); return () => {}; },
      escutarFiscalIcms: () => { order.push("fiscalIcms"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual(["assinaturas", "promocoes", "gruposOpcoes", "opcoes", "fiscalIcms"]);
  });
});

// R36-T18 — Guardas anteriores (R21/R23/R24/R25/R27/R29/R31/R32) continuam presentes.
describe("R36-T18 — guardas anteriores continuam presentes e funcionais", () => {
  it("nenhuma das guardas anteriores (Acessos, Produtos/Usuários/Pedidos, Formas de Pagamento/Caixa, Categorias/Lojas, Promoções/Grupos de Opções/Opções, Dispositivos, Comandas, Assinaturas) é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const acessosSpy = vi.fn(() => () => {});
    const produtos = makeSpy();
    const usuarios = makeSpy();
    const pedidos = makeSpy();
    const formas = makeSpy();
    const caixas = makeSpy();
    const categorias = makeSpy();
    const lojas = makeSpy();
    const promocoes = makeSpy();
    const grupos = makeSpy();
    const opcoes = makeSpy();
    const dispositivos = makeSpy();
    const comandas = makeSpy();
    const assinaturas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarAcessos: acessosSpy,
      escutarProdutos: produtos.spy,
      escutarUsuarios: usuarios.spy,
      escutarPedidos: pedidos.spy,
      escutarFormasPagamento: formas.spy,
      escutarCaixas: caixas.spy,
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      escutarPromocoes: promocoes.spy,
      escutarGruposOpcoes: grupos.spy,
      escutarOpcoes: opcoes.spy,
      escutarDispositivos: dispositivos.spy,
      escutarComandas: comandas.spy,
      escutarAssinaturas: assinaturas.spy,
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
    expect(formas.spy).not.toHaveBeenCalled();
    expect(caixas.spy).not.toHaveBeenCalled();
    expect(categorias.spy).not.toHaveBeenCalled();
    expect(lojas.spy).not.toHaveBeenCalled();
    expect(promocoes.spy).not.toHaveBeenCalled();
    expect(grupos.spy).not.toHaveBeenCalled();
    expect(opcoes.spy).not.toHaveBeenCalled();
    expect(dispositivos.spy).not.toHaveBeenCalled();
    expect(comandas.spy).not.toHaveBeenCalled();
    expect(assinaturas.spy).not.toHaveBeenCalled();
  });
});

// R36-T19 — Cargos (Guard A+B desde R59) e Clientes continuam fora do escopo de R36 (Clientes sem guarda).
describe("R36-T19 — Cargos (Guard A+B desde R59) e Clientes continuam fora do escopo de R36", () => {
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
});

// R36-T20 — As demais 29 chamadas escutar* (fora de Fiscal ICMS) não são
// modificadas: contagem total de call-sites permanece 44 (verificado acima,
// fora de describe/it, na extração AST) e nenhuma outra ocorrência de
// escutarFiscalIcms aparece no useEffect.
describe("R36-T20 — demais chamadas Realtime fora do escopo R36 permanecem intactas", () => {
  it("o useEffect contém exatamente uma ocorrência de escutarFiscalIcms e o total de 44 call-sites escutar* é preservado", () => {
    const occurrences = EFFECT_SRC.split("escutarFiscalIcms").length - 1;
    expect(occurrences).toBe(1);
    expect(TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS).toBe(44);
  });
});

// R36-T21 — Extração AST não confunde VersoesAdmin com o bootstrap principal.
describe("R36-T21 — extração AST não confunde outro componente/useEffect com o bootstrap principal", () => {
  it("nenhum outro useEffect do arquivo (ex.: de VersoesAdmin ou qualquer outro componente) é confundido com o bootstrap — exatamente 1 match, contendo iniciar() e setDbReady", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain("iniciar()");
    expect(EFFECT_SRC).toContain("setDbReady(true)");
  });
});

// R36-T22 — Teste falha se Guard A for removida.
describe("R36-T22 — sentinela: falha caso a Guard A (registro) seja removida do call-site", () => {
  it("o marcador literal da Guard A precisa estar presente; sem ele, este teste reprova de propósito", () => {
    const guardAPresente = EFFECT_SRC.includes(
      "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalIcms("
    );
    expect(guardAPresente).toBe(true);
  });
});

// R36-T23 — Teste falha se Guard B for removida.
describe("R36-T23 — sentinela: falha caso a Guard B (entrega) seja removida do callback", () => {
  it("o marcador literal da Guard B (if (!acessosCancelado) setFiscalIcms(dados);) precisa estar presente dentro do callback de escutarFiscalIcms", () => {
    const inicioChamada = EFFECT_SRC.indexOf("unsubs.push(escutarFiscalIcms(");
    expect(inicioChamada).toBeGreaterThan(-1);
    const trechoChamada = EFFECT_SRC.slice(inicioChamada, inicioChamada + 220);
    expect(trechoChamada).toContain("if (!acessosCancelado) setFiscalIcms(dados);");
  });
});

// R36-T24 — Nenhuma alteração necessária em supabase.js: a implementação
// real de escutarFiscalIcms usada nos testes acima (T7/T8/T9/T11/T15/T16)
// é importada sem nenhum mock de módulo local — apenas o client
// @supabase/supabase-js é mockado (mesmo padrão de R31/R32).
describe("R36-T24 — nenhuma alteração necessária em supabase.js", () => {
  it("escutarFiscalIcms real (importado sem mocks locais) está disponível e é uma função", () => {
    expect(typeof escutarFiscalIcms).toBe("function");
  });
});

// R36-T25 — Nenhum cenário marcado como skip/todo.
describe("R36-T25 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});
