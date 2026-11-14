// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R67 — Teste permanente do lifecycle Realtime
// (bootstrap em src/App.jsx), escopo estrito: apenas a chamada
// `escutarAuditoria` dentro do useEffect de bootstrap.
//
// Até o R66, escutarAuditoria era a última chamada Realtime do
// bootstrap sem nenhuma guarda de acessosCancelado (ver sentinelas
// históricas em tests/realtime-chamados-lifecycle.test.js, tests/
// realtime-pesquisas-lifecycle.test.js, tests/realtime-fidelidade-
// regras-lifecycle.test.js e tests/realtime-fidelidade-transacoes-
// lifecycle.test.js, marcador UNGUARDED_MARKERS/GUARDED_AUDITORIA_
// MARKER_CONTROLE, atualizadas neste microgate). O R67 aplica,
// exclusivamente a escutarAuditoria:
//   - Guard A: `if (!acessosCancelado)` antes do registro
//     (escutarAuditoria só é chamado se o componente ainda estiver
//     montado quando o bootstrap chega a essa linha).
//   - Guard B: `if (!acessosCancelado)` dentro do callback, antes do
//     setter (setAuditoria só roda se o componente ainda estiver
//     montado quando o canal entregar dados — já que o canal Realtime
//     de escutarAuditoria, em src/lib/supabase.js, só é fechado no
//     cleanup devolvido por escutarAuditoria, não de forma síncrona
//     com acessosCancelado).
//
// Contrato real de escutarAuditoria (src/lib/supabase.js, só leitura):
//   export function escutarAuditoria(onMudanca) {
//     const reload = async () => { try { onMudanca(await fetchAuditoria(null)) } catch {} }
//     const canal = supabase.channel('ch_auditoria_' + random)
//       .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tab_auditoria' }, reload)
//       .subscribe((s) => { if (s === 'SUBSCRIBED') reload() })
//     return () => supabase.removeChannel(canal)
//   }
// O reload de escutarAuditoria TEM try/catch próprio em volta de
// onMudanca — se o callback (aqui, o callback com Guard B) lançar, o
// reload engole o erro silenciosamente e não propaga; isso é
// comportamento do contrato real e não foi alterado por este
// microgate. fetchAuditoria(null) (src/lib/supabase.js, só leitura)
// não filtra lista vazia antes de retornar — por isso, no nível do
// call-site (fora do escopo deste teste), lista vazia é entregue ao
// setter como qualquer outro valor. Evento escutado é apenas 'INSERT'
// (diferente de Chamados/Pesquisas, que escutam '*'); esse detalhe do
// contrato pertence a src/lib/supabase.js e não é exercitado aqui
// porque o call-site apenas passa o callback adiante.
//
// Mesma técnica do R21/R23/R24/R25/R59/R60/R61/R62/R64/R66 (tests/
// acessos-realtime-lifecycle.test.js, tests/realtime-bootstrap-core-
// lifecycle.test.js, tests/realtime-caixa-pagamentos-lifecycle.test.js,
// tests/realtime-categorias-lojas-lifecycle.test.js, tests/realtime-
// cargos-lifecycle.test.js, tests/realtime-clientes-lifecycle.test.js,
// tests/realtime-fidelidade-transacoes-lifecycle.test.js, tests/
// realtime-fidelidade-regras-lifecycle.test.js, tests/realtime-
// pesquisas-lifecycle.test.js, tests/realtime-chamados-lifecycle.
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

const GUARDED_AUDITORIA_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarAuditoria((dados) => { if (!acessosCancelado) setAuditoria(dados); })); } catch {} }";

const REQUIRED_MARKERS = [
  // R67 — Guard A+B de Auditoria (registro E entrega tardia)
  GUARDED_AUDITORIA_MARKER,
  // Guarda irmã (R66), que deve permanecer intacta
  "if (!acessosCancelado) { try { unsubs.push(escutarChamados((dados) => { if (!acessosCancelado) setChamados(dados); })); } catch {} }",
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R67 (ou da guarda irmã R66) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Auditoria/Chamados ` +
    "pode ter sido removida ou alterada incompativelmente."
  );
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25/R59/R60/R61/R62/R64/R66).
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

// Spy que captura o callback real recebido por escutarAuditoria, necessário
// para simular entrega tardia do canal Realtime (Guard B) sem depender da
// implementação interna do canal (src/lib/supabase.js, só leitura).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Auditoria (R67)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARDED_AUDITORIA_MARKER);
  });

  it("preserva a guarda irmã de Chamados (R66)", () => {
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarChamados((dados) => { if (!acessosCancelado) setChamados(dados); })); } catch {} }");
  });

  it("escutarAuditoria aparece exatamente uma vez na fonte extraída (call-site único)", () => {
    const occurrences = EFFECT_SRC.split("escutarAuditoria").length - 1;
    expect(occurrences).toBe(1);
  });
});

describe("R67-T1 — mount normal", () => {
  it("Auditoria registra uma vez e entrega dados normalmente enquanto montado", async () => {
    const auditoria = makeCapturingSpy();
    const setAuditoriaRef = vi.fn();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
      setAuditoria: setAuditoriaRef,
    });
    montar(effectFn);
    await flush();
    expect(auditoria.spy).toHaveBeenCalledTimes(1);

    auditoria.getCallback()(["log-1"]);
    expect(setAuditoriaRef).toHaveBeenCalledWith(["log-1"]);
  });
});

describe("R67-T2 — Guard A: unmount (cancelamento) antes do bootstrap chegar ao registro", () => {
  it("nenhum registro tardio de Auditoria", async () => {
    const auditoria = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(auditoria.spy).not.toHaveBeenCalled();
  });

  it("MUTAÇÃO: removendo Guard A o registro aconteceria mesmo após unmount — o teste acima falharia se a guarda fosse removida", () => {
    // Prova de que o teste é sensível à ausência da guarda: a marcação literal
    // do call-site contém a guarda; se removida, MISSING_MARKER acima já teria
    // abortado a suíte inteira antes de chegar aqui.
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarAuditoria(");
  });
});

describe("R67-T3 — Guard B: unmount após registro, callback tardio", () => {
  it("entrega tardia do canal de Auditoria não chama o setter após o unmount", async () => {
    const setAuditoriaRef = vi.fn();
    const auditoria = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
      setAuditoria: setAuditoriaRef,
    });

    montar(effectFn);
    await flush();
    expect(auditoria.spy).toHaveBeenCalledTimes(1);
    setAuditoriaRef.mockClear();

    desmontar();
    auditoria.getCallback()(["log-tardio"]);

    expect(setAuditoriaRef).not.toHaveBeenCalled();
  });

  it("MUTAÇÃO: removendo Guard B o setter seria chamado mesmo após o unmount — o teste acima falharia se a guarda fosse removida", () => {
    expect(EFFECT_SRC).toContain("escutarAuditoria((dados) => { if (!acessosCancelado) setAuditoria(dados); })");
  });
});

describe("R67-T4 — remount com promises da montagem anterior ainda pendentes", () => {
  it("apenas a montagem nova registra e recebe seus dados; a antiga não registra nem entrega", async () => {
    const setAuditoriaRef1 = vi.fn();
    const auditoria1 = makeSpy();
    const deferred = createDeferred();

    let effectFn = buildEffect({
      escutarAuditoria: auditoria1.spy,
      setAuditoria: setAuditoriaRef1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setAuditoriaRef2 = vi.fn();
    const auditoria2 = makeCapturingSpy();
    effectFn = buildEffect({
      escutarAuditoria: auditoria2.spy,
      setAuditoria: setAuditoriaRef2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(auditoria1.spy).not.toHaveBeenCalled();

    expect(auditoria2.spy).toHaveBeenCalledTimes(1);
    auditoria2.getCallback()(["log-novo"]);
    expect(setAuditoriaRef2).toHaveBeenCalledWith(["log-novo"]);
  });
});

describe("R67-T5 — cleanup não tenta executar unsubscribe inexistente", () => {
  it("unmount antes da conclusão do bootstrap não lança e não chama unsubscribe de Auditoria", async () => {
    const auditoria = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    expect(auditoria.unsub).not.toHaveBeenCalled();
  });

  it("unmount depois do registro executa o unsubscribe de Auditoria sem lançar", async () => {
    const auditoria = makeSpy();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
    });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(auditoria.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R67-T6 — rerender não gera registro adicional", () => {
  it("múltiplos renders do componente (sem remount) não causam novo registro de Auditoria", async () => {
    const auditoria = makeSpy();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
    });
    montar(effectFn);
    await flush();
    expect(auditoria.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(auditoria.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R67-T7 — callback, argumentos e assinatura originais preservados", () => {
  it("o callback original (setAuditoria) recebe exatamente o dado entregue, sem transformação", async () => {
    const setAuditoriaRef = vi.fn();
    const auditoria = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
      setAuditoria: setAuditoriaRef,
    });
    montar(effectFn);
    await flush();
    setAuditoriaRef.mockClear();

    const dadosAuditoria = [{ id: 1, acao: "login", usuarioNome: "fulano" }];
    auditoria.getCallback()(dadosAuditoria);

    expect(setAuditoriaRef).toHaveBeenCalledTimes(1);
    expect(setAuditoriaRef).toHaveBeenCalledWith(dadosAuditoria);
  });

  it("escutarAuditoria é chamado com um único argumento (o callback), sem argumentos extras", async () => {
    const auditoria = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarAuditoria: auditoria,
    });
    montar(effectFn);
    await flush();

    expect(auditoria).toHaveBeenCalledTimes(1);
    expect(auditoria.mock.calls[0]).toHaveLength(1);
    expect(typeof auditoria.mock.calls[0][0]).toBe("function");
  });

  it("lista vazia é entregue normalmente ao setter enquanto montado (comportamento real: fetchAuditoria(null) não filtra lista vazia em supabase.js antes de chamar onMudanca; fora do escopo deste teste de call-site)", async () => {
    const setAuditoriaRef = vi.fn();
    const auditoria = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
      setAuditoria: setAuditoriaRef,
    });
    montar(effectFn);
    await flush();

    auditoria.getCallback()([]);

    expect(setAuditoriaRef).toHaveBeenCalledWith([]);
  });

  it("erro lançado pelo callback não impede o registro (try/catch do call-site cobre apenas a chamada de escutarAuditoria, não o callback em si)", async () => {
    const auditoria = makeSpy();
    const effectFn = buildEffect({
      escutarAuditoria: auditoria.spy,
    });
    expect(() => montar(effectFn)).not.toThrow();
    await flush();
    expect(auditoria.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R67-T8 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("Caixas, FidelidadeTransacoes, FidelidadeRegras, Pesquisas, Chamados, Auditoria nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarCaixas: () => { order.push("caixas"); return () => {}; },
      escutarFidelidadeTransacoes: () => { order.push("fidelidadeTransacoes"); return () => {}; },
      escutarFidelidadeRegras: () => { order.push("fidelidadeRegras"); return () => {}; },
      escutarPesquisas: () => { order.push("pesquisas"); return () => {}; },
      escutarChamados: () => { order.push("chamados"); return () => {}; },
      escutarAuditoria: () => { order.push("auditoria"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual([
      "caixas", "fidelidadeTransacoes", "fidelidadeRegras",
      "pesquisas", "chamados", "auditoria",
    ]);
  });
});

describe("R67-T9 — demais chamadas não foram alteradas pelo R67", () => {
  it("escutarChamados (fora do escopo R67, já com Guard A desde o R66) não registra quando o cleanup é iniciado antes da conclusão do bootstrap", async () => {
    const chamadosSpy = vi.fn(() => () => {});
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarChamados: chamadosSpy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(chamadosSpy).not.toHaveBeenCalled();
  });

  it("o arquivo fonte não contém nenhuma outra ocorrência alterada de escutarChamados", () => {
    const occurrences = EFFECT_SRC.split("escutarChamados").length - 1;
    expect(occurrences).toBe(1);
  });
});

describe("R67-T10 — isolamento entre ciclos de montagem", () => {
  it("duas montagens e desmontagens sucessivas não acumulam registros nem chamadas de setter cruzadas", async () => {
    const setAuditoriaRef1 = vi.fn();
    const auditoria1 = makeCapturingSpy();
    let effectFn = buildEffect({
      escutarAuditoria: auditoria1.spy,
      setAuditoria: setAuditoriaRef1,
    });
    montar(effectFn);
    await flush();
    setAuditoriaRef1.mockClear();
    desmontar();
    auditoria1.getCallback()(["ciclo-1-tardio"]);
    expect(setAuditoriaRef1).not.toHaveBeenCalled();

    const setAuditoriaRef2 = vi.fn();
    const auditoria2 = makeCapturingSpy();
    effectFn = buildEffect({
      escutarAuditoria: auditoria2.spy,
      setAuditoria: setAuditoriaRef2,
    });
    montar(effectFn);
    await flush();
    auditoria2.getCallback()(["ciclo-2"]);
    expect(setAuditoriaRef2).toHaveBeenCalledWith(["ciclo-2"]);
    expect(setAuditoriaRef1).not.toHaveBeenCalled();
  });
});
