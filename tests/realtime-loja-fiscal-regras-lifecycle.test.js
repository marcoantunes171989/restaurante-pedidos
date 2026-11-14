// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R53 — Teste permanente do lifecycle Realtime de
// Loja Fiscal Regras (bootstrap em src/App.jsx + escutarLojaFiscalRegras
// real em src/lib/supabase.js, função standalone).
//
// Escopo estrito: a assinatura `escutarLojaFiscalRegras` dentro do
// useEffect de bootstrap principal (GUARD A: registro tardio;
// GUARD B: entrega tardia via callback), e a preservação das
// guardas/ordem já existentes de Acessos (R21), Produtos/Usuários/
// Pedidos (R23), Formas de Pagamento/Caixa (R24), Categorias/Lojas
// (R25), Promoções/Grupos de Opções/Opções (R27), Dispositivos
// (R29), Comandas (R31), Assinaturas (R32), Fiscal ICMS (R36),
// Fiscal NCM (R37), Fiscal CFOP (R38), Fiscal PIS (R39), Fiscal
// COFINS (R40), Fiscal IPI (R41), Fiscal CEST (R42), Fiscal LoteLog
// (R43), CatNcm (R44), CatCest (R45B), CatCfop (R46B), CatCstIcms
// (R47), CatCsosn (R48), CatCstPis/CatCstCofins (R49/R50),
// FiscalRegras (R51) e FiscalRegraVersoes (R52). As demais chamadas
// (Clientes, FiscalTemplateRegras, ...) permanecem fora de escopo
// e sem guarda. escutarCargos ganhou Guard A+B no MICROGATE 10D-R59 (ver
// tests/realtime-cargos-lifecycle.test.js) e não faz mais parte deste
// controle.
//
// Particularidade do R53: escutarLojaFiscalRegras É uma função
// standalone (NÃO produzida por crudFiscal/crudCatalogoGlobal) — ela
// mesma monta o canal Realtime (`supabase.channel(...).on('postgres_changes',
// ...).subscribe(...)`) e chama `reload()` assíncrono via
// `fetchLojaFiscalRegras(lojaId)` — sem guard interno de cancelamento.
// Diferente dos demais Fiscais/Catálogo já protegidos, escutarLojaFiscalRegras
// aceita um segundo parâmetro opcional `lojaId = null` (filtro por loja);
// o call-site real em App.jsx NÃO passa esse argumento (usa o padrão
// `null`, sem filtro), então a Guard A+B aplicada neste microgate não
// altera essa assinatura nem introduz o filtro — apenas envolve a mesma
// chamada de um argumento (onMudanca) já existente. `fetchLojaFiscalRegras()`
// resolve erros de select internamente (retorna `[]` se `error` vier
// preenchido), mas uma rejeição da própria Promise do client
// (select/order) ainda propaga e é capturada pelo try/catch de `reload()`
// dentro de escutarLojaFiscalRegras — mesmo comportamento de falha
// observado em escutarFiscalRegraVersoes/escutarFiscalRegras/.../
// escutarCatCstCofins reais. Igual aos demais, o reload NÃO descarta
// lista vazia — `onMudanca(await fetchLojaFiscalRegras(lojaId))` é
// chamado incondicionalmente dentro do try/catch, mesmo com array vazio
// (ver T10). Por isso, para os cenários que dependem da semântica real
// de reload, os testes importam o `escutarLojaFiscalRegras` REAL de
// src/lib/supabase.js com o client @supabase/supabase-js mockado (mesmo
// padrão de tests/realtime-fiscal-regra-versoes-lifecycle.test.js) —
// nenhuma reimplementação do algoritmo real. Os demais cenários (guarda
// de registro/ordem/preservação de gates anteriores) usam spies simples,
// mesmo padrão do R21/R23/R24/R25/R27/R29/R31/R32/R36/.../R52, via
// extração AST literal do useEffect de bootstrap.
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
        // R53 (igual R36/.../R52-T21): exige a presença do helper real de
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

// R53 — Guard A (registro) + Guard B (entrega) sobre escutarLojaFiscalRegras.
// Extraído literalmente do bloco real (evita hardcode de EOL: o arquivo
// fonte usa CRLF).
const CALL_START = SOURCE.indexOf("if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarLojaFiscalRegras(");
if (CALL_START === -1) {
  throw new Error("Extração literal falhou: bloco Guard A de escutarLojaFiscalRegras não encontrado em src/App.jsx (R53).");
}
const CALL_END = SOURCE.indexOf("\r\n        }", CALL_START) + "\r\n        }".length;
const GUARD_A_MARKER = SOURCE.slice(CALL_START, CALL_END);
const GUARD_B_MARKER = "if (!acessosCancelado) setLojaFiscalRegras(dados);";

const REQUIRED_MARKERS = [
  // R53 — nova guarda (LojaFiscalRegras), registro E entrega tardia
  GUARD_A_MARKER,
  // R52 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalRegraVersoes(",
  // R51 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalRegras(",
  // R50 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarCatCstCofins(",
  // R49 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarCatCstPis(",
  // R48 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarCatCsosn(",
  // R47 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarCatCstIcms(",
  // R46B — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarCatCfop(",
  // R45B — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarCatCest(",
  // R44 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarCatNcm(",
  // R43 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalLoteLog(",
  // R42 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalCest(",
  // R41 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalIpi(",
  // R40 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalCofins(",
  // R39 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalPis(",
  // R38 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalCfop(",
  // R37 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalNcm(",
  // R36 — guarda anterior que deve permanecer intacta
  "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarFiscalIcms(",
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
    `Extração literal falhou: marcador esperado do R53 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de LojaFiscalRegras/FiscalRegraVersoes/FiscalRegras/` +
    "CatCstCofins/CatCstPis/CatCsosn/CatCstIcms/CatCfop/CatCest/CatNcm/Fiscal LoteLog/Fiscal CEST/Fiscal IPI/" +
    "Fiscal COFINS/Fiscal PIS/Fiscal CFOP/Fiscal NCM/Fiscal ICMS/Assinaturas/Comandas/Dispositivos/Promoções/" +
    "GruposOpcoes/Opções/Categorias/Lojas/Caixa/FormasPagamento/Acessos/Produtos/Usuários/Pedidos pode ter sido " +
    "removida ou alterada incompativelmente."
  );
}

// R53-T5/T6: preservação do try/catch original e do comentário
// "migration 087 pendente" exatamente como no call-site anterior a R53.
if (!EFFECT_SRC.includes("} catch { /* migration 087 pendente */ }")) {
  throw new Error(
    'Extração literal falhou: comentário "/* migration 087 pendente */" não encontrado junto ao catch de LojaFiscalRegras.'
  );
}

// GUARDED_CARGOS_MARKER: escutarCargos ganhou Guard A+B no MICROGATE
// 10D-R59 (ver tests/realtime-cargos-lifecycle.test.js); mantido aqui
// apenas como regressão de que o call-site protegido permanece intacto
// e não foi alterado por R53.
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
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R53) ausente: "${marker}".`);
  }
}

// R53-T20: as outras 19 chamadas `escutar*` do bootstrap (fora de
// LojaFiscalRegras) continuam exatamente como antes do R53 —
// verificado via contagem total de call-sites `unsubs.push(escutar` +
// os 4 iniciais em array.
const TOTAL_ARRAY_CALLS = 4; // escutarProdutos/Usuarios/Acessos/Pedidos (array `unsubs = [...]`)
const TOTAL_PUSH_CALLS = (EFFECT_SRC.match(/unsubs\.push\(escutar/g) || []).length;
if (TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS !== 44) {
  throw new Error(
    `Extração literal falhou: esperado 44 chamadas escutar* no total (4 no array + ${TOTAL_PUSH_CALLS} via unsubs.push), ` +
    `encontrado ${TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS}. O R53 não deve alterar a contagem total de call-sites.`
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/.../R52).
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

// Spy que captura o callback real recebido por escutarLojaFiscalRegras
// (necessário para simular entrega tardia do canal diretamente no
// nível do bootstrap, sem depender do client Supabase mockado).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege LojaFiscalRegras (R53) com Guard A e Guard B", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARD_A_MARKER);
    expect(EFFECT_SRC).toContain(GUARD_B_MARKER);
  });

  it("preserva o try/catch original e o comentário 'migration 087 pendente'", () => {
    expect(EFFECT_SRC).toContain("} catch { /* migration 087 pendente */ }");
  });

  it("preserva as guardas anteriores de FiscalRegraVersoes (R52), FiscalRegras (R51), CatCstCofins/CatCstPis (R49/R50), CatCsosn (R48), CatCstIcms (R47), CatCfop (R46B), CatCest (R45B), CatNcm (R44), Fiscal LoteLog (R43), Fiscal CEST (R42), Fiscal IPI (R41), Fiscal COFINS (R40), Fiscal PIS (R39), Fiscal CFOP (R38), Fiscal NCM (R37), Fiscal ICMS (R36), Assinaturas (R32), Comandas (R31), Dispositivos (R29), Promoções/Grupos de Opções/Opções (R27), Categorias/Lojas (R25), Formas de Pagamento/Caixa (R24) e Produtos/Usuários/Acessos/Pedidos (R21/R23)", () => {
    for (const marker of REQUIRED_MARKERS) {
      expect(EFFECT_SRC).toContain(marker);
    }
  });
});

// ────────────────────────────────────────────────────────────
// PARTE 2 — escutarLojaFiscalRegras real (src/lib/supabase.js), com
// o client @supabase/supabase-js mockado. Usado pelos cenários que
// dependem da semântica real de reload (T8, T9, T10, T16, T17).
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

const { escutarLojaFiscalRegras } = await import("../src/lib/supabase.js");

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

// Controla o retorno de fetchLojaFiscalRegras(lojaId)
// (supabase.from('loja_fiscal_regra').select('*').order('importado_em', ...)).
// O call-site real de App.jsx não passa lojaId (fica null), então a cadeia
// mockada não precisa simular `.eq('loja_id', ...)`.
function mockSelect(result) {
  mock.from = vi.fn(() => ({ select: () => ({ order: () => result }) }));
}

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mockSelect({ data: [], error: null });
});

// R53-T7 — Mount normal registra uma assinatura.
describe("R53-T7 — mount normal registra uma assinatura", () => {
  it("escutarLojaFiscalRegras é chamado exatamente uma vez ao montar", async () => {
    const lojaFiscalRegras = makeSpy();
    const effectFn = buildEffect({ escutarLojaFiscalRegras: lojaFiscalRegras.spy });
    montar(effectFn);
    await flush();
    expect(lojaFiscalRegras.spy).toHaveBeenCalledTimes(1);
  });
});

// R53-T8 — Status SUBSCRIBED dispara reload e entrega dados.
describe("R53-T8 — status SUBSCRIBED dispara reload e entrega dados", () => {
  it("usando o escutarLojaFiscalRegras real, SUBSCRIBED dispara fetchLojaFiscalRegras e entrega os dados mapeados", async () => {
    mockSelect({
      data: [{ id: 1, loja_id: 5, regra_global_id: 10, regra_nome: "ICMS padrão", versao_importada: 1, ativo: true, importado_em: "2026-01-01T00:00:00.000Z" }],
      error: null,
    });
    const onMudanca = vi.fn();

    const cleanup = escutarLojaFiscalRegras(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0]).toHaveLength(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 1, lojaId: 5, regraGlobalId: 10, regraNome: "ICMS padrão" });
    cleanup();
  });
});

// R53-T9 — Evento postgres_changes dispara reload.
describe("R53-T9 — evento postgres_changes dispara reload", () => {
  it("disparar um handler registrado via .on('postgres_changes', ...) aciona novo reload", async () => {
    mockSelect({
      data: [{ id: 2, loja_id: 6, regra_global_id: 20, regra_nome: "PIS padrão", versao_importada: 2, ativo: true, importado_em: "2026-02-01T00:00:00.000Z" }],
      error: null,
    });
    const onMudanca = vi.fn();

    const cleanup = escutarLojaFiscalRegras(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(canal._reloadHandlers.length).toBeGreaterThanOrEqual(1);

    canal._reloadHandlers[0]();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 2, lojaId: 6, regraGlobalId: 20 });
    cleanup();
  });
});

// R53-T10 — Lista vazia é entregue normalmente enquanto montado (sem
// descarte interno, mesma regra de escutarFiscalRegraVersoes/escutarFiscalRegras/
// .../escutarCatCstCofins reais).
describe("R53-T10 — lista vazia é entregue normalmente (regra interna de escutarLojaFiscalRegras real)", () => {
  it("select resolvendo array vazio: reload chama onMudanca com array vazio (sem descarte interno)", async () => {
    mockSelect({ data: [], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarLojaFiscalRegras(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca).toHaveBeenCalledWith([]);
    cleanup();
  });
});

// R53-T11 — Unmount antes do bootstrap concluir não registra canal.
describe("R53-T11 — unmount antes do bootstrap concluir não registra canal", () => {
  it("escutarLojaFiscalRegras nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const lojaFiscalRegras = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarLojaFiscalRegras: lojaFiscalRegras.spy, fetchProdutos: () => deferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(lojaFiscalRegras.spy).not.toHaveBeenCalled();
  });
});

// R53-T12 — Callback de reload resolvido após unmount não chama setLojaFiscalRegras.
describe("R53-T12 — reload em voo (SUBSCRIBED) resolvido após cleanup não entrega estado", () => {
  it("usando o escutarLojaFiscalRegras real com select deferido: cleanup ANTES da resolução bloqueia a entrega via Guard B do bootstrap", async () => {
    const deferred = createDeferred();
    mockSelect(deferred.promise);
    const setLojaFiscalRegrasRef = vi.fn();
    const effectFn = buildEffect({ escutarLojaFiscalRegras, setLojaFiscalRegras: setLojaFiscalRegrasRef });

    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (App.jsx: carga via
    // setLojaFiscalRegras(await fetchLojaFiscalRegras()), fora do escopo
    // deste teste) para isolar apenas a entrega via Realtime.
    setLojaFiscalRegrasRef.mockClear();

    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED"); // dispara reload(), que fica pendente em `deferred`
    await flush(5);

    desmontar(); // acessosCancelado = true ANTES do reload resolver

    deferred.resolve({ data: [{ id: 3, loja_id: 7, regra_global_id: 30, versao_importada: 1 }], error: null });
    await flush();

    expect(setLojaFiscalRegrasRef).not.toHaveBeenCalled();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R53-T13 — Cleanup chama unsubscribe registrado.
describe("R53-T13 — unmount após inscrição chama unsubscribe", () => {
  it("o unsubscribe retornado por escutarLojaFiscalRegras é chamado exatamente uma vez no cleanup", async () => {
    const lojaFiscalRegras = makeSpy();
    const effectFn = buildEffect({ escutarLojaFiscalRegras: lojaFiscalRegras.spy });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(lojaFiscalRegras.unsub).toHaveBeenCalledTimes(1);
  });
});

// R53-T14 — Remount permite nova assinatura válida.
describe("R53-T14 — remount rápido não permite entrega da instância antiga", () => {
  it("a montagem antiga nunca registra (cleanup antes do bootstrap concluir); a nova registra e recebe normalmente", async () => {
    const lojaFiscalRegras1 = makeSpy();
    const deferred = createDeferred();
    let effectFn = buildEffect({ escutarLojaFiscalRegras: lojaFiscalRegras1.spy, fetchProdutos: () => deferred.promise });
    montar(effectFn);
    await flush(5);
    desmontar();

    const lojaFiscalRegras2 = makeCapturingSpy();
    const setLojaFiscalRegrasRef2 = vi.fn();
    effectFn = buildEffect({ escutarLojaFiscalRegras: lojaFiscalRegras2.spy, setLojaFiscalRegras: setLojaFiscalRegrasRef2 });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(lojaFiscalRegras1.spy).not.toHaveBeenCalled();
    expect(lojaFiscalRegras2.spy).toHaveBeenCalledTimes(1);
    lojaFiscalRegras2.getCallback()(["regra-nova"]);
    expect(setLojaFiscalRegrasRef2).toHaveBeenCalledWith(["regra-nova"]);
  });
});

// R53-T15 — Callback de mount anterior não altera mount posterior.
describe("R53-T15 — callback capturado de uma montagem antiga não altera o estado de uma montagem posterior", () => {
  it("invocar o callback antigo após um remount não chama o setter do remount", async () => {
    const lojaFiscalRegras1 = makeCapturingSpy();
    const setLojaFiscalRegrasRef1 = vi.fn();
    let effectFn = buildEffect({ escutarLojaFiscalRegras: lojaFiscalRegras1.spy, setLojaFiscalRegras: setLojaFiscalRegrasRef1 });
    montar(effectFn);
    await flush();
    setLojaFiscalRegrasRef1.mockClear();
    desmontar();

    const lojaFiscalRegras2 = makeCapturingSpy();
    const setLojaFiscalRegrasRef2 = vi.fn();
    effectFn = buildEffect({ escutarLojaFiscalRegras: lojaFiscalRegras2.spy, setLojaFiscalRegras: setLojaFiscalRegrasRef2 });
    montar(effectFn);
    await flush();
    setLojaFiscalRegrasRef2.mockClear();

    // Callback capturado da MONTAGEM ANTIGA (closure com acessosCancelado=true
    // daquela instância) é invocado tardiamente — não deve afetar o setter
    // da montagem nova nem o antigo (Guard B fechou sobre o acessosCancelado
    // da própria instância).
    lojaFiscalRegras1.getCallback()(["tardio-da-antiga"]);
    expect(setLojaFiscalRegrasRef1).not.toHaveBeenCalled();
    expect(setLojaFiscalRegrasRef2).not.toHaveBeenCalled();
  });
});

// R53-T16 — Falha de fetch não gera atualização indevida (reload via SUBSCRIBED).
describe("R53-T16 — falha no reload inicial (SUBSCRIBED) não entrega dados inválidos", () => {
  it("select falhando: catch silencioso de escutarLojaFiscalRegras real, onMudanca nunca chamado", async () => {
    mockSelect(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarLojaFiscalRegras(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._subscribeCb("SUBSCRIBED")).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R53-T17 — Falha de subscribe (reload via evento postgres_changes) não gera atualização indevida.
describe("R53-T17 — falha no reload disparado por evento não entrega dados inválidos", () => {
  it("select falhando no reload disparado por postgres_changes: catch silencioso, onMudanca nunca chamado", async () => {
    mockSelect(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarLojaFiscalRegras(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._reloadHandlers[0]()).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R53-T18 — Ordem relativa das chamadas preservada (Fiscal ICMS → ... →
// FiscalRegras → FiscalRegraVersoes → LojaFiscalRegras), conforme R52-T18.
describe("R53-T18 — ordem relativa das chamadas do bootstrap preservada (R52-T18)", () => {
  it("Assinaturas, Promoções, Grupos de Opções, Opções, Fiscal ICMS, Fiscal NCM, Fiscal CFOP, Fiscal PIS, Fiscal COFINS, Fiscal IPI, Fiscal CEST, Fiscal LoteLog, CatNcm, CatCest, CatCfop, CatCstIcms, CatCsosn, CatCstPis, CatCstCofins, FiscalRegras, FiscalRegraVersoes e LojaFiscalRegras nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarAssinaturas: () => { order.push("assinaturas"); return () => {}; },
      escutarPromocoes: () => { order.push("promocoes"); return () => {}; },
      escutarGruposOpcoes: () => { order.push("gruposOpcoes"); return () => {}; },
      escutarOpcoes: () => { order.push("opcoes"); return () => {}; },
      escutarFiscalIcms: () => { order.push("fiscalIcms"); return () => {}; },
      escutarFiscalNcm: () => { order.push("fiscalNcm"); return () => {}; },
      escutarFiscalCfop: () => { order.push("fiscalCfop"); return () => {}; },
      escutarFiscalPis: () => { order.push("fiscalPis"); return () => {}; },
      escutarFiscalCofins: () => { order.push("fiscalCofins"); return () => {}; },
      escutarFiscalIpi: () => { order.push("fiscalIpi"); return () => {}; },
      escutarFiscalCest: () => { order.push("fiscalCest"); return () => {}; },
      escutarFiscalLoteLog: () => { order.push("fiscalLoteLog"); return () => {}; },
      escutarCatNcm: () => { order.push("catNcm"); return () => {}; },
      escutarCatCest: () => { order.push("catCest"); return () => {}; },
      escutarCatCfop: () => { order.push("catCfop"); return () => {}; },
      escutarCatCstIcms: () => { order.push("catCstIcms"); return () => {}; },
      escutarCatCsosn: () => { order.push("catCsosn"); return () => {}; },
      escutarCatCstPis: () => { order.push("catCstPis"); return () => {}; },
      escutarCatCstCofins: () => { order.push("catCstCofins"); return () => {}; },
      escutarFiscalRegras: () => { order.push("fiscalRegras"); return () => {}; },
      escutarFiscalRegraVersoes: () => { order.push("fiscalRegraVersoes"); return () => {}; },
      escutarLojaFiscalRegras: () => { order.push("lojaFiscalRegras"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual(["assinaturas", "promocoes", "gruposOpcoes", "opcoes", "fiscalIcms", "fiscalNcm", "fiscalCfop", "fiscalPis", "fiscalCofins", "fiscalIpi", "fiscalCest", "fiscalLoteLog", "catNcm", "catCest", "catCfop", "catCstIcms", "catCsosn", "catCstPis", "catCstCofins", "fiscalRegras", "fiscalRegraVersoes", "lojaFiscalRegras"]);
  });
});

// R53-T19 — Guardas anteriores (R21/.../R52) continuam presentes.
describe("R53-T19 — guardas anteriores continuam presentes e funcionais", () => {
  it("nenhuma das guardas anteriores (Acessos, Produtos/Usuários/Pedidos, Formas de Pagamento/Caixa, Categorias/Lojas, Promoções/Grupos de Opções/Opções, Dispositivos, Comandas, Assinaturas, Fiscal ICMS, Fiscal NCM, Fiscal CFOP, Fiscal PIS, Fiscal COFINS, Fiscal IPI, Fiscal CEST, Fiscal LoteLog, CatNcm, CatCest, CatCfop, CatCstIcms, CatCsosn, CatCstPis, CatCstCofins, FiscalRegras, FiscalRegraVersoes) é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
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
    const fiscalIcms = makeSpy();
    const fiscalNcm = makeSpy();
    const fiscalCfop = makeSpy();
    const fiscalPis = makeSpy();
    const fiscalCofins = makeSpy();
    const fiscalIpi = makeSpy();
    const fiscalCest = makeSpy();
    const fiscalLoteLog = makeSpy();
    const catNcm = makeSpy();
    const catCest = makeSpy();
    const catCfop = makeSpy();
    const catCstIcms = makeSpy();
    const catCsosn = makeSpy();
    const catCstPis = makeSpy();
    const catCstCofins = makeSpy();
    const fiscalRegras = makeSpy();
    const fiscalRegraVersoes = makeSpy();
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
      escutarFiscalIcms: fiscalIcms.spy,
      escutarFiscalNcm: fiscalNcm.spy,
      escutarFiscalCfop: fiscalCfop.spy,
      escutarFiscalPis: fiscalPis.spy,
      escutarFiscalCofins: fiscalCofins.spy,
      escutarFiscalIpi: fiscalIpi.spy,
      escutarFiscalCest: fiscalCest.spy,
      escutarFiscalLoteLog: fiscalLoteLog.spy,
      escutarCatNcm: catNcm.spy,
      escutarCatCest: catCest.spy,
      escutarCatCfop: catCfop.spy,
      escutarCatCstIcms: catCstIcms.spy,
      escutarCatCsosn: catCsosn.spy,
      escutarCatCstPis: catCstPis.spy,
      escutarCatCstCofins: catCstCofins.spy,
      escutarFiscalRegras: fiscalRegras.spy,
      escutarFiscalRegraVersoes: fiscalRegraVersoes.spy,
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
    expect(fiscalIcms.spy).not.toHaveBeenCalled();
    expect(fiscalNcm.spy).not.toHaveBeenCalled();
    expect(fiscalCfop.spy).not.toHaveBeenCalled();
    expect(fiscalPis.spy).not.toHaveBeenCalled();
    expect(fiscalCofins.spy).not.toHaveBeenCalled();
    expect(fiscalIpi.spy).not.toHaveBeenCalled();
    expect(fiscalCest.spy).not.toHaveBeenCalled();
    expect(fiscalLoteLog.spy).not.toHaveBeenCalled();
    expect(catNcm.spy).not.toHaveBeenCalled();
    expect(catCest.spy).not.toHaveBeenCalled();
    expect(catCfop.spy).not.toHaveBeenCalled();
    expect(catCstIcms.spy).not.toHaveBeenCalled();
    expect(catCsosn.spy).not.toHaveBeenCalled();
    expect(catCstPis.spy).not.toHaveBeenCalled();
    expect(catCstCofins.spy).not.toHaveBeenCalled();
    expect(fiscalRegras.spy).not.toHaveBeenCalled();
    expect(fiscalRegraVersoes.spy).not.toHaveBeenCalled();
  });
});

// R53-T20 — Cargos, Clientes e SetoresCozinha (próxima fronteira após
// FiscalTemplateRegras, protegida em MICROGATE 10D-R55) continuam fora do escopo de R53 (sem guarda), e as
// demais 21 chamadas escutar* (fora de LojaFiscalRegras) não são
// modificadas: contagem total de call-sites permanece 44.
describe("R53-T20 — Cargos (Guard A+B desde R59), Clientes e SetoresCozinha continuam fora do escopo de R53; demais chamadas intactas", () => {
  it("escutarCargos e escutarClientes (ambos protegidos por Guard A+B desde R59/R60); escutarSetoresCozinha continua sem guarda; todos chamados normalmente no mount", async () => {
    expect(EFFECT_SRC).toContain(GUARDED_CARGOS_MARKER);
    expect(EFFECT_SRC).toContain(GUARDED_CLIENTES_MARKER);
    const cargosSpy = vi.fn(() => () => {});
    const clientesSpy = vi.fn(() => () => {});
    const setoresCozinhaSpy = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarCargos: cargosSpy,
      escutarClientes: clientesSpy,
      escutarSetoresCozinha: setoresCozinhaSpy,
    });
    montar(effectFn);
    await flush();
    expect(cargosSpy).toHaveBeenCalledTimes(1);
    expect(clientesSpy).toHaveBeenCalledTimes(1);
    expect(setoresCozinhaSpy).toHaveBeenCalledTimes(1);
  });

  it("o useEffect contém exatamente uma ocorrência de escutarLojaFiscalRegras e o total de 44 call-sites escutar* é preservado", () => {
    const occurrences = EFFECT_SRC.split("escutarLojaFiscalRegras(").length - 1;
    expect(occurrences).toBe(1);
    expect(TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS).toBe(44);
  });
});

// R53-T21 — Extração AST não confunde VersoesAdmin com o bootstrap principal.
describe("R53-T21 — extração AST não confunde outro componente/useEffect com o bootstrap principal", () => {
  it("nenhum outro useEffect do arquivo (ex.: de VersoesAdmin ou qualquer outro componente) é confundido com o bootstrap — exatamente 1 match, contendo iniciar() e setDbReady", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain("iniciar()");
    expect(EFFECT_SRC).toContain("setDbReady(true)");
  });
});

// R53-T22 — Teste falha se Guard A for removida.
describe("R53-T22 — sentinela: falha caso a Guard A (registro) seja removida do call-site", () => {
  it("o marcador literal da Guard A precisa estar presente; sem ele, este teste reprova de propósito", () => {
    const guardAPresente = EFFECT_SRC.includes(
      "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarLojaFiscalRegras("
    );
    expect(guardAPresente).toBe(true);
  });
});

// R53-T23 — Teste falha se Guard B for removida.
describe("R53-T23 — sentinela: falha caso a Guard B (entrega) seja removida do callback", () => {
  it("o marcador literal da Guard B (if (!acessosCancelado) setLojaFiscalRegras(dados);) precisa estar presente dentro do callback de escutarLojaFiscalRegras", () => {
    const inicioChamada = EFFECT_SRC.indexOf("unsubs.push(escutarLojaFiscalRegras(");
    expect(inicioChamada).toBeGreaterThan(-1);
    const trechoChamada = EFFECT_SRC.slice(inicioChamada, inicioChamada + 220);
    expect(trechoChamada).toContain("if (!acessosCancelado) setLojaFiscalRegras(dados);");
  });
});

// R53-T24 — Nenhuma alteração necessária em supabase.js: a implementação
// real de escutarLojaFiscalRegras usada nos testes acima (T8/T9/T10/T12/T16/T17)
// é importada sem nenhum mock de módulo local — apenas o client
// @supabase/supabase-js é mockado (mesmo padrão de R36/.../R52).
describe("R53-T24 — nenhuma alteração necessária em supabase.js", () => {
  it("escutarLojaFiscalRegras real (importado sem mocks locais) está disponível e é uma função", () => {
    expect(typeof escutarLojaFiscalRegras).toBe("function");
  });
});

// R53-T25 — Nenhum cenário marcado como skip/todo.
describe("R53-T25 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});
