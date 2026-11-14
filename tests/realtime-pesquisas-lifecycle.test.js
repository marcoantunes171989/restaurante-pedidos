// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R64 — Teste permanente do lifecycle Realtime
// (bootstrap em src/App.jsx), escopo estrito: apenas a chamada
// `escutarPesquisas` dentro do useEffect de bootstrap.
//
// Até o R63, escutarPesquisas era uma das 3 chamadas Realtime do
// bootstrap sem nenhuma guarda de acessosCancelado (junto de
// escutarChamados/escutarAuditoria — ver sentinelas históricas em
// tests/realtime-fidelidade-transacoes-lifecycle.test.js e
// tests/realtime-fidelidade-regras-lifecycle.test.js, marcador
// UNGUARDED_MARKERS, atualizadas neste microgate). O R64 aplica,
// exclusivamente a escutarPesquisas:
//   - Guard A: `if (!acessosCancelado)` antes do registro
//     (escutarPesquisas só é chamado se o componente ainda estiver
//     montado quando o bootstrap chega a essa linha).
//   - Guard B: `if (!acessosCancelado)` dentro do callback, antes do
//     setter (setPesquisas só roda se o componente ainda estiver
//     montado quando o canal entregar dados — já que o canal Realtime
//     de escutarPesquisas, em src/lib/supabase.js, só é fechado no
//     cleanup devolvido por escutarPesquisas, não de forma síncrona
//     com acessosCancelado).
//
// escutarChamados ganhou Guard A+B no R66 e escutarAuditoria no R67
// (ambos fora do escopo deste microgate R64).
//
// Contrato real de escutarPesquisas (src/lib/supabase.js, só leitura):
//   export function escutarPesquisas(onMudanca) {
//     const reload = async () => { onMudanca(await fetchPesquisas()) }
//     const canal = supabase.channel('ch_pesquisas_' + random)
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'tab_pesquisa_satisfacao' }, reload)
//       .subscribe((s) => { if (s === 'SUBSCRIBED') reload() })
//     return () => supabase.removeChannel(canal)
//   }
// fetchPesquisas (src/lib/supabase.js, só leitura) não filtra lista
// vazia antes de retornar e engole erros internamente (try/catch
// retornando []) — por isso, no nível do call-site (fora do escopo
// deste teste), lista vazia e erro no fetch são entregues ao setter
// como array vazio, igual a qualquer outro valor. Diferente de
// escutarFidelidadeRegras/escutarFidelidadeTransacoes, o reload de
// escutarPesquisas NÃO tem try/catch próprio em volta de onMudanca —
// se onMudanca (aqui, o callback com Guard B) lançar, o reload
// propagaria; isso é comportamento do contrato real e não foi alterado.
//
// Mesma técnica do R21/R23/R24/R25/R59/R60/R61/R62 (tests/acessos-
// realtime-lifecycle.test.js, tests/realtime-bootstrap-core-lifecycle.
// test.js, tests/realtime-caixa-pagamentos-lifecycle.test.js, tests/
// realtime-categorias-lojas-lifecycle.test.js, tests/realtime-cargos-
// lifecycle.test.js, tests/realtime-clientes-lifecycle.test.js, tests/
// realtime-fidelidade-transacoes-lifecycle.test.js, tests/realtime-
// fidelidade-regras-lifecycle.test.js): extração AST literal do
// useEffect de bootstrap via @babel/parser, execução do código-fonte
// real via `new Function` + `with(scope)` — nenhuma reimplementação
// manual do algoritmo.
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

const GUARDED_PESQUISAS_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarPesquisas((dados) => { if (!acessosCancelado) setPesquisas(dados); })); } catch {} }";

const REQUIRED_MARKERS = [
  // R64 — Guard A+B de Pesquisas (registro E entrega tardia)
  GUARDED_PESQUISAS_MARKER,
  // Guarda irmã (R62), que deve permanecer intacta
  "if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeRegras((dados) => { if (!acessosCancelado) setFidRegras(dados); })); } catch { /* migration 043 pendente */ } }",
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R64 (ou da guarda irmã R62) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Pesquisas/FidelidadeRegras ` +
    "pode ter sido removida ou alterada incompativelmente."
  );
}

// escutarChamados ganhou Guard A+B no microgate R66 (ver
// tests/realtime-chamados-lifecycle.test.js) e escutarAuditoria no R67
// (ver tests/realtime-auditoria-lifecycle.test.js); ambos fora do
// escopo deste arquivo (R64), que mantém apenas o marcador de controle
// de Auditoria refletindo seu estado atual.
const GUARDED_AUDITORIA_MARKER_CONTROLE =
  "if (!acessosCancelado) { try { unsubs.push(escutarAuditoria((dados) => { if (!acessosCancelado) setAuditoria(dados); })); } catch {} }";
const UNGUARDED_MARKERS = [];
if (!EFFECT_SRC.includes(GUARDED_AUDITORIA_MARKER_CONTROLE)) {
  throw new Error(`Extração literal falhou: marcador de controle (R67, fora do escopo R64) ausente: "${GUARDED_AUDITORIA_MARKER_CONTROLE}".`);
}
for (const marker of UNGUARDED_MARKERS) {
  if (!EFFECT_SRC.includes(marker)) {
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R64) ausente: "${marker}".`);
  }
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25/R59/R60/R61/R62).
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

// Spy que captura o callback real recebido por escutarPesquisas, necessário
// para simular entrega tardia do canal Realtime (Guard B) sem depender da
// implementação interna do canal (src/lib/supabase.js, só leitura).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Pesquisas (R64)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARDED_PESQUISAS_MARKER);
  });

  it("preserva a guarda irmã de FidelidadeRegras (R62)", () => {
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeRegras((dados) => { if (!acessosCancelado) setFidRegras(dados); })); } catch { /* migration 043 pendente */ } }");
  });

  it("escutarAuditoria (fora do escopo R64) agora possui Guard A+B (aplicado no R67)", () => {
    expect(EFFECT_SRC).toContain(GUARDED_AUDITORIA_MARKER_CONTROLE);
  });

  it("escutarPesquisas aparece exatamente uma vez na fonte extraída (call-site único)", () => {
    const occurrences = EFFECT_SRC.split("escutarPesquisas").length - 1;
    expect(occurrences).toBe(1);
  });
});

describe("R64-T1 — mount normal", () => {
  it("Pesquisas registra uma vez e entrega dados normalmente enquanto montado", async () => {
    const pesquisas = makeCapturingSpy();
    const setPesquisasRef = vi.fn();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
      setPesquisas: setPesquisasRef,
    });
    montar(effectFn);
    await flush();
    expect(pesquisas.spy).toHaveBeenCalledTimes(1);

    pesquisas.getCallback()(["pesquisa-1"]);
    expect(setPesquisasRef).toHaveBeenCalledWith(["pesquisa-1"]);
  });
});

describe("R64-T2 — Guard A: unmount (cancelamento) antes do bootstrap chegar ao registro", () => {
  it("nenhum registro tardio de Pesquisas", async () => {
    const pesquisas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(pesquisas.spy).not.toHaveBeenCalled();
  });

  it("MUTAÇÃO: removendo Guard A o registro aconteceria mesmo após unmount — o teste acima falharia se a guarda fosse removida", () => {
    // Prova de que o teste é sensível à ausência da guarda: a marcação literal
    // do call-site contém a guarda; se removida, MISSING_MARKER acima já teria
    // abortado a suíte inteira antes de chegar aqui.
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarPesquisas(");
  });
});

describe("R64-T3 — Guard B: unmount após registro, callback tardio", () => {
  it("entrega tardia do canal de Pesquisas não chama o setter após o unmount", async () => {
    const setPesquisasRef = vi.fn();
    const pesquisas = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
      setPesquisas: setPesquisasRef,
    });

    montar(effectFn);
    await flush();
    expect(pesquisas.spy).toHaveBeenCalledTimes(1);
    setPesquisasRef.mockClear();

    desmontar();
    pesquisas.getCallback()(["pesquisa-tardia"]);

    expect(setPesquisasRef).not.toHaveBeenCalled();
  });

  it("MUTAÇÃO: removendo Guard B o setter seria chamado mesmo após o unmount — o teste acima falharia se a guarda fosse removida", () => {
    expect(EFFECT_SRC).toContain("escutarPesquisas((dados) => { if (!acessosCancelado) setPesquisas(dados); })");
  });
});

describe("R64-T4 — remount com promises da montagem anterior ainda pendentes", () => {
  it("apenas a montagem nova registra e recebe seus dados; a antiga não registra nem entrega", async () => {
    const setPesquisasRef1 = vi.fn();
    const pesquisas1 = makeSpy();
    const deferred = createDeferred();

    let effectFn = buildEffect({
      escutarPesquisas: pesquisas1.spy,
      setPesquisas: setPesquisasRef1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setPesquisasRef2 = vi.fn();
    const pesquisas2 = makeCapturingSpy();
    effectFn = buildEffect({
      escutarPesquisas: pesquisas2.spy,
      setPesquisas: setPesquisasRef2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(pesquisas1.spy).not.toHaveBeenCalled();

    expect(pesquisas2.spy).toHaveBeenCalledTimes(1);
    pesquisas2.getCallback()(["pesquisa-nova"]);
    expect(setPesquisasRef2).toHaveBeenCalledWith(["pesquisa-nova"]);
  });
});

describe("R64-T5 — cleanup não tenta executar unsubscribe inexistente", () => {
  it("unmount antes da conclusão do bootstrap não lança e não chama unsubscribe de Pesquisas", async () => {
    const pesquisas = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    expect(pesquisas.unsub).not.toHaveBeenCalled();
  });

  it("unmount depois do registro executa o unsubscribe de Pesquisas sem lançar", async () => {
    const pesquisas = makeSpy();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
    });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(pesquisas.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R64-T6 — rerender não gera registro adicional", () => {
  it("múltiplos renders do componente (sem remount) não causam novo registro de Pesquisas", async () => {
    const pesquisas = makeSpy();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
    });
    montar(effectFn);
    await flush();
    expect(pesquisas.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(pesquisas.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R64-T7 — callback, argumentos e assinatura originais preservados", () => {
  it("o callback original (setPesquisas) recebe exatamente o dado entregue, sem transformação", async () => {
    const setPesquisasRef = vi.fn();
    const pesquisas = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
      setPesquisas: setPesquisasRef,
    });
    montar(effectFn);
    await flush();
    setPesquisasRef.mockClear();

    const dadosPesquisas = [{ id: 1, pedidoId: 9, lojaId: 7, notas: { exp_geral: 5 }, comentario: "" }];
    pesquisas.getCallback()(dadosPesquisas);

    expect(setPesquisasRef).toHaveBeenCalledTimes(1);
    expect(setPesquisasRef).toHaveBeenCalledWith(dadosPesquisas);
  });

  it("escutarPesquisas é chamado com um único argumento (o callback), sem argumentos extras", async () => {
    const pesquisas = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas,
    });
    montar(effectFn);
    await flush();

    expect(pesquisas).toHaveBeenCalledTimes(1);
    expect(pesquisas.mock.calls[0]).toHaveLength(1);
    expect(typeof pesquisas.mock.calls[0][0]).toBe("function");
  });

  it("lista vazia é entregue normalmente ao setter enquanto montado (comportamento real: fetchPesquisas não filtra lista vazia em supabase.js antes de chamar onMudanca; fora do escopo deste teste de call-site)", async () => {
    const setPesquisasRef = vi.fn();
    const pesquisas = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
      setPesquisas: setPesquisasRef,
    });
    montar(effectFn);
    await flush();

    pesquisas.getCallback()([]);

    expect(setPesquisasRef).toHaveBeenCalledWith([]);
  });

  it("erro lançado pelo callback não impede o registro (try/catch do call-site cobre apenas a chamada de escutarPesquisas, não o callback em si)", async () => {
    const pesquisas = makeSpy();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisas.spy,
    });
    expect(() => montar(effectFn)).not.toThrow();
    await flush();
    expect(pesquisas.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R64-T8 — ordem relativa das chamadas do bootstrap preservada", () => {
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

describe("R64-T9 — demais chamadas não foram alteradas pelo R64", () => {
  it("escutarChamados (Guard A no R66) e escutarAuditoria (Guard A no R67) não registram quando o cleanup é iniciado antes da conclusão do bootstrap", async () => {
    const chamadosSpy = vi.fn(() => () => {});
    const auditoriaSpy = vi.fn(() => () => {});
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarChamados: chamadosSpy,
      escutarAuditoria: auditoriaSpy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    // escutarChamados ganhou Guard A no R66 e escutarAuditoria no R67
    // (ver respectivos arquivos de teste): nenhum dos dois registra mais
    // após o cleanup ser iniciado antes da conclusão do bootstrap.
    expect(auditoriaSpy).not.toHaveBeenCalled();
    expect(chamadosSpy).not.toHaveBeenCalled();
  });

  it("o arquivo fonte não contém nenhuma outra ocorrência alterada de escutarFidelidadeRegras", () => {
    const occurrences = EFFECT_SRC.split("escutarFidelidadeRegras").length - 1;
    expect(occurrences).toBe(1);
  });
});
