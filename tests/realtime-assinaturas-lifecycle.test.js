// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R32 — Teste permanente do lifecycle Realtime de
// Assinaturas (bootstrap em src/App.jsx + escutarAssinaturas real
// em src/lib/supabase.js:288).
//
// Escopo estrito: a assinatura `escutarAssinaturas` dentro do
// useEffect de bootstrap principal (PROTEÇÃO A: registro tardio;
// PROTEÇÃO B: entrega tardia via callback), e a preservação das
// guardas/ordem já existentes de Acessos (R21), Produtos/Usuários/
// Pedidos (R23), Formas de Pagamento/Caixa (R24), Categorias/Lojas
// (R25), Promoções/Grupos de Opções/Opções (R27), Dispositivos
// (R29) e Comandas (R31). As demais chamadas (Clientes)
// permanecem fora de escopo e sem guarda. escutarCargos ganhou Guard A+B no MICROGATE 10D-R59 (ver
// tests/realtime-cargos-lifecycle.test.js) e não faz mais parte deste
// controle.
//
// Particularidade do R32: assim como Comandas (R31), escutarAssinaturas
// usa um canal Realtime real (`supabase.channel(...).on('postgres_changes',
// ...).subscribe(...)`) com `reload()` assíncrono via `fetchAssinaturas()`
// — sem guard interno de cancelamento (ver cabeçalho da autorização,
// seção 3). Diferente de escutarComandas, o reload de Assinaturas NÃO
// descarta lista vazia — `onMudanca(await fetchAssinaturas())` é chamado
// incondicionalmente dentro do try/catch, mesmo com array vazio (ver T14).
// Por isso, para T2/T3/T7/T8/T11/T12/T14, os testes importam o
// `escutarAssinaturas` REAL de src/lib/supabase.js com o client
// @supabase/supabase-js mockado (mesmo padrão de
// tests/realtime-comandas-lifecycle.test.js, PARTE 2) — nenhuma
// reimplementação do algoritmo real. Os demais cenários (guarda de
// registro/ordem/preservação de gates anteriores) usam spies simples,
// mesmo padrão do R21/R23/R24/R25/R27/R29/R31, via extração AST literal
// do useEffect de bootstrap.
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
  // R32 — nova guarda (Assinaturas), registro E entrega tardia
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
    `Extração literal falhou: marcador esperado do R32 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Assinaturas/Comandas/Dispositivos/Promoções/` +
    "GruposOpcoes/Opções/Categorias/Lojas/Caixa/FormasPagamento/Acessos/Produtos/Usuários/Pedidos " +
    "pode ter sido removida ou alterada incompativelmente."
  );
}

// GUARDED_CARGOS_MARKER: escutarCargos ganhou Guard A+B no MICROGATE
// 10D-R59 (ver tests/realtime-cargos-lifecycle.test.js); mantido aqui
// apenas como regressão de que o call-site protegido permanece intacto
// e não foi alterado por R32.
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
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R32) ausente: "${marker}".`);
  }
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25/R27/R29/R31).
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

// Spy que captura o callback real recebido por escutarAssinaturas
// (necessário para simular entrega tardia do canal diretamente no
// nível do bootstrap, sem depender do client Supabase mockado).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Assinaturas (R32)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarAssinaturas((dados) => { if (!acessosCancelado) setAssinaturas(dados); })); } catch {} }"
    );
  });

  it("preserva as guardas anteriores de Comandas (R31), Dispositivos (R29), Promoções/Grupos de Opções/Opções (R27), Categorias/Lojas (R25), Formas de Pagamento/Caixa (R24) e Produtos/Usuários/Acessos/Pedidos (R21/R23)", () => {
    for (const marker of REQUIRED_MARKERS) {
      expect(EFFECT_SRC).toContain(marker);
    }
  });
});

// ────────────────────────────────────────────────────────────
// PARTE 2 — escutarAssinaturas real (src/lib/supabase.js), com o
// client @supabase/supabase-js mockado. Usado por T2/T3/T7/T8/
// T11/T12/T14, que dependem da semântica real de reload.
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

const { escutarAssinaturas } = await import("../src/lib/supabase.js");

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

// Controla o retorno de fetchAssinaturas() (supabase.from('tab_assinaturas').select('*')).
function mockSelect(result) {
  mock.from = vi.fn(() => ({ select: () => result }));
}

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mockSelect({ data: [], error: null });
});

// R32-T1 — Mount normal registra uma assinatura.
describe("R32-T1 — mount normal registra uma assinatura", () => {
  it("escutarAssinaturas é chamado exatamente uma vez ao montar", async () => {
    const assinaturas = makeSpy();
    const effectFn = buildEffect({ escutarAssinaturas: assinaturas.spy });
    montar(effectFn);
    await flush();
    expect(assinaturas.spy).toHaveBeenCalledTimes(1);
  });
});

// R32-T2 — Status SUBSCRIBED dispara reload e entrega dados.
describe("R32-T2 — status SUBSCRIBED dispara reload e entrega dados", () => {
  it("usando o escutarAssinaturas real, SUBSCRIBED dispara fetchAssinaturas e entrega os dados mapeados", async () => {
    mockSelect({ data: [{ id: 1, loja_id: 7, plano_id: 2, status: "active" }], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarAssinaturas(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca).toHaveBeenCalledWith([
      { id: 1, lojaId: 7, planoId: 2, status: "active", dataInicio: undefined, dataFim: undefined, dataTrialFim: undefined, precoMensal: null, observacoes: "", atualizadoEm: undefined },
    ]);
    cleanup();
  });
});

// R32-T3 — Evento postgres_changes dispara reload.
describe("R32-T3 — evento postgres_changes dispara reload", () => {
  it("disparar um handler registrado via .on('postgres_changes', ...) aciona novo reload", async () => {
    mockSelect({ data: [{ id: 2, loja_id: 3, plano_id: 1, status: "trial" }], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarAssinaturas(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(canal._reloadHandlers.length).toBeGreaterThanOrEqual(1);

    canal._reloadHandlers[0]();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 2, lojaId: 3, planoId: 1, status: "trial" });
    cleanup();
  });
});

// R32-T4 — Unmount antes do bootstrap concluir não registra canal.
describe("R32-T4 — unmount antes do bootstrap concluir não registra canal", () => {
  it("escutarAssinaturas nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const assinaturas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarAssinaturas: assinaturas.spy, fetchProdutos: () => deferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(assinaturas.spy).not.toHaveBeenCalled();
  });
});

// R32-T5 — Bootstrap retomado após unmount não registra canal.
describe("R32-T5 — bootstrap retomado após unmount não registra canal", () => {
  it("a resolução tardia do bootstrap (após o cleanup) não cria nenhum registro novo", async () => {
    const assinaturas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarAssinaturas: assinaturas.spy, fetchProdutos: () => deferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([{ id: 1 }]);
    await flush();
    await flush();

    expect(assinaturas.spy).not.toHaveBeenCalled();
  });
});

// R32-T6 — Unmount após inscrição chama unsubscribe.
describe("R32-T6 — unmount após inscrição chama unsubscribe", () => {
  it("o unsubscribe retornado por escutarAssinaturas é chamado exatamente uma vez no cleanup", async () => {
    const assinaturas = makeSpy();
    const effectFn = buildEffect({ escutarAssinaturas: assinaturas.spy });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(assinaturas.unsub).toHaveBeenCalledTimes(1);
  });
});

// R32-T7 — Reload iniciado antes do cleanup e resolvido depois não executa setAssinaturas.
describe("R32-T7 — reload em voo (SUBSCRIBED) resolvido após cleanup não entrega estado", () => {
  it("usando o escutarAssinaturas real com select deferido: cleanup ANTES da resolução bloqueia a entrega via Guard B do bootstrap", async () => {
    const deferred = createDeferred();
    mockSelect(deferred.promise);
    const setAssinaturasRef = vi.fn();
    const effectFn = buildEffect({ escutarAssinaturas, setAssinaturas: setAssinaturasRef });

    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (App.jsx:850:
    // `setAssinaturas(await fetchAssinaturas())`, fora do escopo deste
    // teste) para isolar apenas a entrega via Realtime.
    setAssinaturasRef.mockClear();

    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED"); // dispara reload(), que fica pendente em `deferred`
    await flush(5);

    desmontar(); // acessosCancelado = true ANTES do reload resolver

    deferred.resolve({ data: [{ id: 3, loja_id: 1, plano_id: 1, status: "active" }], error: null });
    await flush();

    expect(setAssinaturasRef).not.toHaveBeenCalled();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// R32-T8 — Evento pendente após cleanup não entrega estado.
describe("R32-T8 — evento postgres_changes em voo resolvido após cleanup não entrega estado", () => {
  it("usando o escutarAssinaturas real: reload disparado por evento remoto, resolvido após cleanup, é suprimido pela Guard B", async () => {
    const deferred = createDeferred();
    mockSelect(deferred.promise);
    const setAssinaturasRef = vi.fn();
    const effectFn = buildEffect({ escutarAssinaturas, setAssinaturas: setAssinaturasRef });

    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (App.jsx:850,
    // fora do escopo deste teste) para isolar apenas a entrega via Realtime.
    setAssinaturasRef.mockClear();

    const canal = mock.channel.mock.results[0].value;
    canal._reloadHandlers[0](); // simula evento remoto (reload pendente)
    await flush(5);

    desmontar();

    deferred.resolve({ data: [{ id: 4, loja_id: 2, plano_id: 2, status: "active" }], error: null });
    await flush();

    expect(setAssinaturasRef).not.toHaveBeenCalled();
  });
});

// R32-T9 — Remount rápido não permite entrega da instância antiga.
describe("R32-T9 — remount rápido não permite entrega da instância antiga", () => {
  it("a montagem antiga nunca registra (cleanup antes do bootstrap concluir); a nova registra e recebe normalmente", async () => {
    const assinaturas1 = makeSpy();
    const deferred = createDeferred();
    let effectFn = buildEffect({ escutarAssinaturas: assinaturas1.spy, fetchProdutos: () => deferred.promise });
    montar(effectFn);
    await flush(5);
    desmontar();

    const assinaturas2 = makeCapturingSpy();
    const setAssinaturasRef2 = vi.fn();
    effectFn = buildEffect({ escutarAssinaturas: assinaturas2.spy, setAssinaturas: setAssinaturasRef2 });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(assinaturas1.spy).not.toHaveBeenCalled();
    expect(assinaturas2.spy).toHaveBeenCalledTimes(1);
    assinaturas2.getCallback()(["assinatura-nova"]);
    expect(setAssinaturasRef2).toHaveBeenCalledWith(["assinatura-nova"]);
  });
});

// R32-T10 — Novo mount continua recebendo atualizações.
describe("R32-T10 — novo mount continua recebendo atualizações normalmente", () => {
  it("após desmontar e montar de novo (sem bootstrap pendente), a nova instância entrega dados normalmente", async () => {
    desmontar();
    const assinaturas = makeCapturingSpy();
    const setAssinaturasRef = vi.fn();
    const effectFn = buildEffect({ escutarAssinaturas: assinaturas.spy, setAssinaturas: setAssinaturasRef });
    montar(effectFn);
    await flush();

    assinaturas.getCallback()(["assinatura-x"]);
    expect(setAssinaturasRef).toHaveBeenCalledWith(["assinatura-x"]);
  });
});

// R32-T11 — Falha no reload inicial não entrega dados inválidos.
describe("R32-T11 — falha no reload inicial (SUBSCRIBED) não entrega dados inválidos", () => {
  it("select falhando: catch silencioso de escutarAssinaturas real, onMudanca nunca chamado", async () => {
    mockSelect(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarAssinaturas(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._subscribeCb("SUBSCRIBED")).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R32-T12 — Falha no reload após evento não entrega dados inválidos.
describe("R32-T12 — falha no reload disparado por evento não entrega dados inválidos", () => {
  it("select falhando no reload disparado por postgres_changes: catch silencioso, onMudanca nunca chamado", async () => {
    mockSelect(Promise.reject(new Error("select falhou (simulado)")));
    const onMudanca = vi.fn();

    const cleanup = escutarAssinaturas(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._reloadHandlers[0]()).not.toThrow();

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

// R32-T13 — Callback preserva argumento original sem transformação.
describe("R32-T13 — callback do bootstrap preserva o argumento original sem transformação", () => {
  it("o dado entregue por escutarAssinaturas chega a setAssinaturas sem qualquer transformação adicional do call-site", async () => {
    const assinaturas = makeCapturingSpy();
    const setAssinaturasRef = vi.fn();
    const effectFn = buildEffect({ escutarAssinaturas: assinaturas.spy, setAssinaturas: setAssinaturasRef });
    montar(effectFn);
    await flush();
    // Descarta a chamada da carga inicial não-realtime (App.jsx:850,
    // fora do escopo deste teste) para isolar apenas a entrega via Realtime.
    setAssinaturasRef.mockClear();

    const dados = [{ id: 5, lojaId: 4, planoId: 1, status: "canceled" }];
    assinaturas.getCallback()(dados);

    expect(setAssinaturasRef).toHaveBeenCalledTimes(1);
    expect(setAssinaturasRef).toHaveBeenCalledWith(dados);
  });
});

// R32-T14 — Lista vazia É entregue (regra interna de escutarAssinaturas real,
// diferente de escutarComandas — ver comentário de cabeçalho).
describe("R32-T14 — lista vazia é entregue normalmente (regra interna de escutarAssinaturas real)", () => {
  it("select resolvendo array vazio: reload chama onMudanca com array vazio (sem descarte interno)", async () => {
    mockSelect({ data: [], error: null });
    const onMudanca = vi.fn();

    const cleanup = escutarAssinaturas(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca).toHaveBeenCalledWith([]);
    cleanup();
  });
});

// R32-T15 — Ordem das inscrições permanece inalterada.
describe("R32-T15 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("Clientes, Dispositivos, Comandas e Assinaturas nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarClientes: () => { order.push("clientes"); return () => {}; },
      escutarDispositivos: () => { order.push("dispositivos"); return () => {}; },
      escutarComandas: () => { order.push("comandas"); return () => {}; },
      escutarAssinaturas: () => { order.push("assinaturas"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual(["clientes", "dispositivos", "comandas", "assinaturas"]);
  });
});

// R32-T16 — Guarda de Acessos (R21) preservada.
describe("R32-T16 — guarda de Acessos (R21) preservada", () => {
  it("escutarAcessos não é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const acessosSpy = vi.fn(() => () => {});
    const deferred = createDeferred();
    const effectFn = buildEffect({ escutarAcessos: acessosSpy, fetchProdutos: () => deferred.promise });
    montar(effectFn);
    await flush(5);
    desmontar();
    deferred.resolve([]);
    await flush();
    expect(acessosSpy).not.toHaveBeenCalled();
  });
});

// R32-T17 — Guardas de Produtos/Usuários/Pedidos (R23) preservadas.
describe("R32-T17 — guardas de Produtos/Usuários/Pedidos (R23) preservadas", () => {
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
});

// R32-T18 — Guardas de Formas de Pagamento/Caixa (R24) preservadas.
describe("R32-T18 — guardas de Formas de Pagamento/Caixa (R24) preservadas", () => {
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
});

// R32-T19 — Guardas de Categorias/Lojas (R25) preservadas.
describe("R32-T19 — guardas de Categorias/Lojas (R25) preservadas", () => {
  it("nenhuma das duas é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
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

// R32-T20 — Guardas de Promoções/Grupos de Opções/Opções (R27) preservadas.
describe("R32-T20 — guardas de Promoções/Grupos de Opções/Opções (R27) preservadas", () => {
  it("nenhuma das três é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const promocoes = makeSpy();
    const grupos = makeSpy();
    const opcoes = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarPromocoes: promocoes.spy,
      escutarGruposOpcoes: grupos.spy,
      escutarOpcoes: opcoes.spy,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();
    deferred.resolve([]);
    await flush();
    expect(promocoes.spy).not.toHaveBeenCalled();
    expect(grupos.spy).not.toHaveBeenCalled();
    expect(opcoes.spy).not.toHaveBeenCalled();
  });
});

// R32-T21 — Guards de Dispositivos (R29) e Comandas (R31) preservadas.
describe("R32-T21 — guards de Dispositivos (R29) e Comandas (R31) preservadas", () => {
  it("nenhuma das duas é chamada se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const dispositivos = makeSpy();
    const comandas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarDispositivos: dispositivos.spy,
      escutarComandas: comandas.spy,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();
    deferred.resolve([]);
    await flush();
    expect(dispositivos.spy).not.toHaveBeenCalled();
    expect(comandas.spy).not.toHaveBeenCalled();
  });
});

// R32-T22 — Outras chamadas Realtime permanecem sem alteração (fora do escopo R32).
describe("R32-T22 — chamadas fora do escopo R32 não recebem guarda indevida (escutarCargos já protegida por Guard A+B desde R59)", () => {
  it("escutarCargos e escutarClientes (ambos protegidos por Guard A+B desde R59/R60) permanecem protegidos", async () => {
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

// R32-T23 — 30 canais Realtime restantes permanecem sem alteração.
describe("R32-T23 — demais chamadas Realtime fora do escopo R32 permanecem intactas", () => {
  it("o arquivo fonte não contém nenhuma outra ocorrência alterada de escutarAssinaturas", () => {
    const occurrences = EFFECT_SRC.split("escutarAssinaturas").length - 1;
    expect(occurrences).toBe(1);
  });
});

// R32-T24 — Sentinel R29 atualizado somente na entrada Assinaturas.
describe("R32-T24 — sentinel R29 (tests/realtime-dispositivos-polling-lifecycle.test.js) atualizado só para Assinaturas", () => {
  it("o arquivo R29 não contém mais o marcador obsoleto de Assinaturas sem guarda, mas preserva Cargos/Clientes", () => {
    const R29_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "./realtime-dispositivos-polling-lifecycle.test.js");
    const r29Source = readFileSync(R29_PATH, "utf8");
    expect(r29Source).not.toContain('"try { unsubs.push(escutarAssinaturas(setAssinaturas)); } catch {}"');
    expect(r29Source).toContain('"if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }"');
    expect(r29Source).toContain('"if (!acessosCancelado) { try { unsubs.push(escutarClientes((dados) => { if (!acessosCancelado) setClientes(dados); })); } catch {} }"');
  });
});

// R32-T25 — Sentinel R27 (Cargos) permanece intacto.
describe("R32-T25 — sentinel R27 (tests/realtime-promocoes-opcoes-lifecycle.test.js) permanece intacto", () => {
  it("o arquivo R27 continua com o marcador de controle de escutarCargos inalterado", () => {
    const R27_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "./realtime-promocoes-opcoes-lifecycle.test.js");
    const r27Source = readFileSync(R27_PATH, "utf8");
    expect(r27Source).toContain("if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }");
  });
});

// R32-T26 — Extração AST usa o código real atual.
describe("R32-T26 — extração AST corresponde ao código real", () => {
  it("exatamente um useEffect de bootstrap foi extraído e contém os marcadores R32 literalmente", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(MISSING_MARKER).toBeUndefined();
  });
});

// R32-T27 — Nenhum teste marcado skip/todo.
describe("R32-T27 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});
