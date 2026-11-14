// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R56 — Teste permanente do lifecycle Realtime de
// Setores de Cozinha (bootstrap em src/App.jsx + escutarSetoresCozinha
// real em src/lib/supabase.js, função standalone).
//
// Escopo estrito: a chamada `escutarSetoresCozinha` dentro do useEffect
// de bootstrap principal (GUARD A: registro tardio; GUARD B: entrega
// tardia via callback), preservando todas as guardas já existentes de
// R21/.../R55 (Acessos, Produtos, Usuários, Pedidos, Formas de
// Pagamento, Caixa, Categorias, Lojas, Promoções, Grupos de Opções,
// Opções, Dispositivos, Comandas, Assinaturas, Fiscal ICMS/NCM/CFOP/
// PIS/COFINS/IPI/CEST/LoteLog, CatNcm/CatCest/CatCfop/CatCstIcms/
// CatCsosn/CatCstPis/CatCstCofins, FiscalRegras, FiscalRegraVersoes,
// LojaFiscalRegras, FiscalTemplates e FiscalTemplateRegras). As demais
// chamadas (Clientes, ...) permanecem fora de escopo e sem
// guarda. escutarCargos ganhou Guard A+B no MICROGATE 10D-R59 (ver
// tests/realtime-cargos-lifecycle.test.js) e não faz mais parte deste
// controle. escutarImpressoras foi protegida pelo microgate 10D-R57 (ver
// tests/realtime-impressoras-lifecycle.test.js); escutarImpressoesCozinha
// foi protegida pelo microgate 10D-R58 (ver
// tests/realtime-impressoes-cozinha-lifecycle.test.js).
//
// Particularidade do R56: escutarSetoresCozinha É uma função standalone
// (NÃO produzida por crudFiscal/crudCatalogoGlobal) — ela mesma monta o
// canal Realtime (`supabase.channel(...).on('postgres_changes', ...)
// .subscribe(...)`) e chama `reload()` assíncrono via
// `fetchSetoresCozinha()` (SEM parâmetros). DIFERENÇA DE CONTRATO em
// relação a escutarFiscalTemplates/escutarFiscalTemplateRegras: o
// `reload()` de escutarSetoresCozinha DESCARTA listas vazias
// internamente — `if (Array.isArray(lista) && lista.length === 0)
// return` ANTES de chamar `onMudanca` — então uma lista vazia NUNCA é
// entregue (ver T10, que verifica exatamente esse descarte, ao
// contrário dos listeners fiscais). Além disso, `fetchSetoresCozinha()`
// (sem lojaId) passa por `lerRpcOuSelect('app_listar_setores_cozinha',
// ...)`, que tem seu próprio try/catch interno e NUNCA deixa uma
// rejeição escapar (sempre resolve para um array, inclusive `[]` em
// caso de falha total de RPC e SELECT) — por isso o `catch { /* silencioso
// */ }` do `reload()` de escutarSetoresCozinha é, na prática, código
// morto para o caminho sem lojaId; os cenários T16/T17 abaixo verificam
// o comportamento real (falha total de RPC+SELECT é absorvida e resulta
// em lista vazia descartada, SEM lançar e SEM entregar dados), não um
// comportamento de "catch silencioso" inventado. O call-site real em
// App.jsx chamava `escutarSetoresCozinha(setSetoresCozinha)` com um
// único argumento (onMudanca) e `catch {}` SEM comentário (sem
// "migration N pendente") ANTES de R56; a Guard A+B aplicada neste
// microgate envolve essa mesma chamada sem alterar assinatura, sem
// introduzir filtros e preservando o catch vazio original (nenhum
// comentário foi removido, pois nenhum existia).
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
        // R56 (igual R21/.../R55): exige a presença do helper real de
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

// R56 — Guard A (registro) + Guard B (entrega) sobre escutarSetoresCozinha.
// Extraído literalmente do bloco real (evita hardcode de EOL: o arquivo
// fonte usa CRLF).
const CALL_START = SOURCE.indexOf("if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarSetoresCozinha(");
if (CALL_START === -1) {
  throw new Error("Extração literal falhou: bloco Guard A de escutarSetoresCozinha não encontrado em src/App.jsx (R56).");
}
const CALL_END = SOURCE.indexOf("\r\n        }", CALL_START) + "\r\n        }".length;
const GUARD_A_MARKER = SOURCE.slice(CALL_START, CALL_END);
const GUARD_B_MARKER = "if (!acessosCancelado) setSetoresCozinha(dados);";

const REQUIRED_MARKERS = [
  // R56 — nova guarda (SetoresCozinha), registro E entrega tardia
  GUARD_A_MARKER,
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
    `Extração literal falhou: marcador esperado do R56 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de FiscalTemplateRegras/FiscalTemplates/` +
    "LojaFiscalRegras/FiscalRegraVersoes/FiscalRegras/CatCstCofins/CatCstPis/CatCsosn/CatCstIcms/CatCfop/" +
    "CatCest/CatNcm/Fiscal LoteLog/Fiscal CEST/Fiscal IPI/Fiscal COFINS/Fiscal PIS/Fiscal CFOP/Fiscal NCM/" +
    "Fiscal ICMS/Assinaturas/Comandas/Dispositivos/Promoções/GruposOpcoes/Opções/Categorias/Lojas/Caixa/" +
    "FormasPagamento/Acessos/Produtos/Usuários/Pedidos pode ter sido removida ou alterada incompativelmente."
  );
}

// R56-T5/T6: preservação do try/catch original SEM comentário (nenhum
// comentário existia no call-site real antes de R56 — diferente de
// outros listeners que tinham "/* migration N pendente */").
if (!EFFECT_SRC.includes(GUARD_A_MARKER) || !GUARD_A_MARKER.trimEnd().endsWith("} catch {}\r\n        }")) {
  throw new Error(
    'Extração literal falhou: catch de escutarSetoresCozinha deveria permanecer vazio ("} catch {}"), sem comentário adicionado.'
  );
}

// GUARDED_CARGOS_MARKER: escutarCargos ganhou Guard A+B no MICROGATE
// 10D-R59 (ver tests/realtime-cargos-lifecycle.test.js); mantido aqui
// apenas como regressão de que o call-site protegido permanece intacto
// e não foi alterado por R56.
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
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R56) ausente: "${marker}".`);
  }
}

// R56-T20: as demais chamadas `escutar*` do bootstrap (fora de
// SetoresCozinha) continuam exatamente como antes do R56 — verificado
// via contagem total de call-sites `unsubs.push(escutar` + os 4
// iniciais em array.
const TOTAL_ARRAY_CALLS = 4; // escutarProdutos/Usuarios/Acessos/Pedidos (array `unsubs = [...]`)
const TOTAL_PUSH_CALLS = (EFFECT_SRC.match(/unsubs\.push\(escutar/g) || []).length;
if (TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS !== 44) {
  throw new Error(
    `Extração literal falhou: esperado 44 chamadas escutar* no total (4 no array + ${TOTAL_PUSH_CALLS} via unsubs.push), ` +
    `encontrado ${TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS}. O R56 não deve alterar a contagem total de call-sites.`
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/.../R55).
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

// Spy que captura o callback real recebido por escutarSetoresCozinha
// (necessário para simular entrega tardia do canal diretamente no
// nível do bootstrap, sem depender do client Supabase mockado).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege SetoresCozinha (R56) com Guard A e Guard B", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARD_A_MARKER);
    expect(EFFECT_SRC).toContain(GUARD_B_MARKER);
  });

  it("preserva o try/catch original vazio (sem comentário) do call-site de SetoresCozinha", () => {
    expect(GUARD_A_MARKER).toContain("} catch {}");
  });

  it("preserva as guardas anteriores de FiscalTemplateRegras (R55), FiscalTemplates (R54), LojaFiscalRegras (R53), FiscalRegraVersoes (R52), FiscalRegras (R51), CatCstCofins/CatCstPis (R49/R50), CatCsosn (R48), CatCstIcms (R47), CatCfop (R46B), CatCest (R45B), CatNcm (R44), Fiscal LoteLog (R43), Fiscal CEST (R42), Fiscal IPI (R41), Fiscal COFINS (R40), Fiscal PIS (R39), Fiscal CFOP (R38), Fiscal NCM (R37), Fiscal ICMS (R36), Assinaturas (R32), Comandas (R31), Dispositivos (R29), Promoções/Grupos de Opções/Opções (R27), Categorias/Lojas (R25), Formas de Pagamento/Caixa (R24) e Produtos/Usuários/Acessos/Pedidos (R21/R23)", () => {
    for (const marker of REQUIRED_MARKERS) {
      expect(EFFECT_SRC).toContain(marker);
    }
  });
});

// ────────────────────────────────────────────────────────────
// PARTE 2 — escutarSetoresCozinha real (src/lib/supabase.js), com o
// client @supabase/supabase-js mockado. Usado pelos cenários que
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

const { escutarSetoresCozinha } = await import("../src/lib/supabase.js");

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

// Controla o retorno de supabase.rpc('app_listar_setores_cozinha') —
// caminho primário de fetchSetoresCozinha() (sem lojaId).
function mockRpc(result) {
  mock.rpc = vi.fn(() => (result instanceof Promise ? result : Promise.resolve(result)));
}

// Controla o retorno do SELECT de fallback (supabase.from('tab_setores_cozinha')
// .select('*').order('ordem', ...)), usado por lerRpcOuSelect quando a RPC
// retorna lista vazia ou falha.
function mockSelect(result) {
  mock.from = vi.fn(() => ({ select: () => ({ order: () => (result instanceof Promise ? result : Promise.resolve(result)) }) }));
}

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mockRpc({ data: [], error: null });
  mockSelect({ data: [], error: null });
});

// R56-T1/T7 — Call-site real: mount normal registra uma assinatura.
describe("R56-T1/T7 — call-site real; mount normal registra uma assinatura", () => {
  it("escutarSetoresCozinha é chamado exatamente uma vez ao montar", async () => {
    const setoresCozinha = makeSpy();
    const effectFn = buildEffect({ escutarSetoresCozinha: setoresCozinha.spy });
    montar(effectFn);
    await flush();
    expect(setoresCozinha.spy).toHaveBeenCalledTimes(1);
  });
});

// R56-T8 — Status SUBSCRIBED dispara reload e entrega dados (quando a
// RPC retorna lista não vazia).
describe("R56-T8 — status SUBSCRIBED dispara reload e entrega dados", () => {
  it("usando o escutarSetoresCozinha real, SUBSCRIBED dispara fetchSetoresCozinha e entrega os dados mapeados", async () => {
    mockRpc({ data: [{ id: 1, loja_id: 5, nome: "Cozinha Quente", ordem: 1 }], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarSetoresCozinha(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0]).toHaveLength(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 1, lojaId: 5, nome: "Cozinha Quente", ordem: 1 });
    cleanup();
  });
});

// R56-T9 — Evento postgres_changes dispara reload.
describe("R56-T9 — evento postgres_changes dispara reload", () => {
  it("disparar um handler registrado via .on('postgres_changes', ...) aciona novo reload", async () => {
    mockRpc({ data: [{ id: 2, loja_id: 6, nome: "Cozinha Fria", ordem: 2 }], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarSetoresCozinha(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(canal._reloadHandlers.length).toBeGreaterThanOrEqual(1);

    canal._reloadHandlers[0]();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 2, lojaId: 6, nome: "Cozinha Fria" });
    cleanup();
  });
});

// R56-T10 — DIFERENÇA DE CONTRATO: lista vazia é DESCARTADA (reload de
// escutarSetoresCozinha tem `if (lista.length === 0) return`, ao
// contrário de escutarFiscalTemplates/escutarFiscalTemplateRegras).
describe("R56-T10 — lista vazia NUNCA é entregue (regra interna de reload de escutarSetoresCozinha real)", () => {
  it("RPC e SELECT resolvendo array vazio: reload NÃO chama onMudanca (descarte interno antes da entrega)", async () => {
    mockRpc({ data: [], error: null });
    mockSelect({ data: [], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarSetoresCozinha(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R56-T11 — Unmount antes do bootstrap concluir não registra canal.
describe("R56-T11 — unmount antes do bootstrap concluir não registra canal", () => {
  it("escutarSetoresCozinha nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const setoresCozinha = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarSetoresCozinha: setoresCozinha.spy, fetchProdutos: () => deferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(setoresCozinha.spy).not.toHaveBeenCalled();
  });
});

// R56-T12 — Callback de reload resolvido após unmount não chama setSetoresCozinha.
describe("R56-T12 — reload em voo (SUBSCRIBED) resolvido após cleanup não entrega estado", () => {
  it("usando o escutarSetoresCozinha real com RPC deferida: cleanup ANTES da resolução bloqueia a entrega via Guard B do bootstrap", async () => {
    const deferred = createDeferred();
    mockRpc(deferred.promise);
    const setSetoresCozinhaRef = vi.fn();
    const effectFn = buildEffect({ escutarSetoresCozinha, setSetoresCozinha: setSetoresCozinhaRef });

    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (App.jsx: carga via
    // setSetoresCozinha(await fetchSetoresCozinha()), fora do escopo deste
    // teste) para isolar apenas a entrega via Realtime.
    setSetoresCozinhaRef.mockClear();

    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED"); // dispara reload(), que fica pendente em `deferred`
    await flush(5);

    desmontar(); // acessosCancelado = true ANTES do reload resolver

    deferred.resolve({ data: [{ id: 3, loja_id: 7, nome: "Cozinha Nova", ordem: 3 }], error: null });
    await flush();

    expect(setSetoresCozinhaRef).not.toHaveBeenCalled();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R56-T13 — Cleanup chama unsubscribe registrado.
describe("R56-T13 — unmount após inscrição chama unsubscribe", () => {
  it("o unsubscribe retornado por escutarSetoresCozinha é chamado exatamente uma vez no cleanup", async () => {
    const setoresCozinha = makeSpy();
    const effectFn = buildEffect({ escutarSetoresCozinha: setoresCozinha.spy });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(setoresCozinha.unsub).toHaveBeenCalledTimes(1);
  });
});

// R56-T14 — Remount permite nova assinatura válida.
describe("R56-T14 — remount rápido não permite entrega da instância antiga", () => {
  it("a montagem antiga nunca registra (cleanup antes do bootstrap concluir); a nova registra e recebe normalmente", async () => {
    const setoresCozinha1 = makeSpy();
    const deferred = createDeferred();
    let effectFn = buildEffect({ escutarSetoresCozinha: setoresCozinha1.spy, fetchProdutos: () => deferred.promise });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setoresCozinha2 = makeCapturingSpy();
    const setSetoresCozinhaRef2 = vi.fn();
    effectFn = buildEffect({ escutarSetoresCozinha: setoresCozinha2.spy, setSetoresCozinha: setSetoresCozinhaRef2 });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(setoresCozinha1.spy).not.toHaveBeenCalled();
    expect(setoresCozinha2.spy).toHaveBeenCalledTimes(1);
    setoresCozinha2.getCallback()(["setor-novo"]);
    expect(setSetoresCozinhaRef2).toHaveBeenCalledWith(["setor-novo"]);
  });
});

// R56-T15 — Callback de mount anterior não altera mount posterior.
describe("R56-T15 — callback capturado de uma montagem antiga não altera o estado de uma montagem posterior", () => {
  it("invocar o callback antigo após um remount não chama o setter do remount", async () => {
    const setoresCozinha1 = makeCapturingSpy();
    const setSetoresCozinhaRef1 = vi.fn();
    let effectFn = buildEffect({ escutarSetoresCozinha: setoresCozinha1.spy, setSetoresCozinha: setSetoresCozinhaRef1 });
    montar(effectFn);
    await flush();
    setSetoresCozinhaRef1.mockClear();
    desmontar();

    const setoresCozinha2 = makeCapturingSpy();
    const setSetoresCozinhaRef2 = vi.fn();
    effectFn = buildEffect({ escutarSetoresCozinha: setoresCozinha2.spy, setSetoresCozinha: setSetoresCozinhaRef2 });
    montar(effectFn);
    await flush();
    setSetoresCozinhaRef2.mockClear();

    // Callback capturado da MONTAGEM ANTIGA (closure com acessosCancelado=true
    // daquela instância) é invocado tardiamente — não deve afetar o setter
    // da montagem nova nem o antigo (Guard B fechou sobre o acessosCancelado
    // da própria instância).
    setoresCozinha1.getCallback()(["tardio-da-antiga"]);
    expect(setSetoresCozinhaRef1).not.toHaveBeenCalled();
    expect(setSetoresCozinhaRef2).not.toHaveBeenCalled();
  });
});

// R56-T16 — Falha total de RPC+SELECT (reload via SUBSCRIBED) não gera
// atualização indevida. Contrato real: fetchSetoresCozinha() absorve a
// falha e resolve para `[]`, que o reload descarta (T10) — por isso o
// catch do próprio reload nunca é atingido neste caminho, mas o
// resultado observável (onMudanca nunca chamado, nada lançado) é
// idêntico ao de um "catch silencioso".
describe("R56-T16 — falha total de RPC+SELECT no reload inicial (SUBSCRIBED) não entrega dados inválidos", () => {
  it("RPC e SELECT falhando: fetchSetoresCozinha resolve [] internamente, reload descarta, onMudanca nunca chamado", async () => {
    mockRpc(Promise.reject(new Error("RPC falhou (simulado)")));
    mockSelect(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarSetoresCozinha(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._subscribeCb("SUBSCRIBED")).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R56-T17 — Mesma falha total, mas disparada pelo evento postgres_changes.
describe("R56-T17 — falha total de RPC+SELECT no reload disparado por evento não entrega dados inválidos", () => {
  it("RPC e SELECT falhando no reload disparado por postgres_changes: fetchSetoresCozinha resolve [], onMudanca nunca chamado", async () => {
    mockRpc(Promise.reject(new Error("RPC falhou (simulado)")));
    mockSelect(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarSetoresCozinha(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._reloadHandlers[0]()).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R56-T18 — Ordem relativa das chamadas preservada (... → FiscalTemplateRegras → SetoresCozinha → Impressoras).
describe("R56-T18 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("FiscalTemplates, FiscalTemplateRegras, SetoresCozinha e Impressoras nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarFiscalTemplates: () => { order.push("fiscalTemplates"); return () => {}; },
      escutarFiscalTemplateRegras: () => { order.push("fiscalTemplateRegras"); return () => {}; },
      escutarSetoresCozinha: () => { order.push("setoresCozinha"); return () => {}; },
      escutarImpressoras: () => { order.push("impressoras"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual(["fiscalTemplates", "fiscalTemplateRegras", "setoresCozinha", "impressoras"]);
  });
});

// R56-T19 — Guardas anteriores (R21/.../R55) continuam presentes e funcionais.
describe("R56-T19 — guardas anteriores continuam presentes e funcionais", () => {
  it("nenhuma das guardas anteriores (Acessos, Produtos/Usuários/Pedidos, FiscalRegras, FiscalTemplates, FiscalTemplateRegras) é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const acessosSpy = vi.fn(() => () => {});
    const produtos = makeSpy();
    const usuarios = makeSpy();
    const pedidos = makeSpy();
    const fiscalRegras = makeSpy();
    const fiscalTemplates = makeSpy();
    const fiscalTemplateRegras = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarAcessos: acessosSpy,
      escutarProdutos: produtos.spy,
      escutarUsuarios: usuarios.spy,
      escutarPedidos: pedidos.spy,
      escutarFiscalRegras: fiscalRegras.spy,
      escutarFiscalTemplates: fiscalTemplates.spy,
      escutarFiscalTemplateRegras: fiscalTemplateRegras.spy,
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
    expect(fiscalTemplates.spy).not.toHaveBeenCalled();
    expect(fiscalTemplateRegras.spy).not.toHaveBeenCalled();
  });
});

// R56-T20 — Cargos e Clientes continuam fora do escopo de R56 (sem
// guarda), e as demais chamadas escutar* não são modificadas: contagem
// total de call-sites permanece 44. (escutarImpressoras foi protegida
// pelo R57 e escutarImpressoesCozinha pelo R58, fora do escopo deste
// arquivo — ver nota acima.)
describe("R56-T20 — Cargos (Guard A+B desde R59) e Clientes continuam fora do escopo de R56; demais chamadas intactas", () => {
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

  it("o useEffect contém exatamente uma ocorrência de escutarSetoresCozinha( e o total de 44 call-sites escutar* é preservado", () => {
    const occurrences = EFFECT_SRC.split("escutarSetoresCozinha(").length - 1;
    expect(occurrences).toBe(1);
    expect(TOTAL_ARRAY_CALLS + TOTAL_PUSH_CALLS).toBe(44);
  });
});

// R56-T21 — Extração AST não confunde VersoesAdmin com o bootstrap principal.
describe("R56-T21 — extração AST não confunde outro componente/useEffect com o bootstrap principal", () => {
  it("nenhum outro useEffect do arquivo (ex.: de VersoesAdmin ou qualquer outro componente) é confundido com o bootstrap — exatamente 1 match, contendo iniciar() e setDbReady", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain("iniciar()");
    expect(EFFECT_SRC).toContain("setDbReady(true)");
  });
});

// R56-T22 — Teste falha se Guard A for removida.
describe("R56-T22 — sentinela: falha caso a Guard A (registro) seja removida do call-site", () => {
  it("o marcador literal da Guard A precisa estar presente; sem ele, este teste reprova de propósito", () => {
    const guardAPresente = EFFECT_SRC.includes(
      "if (!acessosCancelado) {\r\n          try {\r\n            unsubs.push(escutarSetoresCozinha("
    );
    expect(guardAPresente).toBe(true);
  });
});

// R56-T23 — Teste falha se Guard B for removida.
describe("R56-T23 — sentinela: falha caso a Guard B (entrega) seja removida do callback", () => {
  it("o marcador literal da Guard B (if (!acessosCancelado) setSetoresCozinha(dados);) precisa estar presente dentro do callback de escutarSetoresCozinha", () => {
    const inicioChamada = EFFECT_SRC.indexOf("unsubs.push(escutarSetoresCozinha(");
    expect(inicioChamada).toBeGreaterThan(-1);
    const trechoChamada = EFFECT_SRC.slice(inicioChamada, inicioChamada + 160);
    expect(trechoChamada).toContain("if (!acessosCancelado) setSetoresCozinha(dados);");
  });
});

// R56-T24 — Nenhuma alteração necessária em supabase.js: a implementação
// real de escutarSetoresCozinha usada nos testes acima (T8/T9/T10/T12/
// T16/T17) é importada sem nenhum mock de módulo local — apenas o
// client @supabase/supabase-js é mockado (mesmo padrão de R36/.../R55).
describe("R56-T24 — nenhuma alteração necessária em supabase.js", () => {
  it("escutarSetoresCozinha real (importado sem mocks locais) está disponível e é uma função", () => {
    expect(typeof escutarSetoresCozinha).toBe("function");
  });
});

// R56-T25 — Nenhum cenário marcado como skip/todo.
describe("R56-T25 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});
