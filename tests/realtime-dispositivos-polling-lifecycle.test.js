// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R29 — Teste permanente do lifecycle de POLLING
// (bootstrap em src/App.jsx): proteção do registro de
// `escutarDispositivos` (único polling do inventário R22/R28,
// src/lib/supabase.js:2876 — NÃO é Realtime channel nem
// fetch-once; usa setInterval(30000) + flag `vivo` + clearInterval).
//
// Escopo estrito: apenas o call-site `escutarDispositivos` dentro
// do useEffect de bootstrap principal, e a preservação das
// guardas/ordem já existentes de Acessos (R21), Produtos/Usuários/
// Pedidos (R23), Formas de Pagamento/Caixa (R24), Categorias/Lojas
// (R25) e Promoções/Grupos de Opções/Opções (R27). A chamada
// `escutarDispositivos` dentro do componente VersoesAdmin
// (App.jsx:15420) é FORA DO ESCOPO e permanece intocada.
//
// Particularidade do R29: escutarDispositivos (src/lib/supabase.js)
// é POLLING — `reload()` imediato + `setInterval(reload, 30000)`,
// com flag `vivo` interna que bloqueia a entrega ao callback após
// `clearInterval`. O mock abaixo preserva literalmente essa
// estrutura (vivo / reload / setInterval / clearInterval) com o
// fetch controlado por promises deferred, para que a resolução
// possa ocorrer antes OU depois do unmount — sem reimplementar nem
// copiar o algoritmo real de supabase.js.
//
// Mesma técnica do R21/R23/R24/R25/R27: extração AST literal do
// useEffect de bootstrap via @babel/parser, execução do código-fonte
// real via `new Function` + `with(scope)` — nenhuma reimplementação
// manual do algoritmo do próprio useEffect.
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
  // R29 — nova guarda (Dispositivos / polling)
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
    `Extração literal falhou: marcador esperado do R29 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Dispositivos/Promoções/GruposOpcoes/Opções/` +
    "Categorias/Lojas/Caixa/FormasPagamento/Acessos/Produtos/Usuários/Pedidos pode ter sido removida ou alterada incompativelmente."
  );
}

// GUARDED_CARGOS_MARKER: escutarCargos ganhou Guard A+B no MICROGATE
// 10D-R59 (ver tests/realtime-cargos-lifecycle.test.js); mantido aqui
// apenas como regressão de que o call-site protegido permanece intacto
// e não foi alterado por R29.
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
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R29) ausente: "${marker}".`);
  }
}

// R29-T16: a chamada de VersoesAdmin (App.jsx:15420, outro componente/
// outro useEffect) não pertence ao bootstrap principal e não deve
// aparecer dentro do EFFECT_SRC extraído.
const VERSOES_ADMIN_MARKER = "const off = escutarDispositivos((d) => { if (vivo) setDispositivos(d); });";
if (!SOURCE.includes(VERSOES_ADMIN_MARKER)) {
  throw new Error(`Extração literal falhou: marcador de controle de VersoesAdmin ausente: "${VERSOES_ADMIN_MARKER}".`);
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25/R27).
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

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  desmontar();
  vi.useRealTimers();
});

async function flush(times = 80) {
  await act(async () => {
    for (let i = 0; i < times; i++) await Promise.resolve();
  });
}

async function tick(ms) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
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

// Mock POLLING fiel: preserva literalmente a estrutura real de
// escutarDispositivos (src/lib/supabase.js:2876) — `vivo` + `reload()`
// imediato + `setInterval(reload, 30000)` + `return () => { vivo = false;
// clearInterval(iv) }` — com o fetch interno controlado por deferreds
// (um por chamada de `reload`), para permitir resolver/rejeitar antes
// OU depois do unmount sem reimplementar o algoritmo de produção.
function makeDispositivosPollingMock() {
  const fetchCalls = [];
  const fetchImpl = () => {
    const deferred = createDeferred();
    fetchCalls.push(deferred);
    return deferred.promise;
  };
  const spy = vi.fn((onMudanca) => {
    let vivo = true;
    const reload = async () => {
      try {
        const d = await fetchImpl();
        if (vivo) onMudanca(d);
      } catch { /* mesma semântica do catch vazio real */ }
    };
    reload();
    const iv = setInterval(reload, 30000);
    return () => { vivo = false; clearInterval(iv); };
  });
  return { spy, fetchCalls };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege o polling de Dispositivos (R29)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarDispositivos(setDispositivos)); } catch {} }"
    );
  });

  it("preserva as guardas anteriores de Promoções/Grupos de Opções/Opções (R27), Categorias/Lojas (R25), Formas de Pagamento/Caixa (R24) e Produtos/Usuários/Acessos/Pedidos (R21/R23)", () => {
    for (const marker of REQUIRED_MARKERS) {
      expect(EFFECT_SRC).toContain(marker);
    }
  });
});

// R29-T1 — Mount normal cria um intervalo de 30000ms.
describe("R29-T1 — mount normal cria um intervalo de 30000ms", () => {
  it("setInterval é chamado com 30000ms ao registrar o polling", async () => {
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: vi.fn() });

    montar(effectFn);
    await flush();

    const chamadasDispositivos = setIntervalSpy.mock.calls.filter((args) => args[1] === 30000);
    expect(chamadasDispositivos.length).toBe(1);
    setIntervalSpy.mockRestore();
  });
});

// R29-T2 — Mount normal executa reload inicial.
describe("R29-T2 — mount normal executa reload inicial", () => {
  it("o fetch interno é chamado uma vez imediatamente ao montar", async () => {
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: vi.fn() });

    montar(effectFn);
    await flush();

    expect(mock.fetchCalls.length).toBe(1);
  });
});

// R29-T3 — Intervalo executa reload a cada 30000ms.
describe("R29-T3 — intervalo executa reload a cada 30000ms", () => {
  it("o fetch interno é chamado novamente a cada tick de 30000ms", async () => {
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: vi.fn() });

    montar(effectFn);
    await flush();
    expect(mock.fetchCalls.length).toBe(1);

    await tick(30000);
    expect(mock.fetchCalls.length).toBe(2);

    await tick(30000);
    expect(mock.fetchCalls.length).toBe(3);
  });
});

// R29-T4 — Unmount após registro executa clearInterval.
describe("R29-T4 — unmount após registro executa clearInterval", () => {
  it("clearInterval é chamado no cleanup após o registro bem-sucedido", async () => {
    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval");
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: vi.fn() });

    montar(effectFn);
    await flush();
    desmontar();

    expect(clearIntervalSpy).toHaveBeenCalled();
    clearIntervalSpy.mockRestore();
  });
});

// R29-T5 — Após unmount, nenhum novo tick de polling.
describe("R29-T5 — após unmount, nenhum novo tick de polling", () => {
  it("o fetch interno não é chamado novamente após o cleanup, mesmo avançando o tempo", async () => {
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: vi.fn() });

    montar(effectFn);
    await flush();
    expect(mock.fetchCalls.length).toBe(1);

    desmontar();
    await tick(90000);

    expect(mock.fetchCalls.length).toBe(1);
  });
});

// R29-T6 — Unmount antes de bootstrap concluir não registra polling.
describe("R29-T6 — unmount antes do bootstrap terminar não registra polling", () => {
  it("escutarDispositivos nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const mock = makeDispositivosPollingMock();
    const bootstrapDeferred = createDeferred();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, fetchProdutos: () => bootstrapDeferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    bootstrapDeferred.resolve([]);
    await flush();

    expect(mock.spy).not.toHaveBeenCalled();
  });
});

// R29-T7 — Bootstrap pendente resolvido após unmount não cria intervalo.
describe("R29-T7 — bootstrap pendente resolvido após unmount não cria intervalo", () => {
  it("nenhum setInterval(…, 30000) é criado mesmo após a resolução tardia do bootstrap", async () => {
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const mock = makeDispositivosPollingMock();
    const bootstrapDeferred = createDeferred();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, fetchProdutos: () => bootstrapDeferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    bootstrapDeferred.resolve([]);
    await flush();

    const chamadasDispositivos = setIntervalSpy.mock.calls.filter((args) => args[1] === 30000);
    expect(chamadasDispositivos.length).toBe(0);
    setIntervalSpy.mockRestore();
  });
});

// R29-T8 — Remount rápido não duplica intervalos órfãos.
describe("R29-T8 — remount rápido com bootstrap anterior ainda pendente", () => {
  it("apenas a montagem nova registra o polling; a antiga não registra nem cria intervalo órfão", async () => {
    const mock1 = makeDispositivosPollingMock();
    const bootstrapDeferred = createDeferred();

    let effectFn = buildEffect({ escutarDispositivos: mock1.spy, fetchProdutos: () => bootstrapDeferred.promise });
    montar(effectFn);
    await flush(5);
    desmontar();

    const mock2 = makeDispositivosPollingMock();
    effectFn = buildEffect({ escutarDispositivos: mock2.spy, setDispositivos: vi.fn() });
    montar(effectFn);
    await flush();

    bootstrapDeferred.resolve([]);
    await flush();

    expect(mock1.spy).not.toHaveBeenCalled();
    expect(mock2.spy).toHaveBeenCalledTimes(1);
  });
});

// R29-T9 — Cleanup executado duas vezes não cria novo timer nem reativa polling.
describe("R29-T9 — cleanup executado duas vezes é idempotente", () => {
  it("chamar o cleanup do bootstrap duas vezes não cria novo setInterval nem lança erro", async () => {
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: vi.fn() });

    const cleanup = effectFn();
    await flush();
    expect(mock.spy).toHaveBeenCalledTimes(1);

    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    expect(() => { cleanup(); cleanup(); }).not.toThrow();
    expect(setIntervalSpy).not.toHaveBeenCalled();
    setIntervalSpy.mockRestore();
  });
});

// R29-T10 — Fetch pendente resolve após cleanup e flag vivo impede callback.
describe("R29-T10 — fetch pendente resolve após cleanup", () => {
  it("a resolução tardia do fetch (após unmount) não entrega dados ao estado", async () => {
    const setDispositivosRef = vi.fn();
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: setDispositivosRef });

    montar(effectFn);
    await flush();
    expect(mock.fetchCalls.length).toBe(1);
    // Descarta a chamada da carga inicial não-realtime (linha 847 do
    // App.jsx: `setDispositivos(await fetchDispositivos())`, fora do
    // escopo deste teste) para isolar apenas a entrega via polling.
    setDispositivosRef.mockClear();

    desmontar();
    mock.fetchCalls[0].resolve(["disp-tardio"]);
    await flush();

    expect(setDispositivosRef).not.toHaveBeenCalled();
  });
});

// R29-T11 — Falha do fetch inicial não provoca callback indevido.
describe("R29-T11 — falha do fetch inicial não provoca callback indevido", () => {
  it("rejeição do primeiro reload é absorvida pelo catch, sem chamar o setter", async () => {
    const setDispositivosRef = vi.fn();
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: setDispositivosRef });

    montar(effectFn);
    await flush();
    expect(mock.fetchCalls.length).toBe(1);
    setDispositivosRef.mockClear();

    mock.fetchCalls[0].reject(new Error("falha simulada inicial"));
    await flush();

    expect(setDispositivosRef).not.toHaveBeenCalled();
  });
});

// R29-T12 — Falha em tick posterior não provoca callback indevido.
describe("R29-T12 — falha em tick posterior não provoca callback indevido", () => {
  it("rejeição de um reload tardio (após o primeiro tick) é absorvida sem chamar o setter", async () => {
    const setDispositivosRef = vi.fn();
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: setDispositivosRef });

    montar(effectFn);
    await flush();
    mock.fetchCalls[0].resolve(["disp-1"]);
    await flush();
    setDispositivosRef.mockClear();

    await tick(30000);
    expect(mock.fetchCalls.length).toBe(2);
    mock.fetchCalls[1].reject(new Error("falha simulada tick"));
    await flush();

    expect(setDispositivosRef).not.toHaveBeenCalled();
  });
});

// R29-T13 — Callback normal recebe o argumento original.
describe("R29-T13 — callback normal recebe o argumento original", () => {
  it("os dados resolvidos pelo fetch chegam intactos ao setter original", async () => {
    const setDispositivosRef = vi.fn();
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: setDispositivosRef });

    montar(effectFn);
    await flush();
    const dados = [{ id: "device-1" }];
    mock.fetchCalls[0].resolve(dados);
    await flush();

    expect(setDispositivosRef).toHaveBeenCalledWith(dados);
  });
});

// R29-T14 — Intervalo permanece exatamente 30000ms.
describe("R29-T14 — intervalo permanece exatamente 30000ms", () => {
  it("nenhum tick ocorre em 29999ms, mas ocorre em 30000ms", async () => {
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: vi.fn() });

    montar(effectFn);
    await flush();
    expect(mock.fetchCalls.length).toBe(1);

    await tick(29999);
    expect(mock.fetchCalls.length).toBe(1);

    await tick(1);
    expect(mock.fetchCalls.length).toBe(2);
  });
});

// R29-T15 — escutarDispositivos é registrado uma vez por mount válido.
describe("R29-T15 — escutarDispositivos é registrado uma vez por mount válido", () => {
  it("rerenders sem remount não causam resubscribe", async () => {
    const mock = makeDispositivosPollingMock();
    const effectFn = buildEffect({ escutarDispositivos: mock.spy, setDispositivos: vi.fn() });

    montar(effectFn);
    await flush();
    expect(mock.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(mock.spy).toHaveBeenCalledTimes(1);
  });
});

// R29-T16 — VersoesAdmin permanece fora do escopo e intacto.
describe("R29-T16 — VersoesAdmin permanece fora do escopo e intacto", () => {
  it("a chamada escutarDispositivos de VersoesAdmin (App.jsx:15420) não pertence ao bootstrap e permanece sem guarda", () => {
    expect(SOURCE).toContain(VERSOES_ADMIN_MARKER);
    expect(EFFECT_SRC).not.toContain(VERSOES_ADMIN_MARKER);
  });
});

// R29-T17 — Guard R21 preservado.
describe("R29-T17 — guard de Acessos (R21) preservado", () => {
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

// R29-T18 — Guards R23 preservados.
describe("R29-T18 — guardas de Produtos/Usuários/Pedidos (R23) preservadas", () => {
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

// R29-T19 — Guards R24 preservados.
describe("R29-T19 — guardas de Formas de Pagamento/Caixa (R24) preservadas", () => {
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

// R29-T20 — Guards R25 preservados.
describe("R29-T20 — guarda dupla de Categorias/Lojas (R25) preservada", () => {
  it("nenhum registro tardio de Categorias ou Lojas após cleanup pré-bootstrap", async () => {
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

// R29-T21 — Guards R27 preservados.
describe("R29-T21 — guardas de Promoções/Grupos de Opções/Opções (R27) preservadas", () => {
  it("nenhum registro tardio das três após cleanup pré-bootstrap", async () => {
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

// R29-T22 — 32 chamadas Realtime não recebem guard indevido neste gate.
describe("R29-T22 — chamadas fora do escopo R29 não recebem guarda indevida", () => {
  it("escutarCargos e escutarClientes (ambos protegidos por Guard A+B desde R59/R60); escutarComandas/escutarAssinaturas já possuem proteção dupla de lifecycle (R31/R32) e são verificadas aqui quanto à chamada normal", async () => {
    expect(EFFECT_SRC).toContain(GUARDED_CARGOS_MARKER);
    expect(EFFECT_SRC).toContain(GUARDED_CLIENTES_MARKER);
    const cargosSpy = vi.fn(() => () => {});
    const clientesSpy = vi.fn(() => () => {});
    const comandasSpy = vi.fn(() => () => {});
    const assinaturasSpy = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarCargos: cargosSpy,
      escutarClientes: clientesSpy,
      escutarComandas: comandasSpy,
      escutarAssinaturas: assinaturasSpy,
    });
    montar(effectFn);
    await flush();
    expect(cargosSpy).toHaveBeenCalledTimes(1);
    expect(clientesSpy).toHaveBeenCalledTimes(1);
    expect(comandasSpy).toHaveBeenCalledTimes(1);
    expect(assinaturasSpy).toHaveBeenCalledTimes(1);
  });
});

// R29-T23 — Ordem do bootstrap preservada.
describe("R29-T23 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("Clientes, Dispositivos, Comandas e Assinaturas nessa ordem", async () => {
    const order = [];
    const mock = makeDispositivosPollingMock();
    mock.spy.mockImplementation((onMudanca) => {
      order.push("dispositivos");
      let vivo = true;
      const reload = async () => { try { const d = await mock.fetchCalls[0]?.promise; if (vivo) onMudanca(d); } catch { /* ordem de registro é o único interesse deste teste */ } };
      const iv = setInterval(reload, 30000);
      return () => { vivo = false; clearInterval(iv); };
    });
    const effectFn = buildEffect({
      escutarClientes: () => { order.push("clientes"); return () => {}; },
      escutarDispositivos: mock.spy,
      escutarComandas: () => { order.push("comandas"); return () => {}; },
      escutarAssinaturas: () => { order.push("assinaturas"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual(["clientes", "dispositivos", "comandas", "assinaturas"]);
  });
});

// R29-T24 — Nenhum teste marcado skip/todo.
describe("R29-T24 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});

// R29-T25 — Extração AST usa o código real atual.
describe("R29-T25 — extração AST corresponde ao código real", () => {
  it("exatamente um useEffect de bootstrap foi extraído e contém os marcadores R29 literalmente", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(MISSING_MARKER).toBeUndefined();
  });
});
