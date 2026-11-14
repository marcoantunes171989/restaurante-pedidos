// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R21 — Testes permanentes do lifecycle de acessos
// Realtime (bootstrap em src/App.jsx + escutarAcessos em
// src/lib/supabase.js), reproduzindo e fechando os defeitos D1–D6
// identificados no R20 (AST dinâmico sobre código literal real):
//
//   D1/D2 — listener de acessos criado/duplicado após unmount.
//   D3/D4 — reload em voo entrega onMudanca depois do unsubscribe.
//   D5/D6 — cleanup não idempotente.
//
// Escopo estrito: APENAS o ciclo de acessos (useEffect de bootstrap
// em App.jsx — a assinatura `escutarAcessos(handleAcessosRemoto)` —
// e a função `escutarAcessos` em supabase.js). As demais ~43
// assinaturas do mesmo useEffect NÃO são corrigidas nem teriam, por
// este arquivo, qualquer garantia de lifecycle — apenas verificamos
// que continuam sendo criadas normalmente no caminho feliz (não
// foram quebradas por efeito colateral).
//
// PARTE 1 — bootstrap (App.jsx):
//   O useEffect de bootstrap é uma closure interna do componente App
//   (não exportada) com ~80 dependências livres (fetch*/escutar*/
//   set* e outras). Para exercitar o CÓDIGO REAL sem reimplementá-lo
//   manualmente nem importar App.jsx como módulo (o que inicializaria
//   toda a árvore React e serviços):
//     1. Lê src/App.jsx como texto.
//     2. Localiza via @babel/parser o nó `useEffect(() => {...}, [])`
//        cujo corpo contém a guarda `acessosCancelado` introduzida no
//        R21 — marcador específico que faz a extração FALHAR
//        explicitamente (erro no topo do arquivo) se esse useEffect
//        for removido/renomeado/refatorado de forma incompatível, em
//        vez de silenciosamente testar o useEffect errado ou nada.
//     3. Extrai o literal de origem do callback e o executa via
//        `new Function` + `with(scope)`, onde `scope` é um Proxy que:
//          - intercepta TODO identificador livre (`has` sempre true);
//          - devolve o valor real para globais conhecidos (console,
//            Promise, setTimeout, sessionStorage, ...);
//          - devolve stubs previsíveis por convenção de nome
//            (fetch* → async () => [], escutar* → retorna unsubscribe
//            no-op, set* → no-op) quando não houver override explícito
//            do teste.
//     Nenhuma cópia manual do algoritmo do efeito é mantida aqui.
//
// PARTE 2 — escutarAcessos (supabase.js):
//   Função exportada, testada diretamente com o client
//   @supabase/supabase-js mockado (mesmo padrão de
//   tests/lib/fetch-usuarios.test.js) — sem rede real.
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
// PARTE 1 — extração AST do useEffect de bootstrap (App.jsx)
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
    `O R21 introduziu essa guarda no useEffect de bootstrap/Realtime — se ela foi removida ou ` +
    `renomeada, este teste precisa ser revisado (não deve ser ignorado).`
  );
}

const EFFECT_SRC = SOURCE.slice(EFFECT_MATCHES[0].start, EFFECT_MATCHES[0].end);

if (!EFFECT_SRC.includes("escutarAcessos(handleAcessosRemoto)")) {
  throw new Error(
    'Extração literal falhou: o callsite "escutarAcessos(handleAcessosRemoto)" não foi encontrado ' +
    "dentro do useEffect extraído — a assinatura real de acessos pode ter sido alterada."
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído. `has` sempre true faz o `with` tratar
// TODO nome não declarado localmente como pertencente a este objeto —
// isso é o que permite executar a função sem enumerar manualmente as
// ~80 dependências livres do efeito.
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
  effectFnRef.current = effectFn;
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

function makeEscutarAcessosSpy() {
  const unsub = vi.fn();
  const spy = vi.fn(() => unsub);
  return { spy, unsub };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado é único e contém a assinatura de acessos", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain("escutarAcessos(handleAcessosRemoto)");
    expect(EFFECT_SRC).toContain("acessosCancelado = true");
  });
});

describe("T11A — mount", () => {
  it("cria exatamente uma assinatura de acessos ao montar", async () => {
    const { spy } = makeEscutarAcessosSpy();
    const effectFn = buildEffect({ escutarAcessos: spy });
    montar(effectFn);
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(expect.any(Function));
  });
});

describe("T11B — cleanup", () => {
  it("unmount chama o unsubscribe de acessos exatamente uma vez", async () => {
    const { spy, unsub } = makeEscutarAcessosSpy();
    const effectFn = buildEffect({ escutarAcessos: spy });
    montar(effectFn);
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(unsub).not.toHaveBeenCalled();
    desmontar();
    expect(unsub).toHaveBeenCalledTimes(1);
  });
});

describe("T11C — remount", () => {
  it("sem assinatura de acessos órfã ou duplicada entre ciclos de mount/unmount", async () => {
    const unsubs = [];
    const spy = vi.fn(() => {
      const u = vi.fn();
      unsubs.push(u);
      return u;
    });

    let effectFn = buildEffect({ escutarAcessos: spy });
    montar(effectFn);
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    desmontar();
    expect(unsubs[0]).toHaveBeenCalledTimes(1);

    effectFn = buildEffect({ escutarAcessos: spy });
    montar(effectFn);
    await flush();
    expect(spy).toHaveBeenCalledTimes(2);
    desmontar();
    expect(unsubs[1]).toHaveBeenCalledTimes(1);

    for (const u of unsubs) expect(u).toHaveBeenCalledTimes(1);
  });
});

describe("T11D — promise pendente", () => {
  it("unmount antes do bootstrap resolver não cria assinatura tardia de acessos", async () => {
    const deferred = createDeferred();
    const spy = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarAcessos: spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(spy).not.toHaveBeenCalled();
  });
});

describe("T11F — dependências", () => {
  it("múltiplos renders do componente (sem remount) não causam resubscribe de acessos", async () => {
    const spy = vi.fn(() => () => {});
    const effectFn = buildEffect({ escutarAcessos: spy });
    montar(effectFn);
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("Cobertura adicional — bootstrap (App.jsx)", () => {
  it("falha do fetch inicial: cai no catch, não cria assinatura de acessos, não lança", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const spy = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarAcessos: spy,
      fetchProdutos: async () => { throw new Error("falha simulada de rede"); },
    });

    expect(() => montar(effectFn)).not.toThrow();
    await flush();

    expect(spy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("ordem de inicialização: escutarAcessos só é chamado depois do fetch inicial de acessos resolver", async () => {
    const order = [];
    const effectFn = buildEffect({
      fetchAcessos: async () => { order.push("fetchAcessos"); return []; },
      escutarAcessos: () => { order.push("escutarAcessos"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual(["fetchAcessos", "escutarAcessos"]);
  });

  it("preservação de outros listeners: produtos, usuários e pedidos continuam sendo assinados normalmente", async () => {
    const produtosSpy = vi.fn(() => () => {});
    const usuariosSpy = vi.fn(() => () => {});
    const pedidosSpy = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarProdutos: produtosSpy,
      escutarUsuarios: usuariosSpy,
      escutarPedidos: pedidosSpy,
    });
    montar(effectFn);
    await flush();
    expect(produtosSpy).toHaveBeenCalledTimes(1);
    expect(usuariosSpy).toHaveBeenCalledTimes(1);
    expect(pedidosSpy).toHaveBeenCalledTimes(1);
  });
});

// ────────────────────────────────────────────────────────────
// PARTE 2 — escutarAcessos real (src/lib/supabase.js)
// ────────────────────────────────────────────────────────────

const mock = vi.hoisted(() => ({ from: null, channel: null, removeChannel: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
    from: (...args) => mock.from(...args),
    channel: (...args) => mock.channel(...args),
    removeChannel: (...args) => mock.removeChannel(...args),
  }),
}));

const { escutarAcessos } = await import("../src/lib/supabase.js");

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

function selectOrderDeferido() {
  const deferred = createDeferred();
  const from = vi.fn(() => ({
    select: () => ({
      order: () => deferred.promise,
    }),
  }));
  return { from, deferred };
}

function selectOrderResolvido(data) {
  return vi.fn(() => ({
    select: () => ({
      order: async () => ({ data, error: null }),
    }),
  }));
}

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mock.from = vi.fn();
});

describe("T11E — callback obsoleto (escutarAcessos / supabase.js)", () => {
  it("reload disparado pela assinatura (status SUBSCRIBED) não entrega onMudanca se o cleanup já rodou", async () => {
    const onMudanca = vi.fn();
    const { from, deferred } = selectOrderDeferido();
    mock.from = from;

    const cleanup = escutarAcessos(onMudanca);
    const canal = mock.channel.mock.results[0].value;

    canal._subscribeCb("SUBSCRIBED"); // dispara reload(), que fica pendente em `deferred`
    cleanup(); // unmount/unsubscribe ANTES do reload resolver

    deferred.resolve({ data: [{ id: 1, rotulo: "x", descricao: "", tipo: "t", ativo: true }], error: null });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });

  it("reload disparado por um evento postgres_changes (INSERT/UPDATE/DELETE) em voo também é suprimido após cleanup", async () => {
    const onMudanca = vi.fn();
    const { from, deferred } = selectOrderDeferido();
    mock.from = from;

    const cleanup = escutarAcessos(onMudanca);
    const canal = mock.channel.mock.results[0].value;

    expect(canal._reloadHandlers.length).toBeGreaterThanOrEqual(3);
    canal._reloadHandlers[0](); // simula evento remoto (reload pendente)
    cleanup();

    deferred.resolve({ data: [], error: null });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(onMudanca).not.toHaveBeenCalled();
  });
});

describe("Cleanup repetido (idempotência)", () => {
  it("chamar o unsubscribe várias vezes só remove o canal uma vez", () => {
    const cleanup = escutarAcessos(vi.fn());
    cleanup();
    cleanup();
    cleanup();
    expect(mock.removeChannel).toHaveBeenCalledTimes(1);
  });
});

describe("Falha da assinatura", () => {
  it("status diferente de SUBSCRIBED não dispara reload", () => {
    const onMudanca = vi.fn();
    const cleanup = escutarAcessos(onMudanca);
    const canal = mock.channel.mock.results[0].value;

    canal._subscribeCb("CHANNEL_ERROR");

    expect(mock.from).not.toHaveBeenCalled();
    expect(onMudanca).not.toHaveBeenCalled();
    cleanup();
  });
});

describe("Caminho feliz — contrato público preservado", () => {
  it("SUBSCRIBED com dados resolvidos entrega onMudanca com o mapeamento esperado", async () => {
    const onMudanca = vi.fn();
    mock.from = selectOrderResolvido([{ id: 9, rotulo: "Admin", descricao: "d", tipo: "t", ativo: true }]);

    const cleanup = escutarAcessos(onMudanca);
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca).toHaveBeenCalledWith([{ id: 9, label: "Admin", desc: "d", type: "t", active: true }]);
    cleanup();
  });
});
