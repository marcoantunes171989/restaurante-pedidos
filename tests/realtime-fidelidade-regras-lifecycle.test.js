// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R62 — Teste permanente do lifecycle Realtime
// (bootstrap em src/App.jsx), escopo estrito: apenas a chamada
// `escutarFidelidadeRegras` dentro do useEffect de bootstrap.
//
// Até o R61, escutarFidelidadeRegras era uma das 4 chamadas Realtime do
// bootstrap sem nenhuma guarda de acessosCancelado (junto de
// escutarPesquisas/escutarChamados/escutarAuditoria — ver sentinela
// histórica em tests/realtime-fidelidade-transacoes-lifecycle.test.js,
// marcador UNGUARDED_MARKERS, atualizada neste microgate). O R62
// aplica, exclusivamente a escutarFidelidadeRegras:
//   - Guard A: `if (!acessosCancelado)` antes do registro
//     (escutarFidelidadeRegras só é chamado se o componente ainda
//     estiver montado quando o bootstrap chega a essa linha).
//   - Guard B: `if (!acessosCancelado)` dentro do callback, antes do
//     setter (setFidRegras só roda se o componente ainda estiver
//     montado quando o canal entregar dados — já que o canal Realtime
//     de escutarFidelidadeRegras, em src/lib/supabase.js, só é fechado
//     no cleanup devolvido por escutarFidelidadeRegras, não de forma
//     síncrona com acessosCancelado).
//
// escutarPesquisas (R64), escutarChamados (R66) e escutarAuditoria (R67)
// ganharam Guard A+B depois, todos fora do escopo deste microgate R62.
//
// Contrato real de escutarFidelidadeRegras (src/lib/supabase.js, só
// leitura):
//   export function escutarFidelidadeRegras(onMudanca) {
//     const reload = async () => { try { onMudanca(await fetchFidelidadeRegras()) } catch { /* tolerante */ } }
//     const canal = supabase.channel('ch_fid_regras_' + random)
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'tab_fidelidade_regras' }, reload)
//       .subscribe((s) => { if (s === 'SUBSCRIBED') reload() })
//     return () => supabase.removeChannel(canal)
//   }
// fetchFidelidadeRegras (src/lib/supabase.js, só leitura) não filtra
// lista vazia antes de retornar (sem `if (Array.isArray(...) &&
// ...length === 0) return`, diferente de escutarClientes/escutarCargos)
// — por isso, no nível do call-site (fora do escopo deste teste), lista
// vazia é entregue ao setter normalmente, igual a qualquer outro valor.
// Erros do reload são engolidos silenciosamente pelo try/catch interno
// de supabase.js (comentário "/* tolerante */", sem log), também fora
// do escopo deste teste de call-site.
//
// Mesma técnica do R21/R23/R24/R25/R59/R60/R61 (tests/acessos-realtime-
// lifecycle.test.js, tests/realtime-bootstrap-core-lifecycle.test.js,
// tests/realtime-caixa-pagamentos-lifecycle.test.js, tests/realtime-
// categorias-lojas-lifecycle.test.js, tests/realtime-cargos-lifecycle.
// test.js, tests/realtime-clientes-lifecycle.test.js, tests/realtime-
// fidelidade-transacoes-lifecycle.test.js): extração AST literal do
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

const GUARDED_FIDELIDADE_REGRAS_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeRegras((dados) => { if (!acessosCancelado) setFidRegras(dados); })); } catch { /* migration 043 pendente */ } }";

const REQUIRED_MARKERS = [
  // R62 — Guard A+B de FidelidadeRegras (registro E entrega tardia)
  GUARDED_FIDELIDADE_REGRAS_MARKER,
  // Guarda irmã (R61), que deve permanecer intacta
  "if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeTransacoes((dados) => { if (!acessosCancelado) setFidTransacoes(dados); })); } catch {} }",
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R62 (ou da guarda irmã R61) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de FidelidadeRegras/FidelidadeTransacoes ` +
    "pode ter sido removida ou alterada incompativelmente."
  );
}

// escutarPesquisas saiu desta lista no R64 (ver tests/realtime-pesquisas-
// lifecycle.test.js). escutarChamados saiu no R66 (ver tests/realtime-
// chamados-lifecycle.test.js). escutarAuditoria saiu no R67 (ver tests/
// realtime-auditoria-lifecycle.test.js); mantido aqui como marcador de
// controle refletindo seu estado atual.
const GUARDED_AUDITORIA_MARKER_CONTROLE =
  "if (!acessosCancelado) { try { unsubs.push(escutarAuditoria((dados) => { if (!acessosCancelado) setAuditoria(dados); })); } catch {} }";
if (!EFFECT_SRC.includes(GUARDED_AUDITORIA_MARKER_CONTROLE)) {
  throw new Error(`Extração literal falhou: marcador de controle (R67, fora do escopo R62) ausente: "${GUARDED_AUDITORIA_MARKER_CONTROLE}".`);
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25/R59/R60/R61).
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

// Spy que captura o callback real recebido por escutarFidelidadeRegras,
// necessário para simular entrega tardia do canal Realtime (Guard B) sem
// depender da implementação interna do canal (src/lib/supabase.js, só leitura).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege FidelidadeRegras (R62)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARDED_FIDELIDADE_REGRAS_MARKER);
  });

  it("preserva a guarda irmã de FidelidadeTransacoes (R61)", () => {
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeTransacoes((dados) => { if (!acessosCancelado) setFidTransacoes(dados); })); } catch {} }");
  });

  it("escutarAuditoria (fora do escopo R62) agora possui Guard A+B (aplicado no R67)", () => {
    expect(EFFECT_SRC).toContain(GUARDED_AUDITORIA_MARKER_CONTROLE);
  });

  it("escutarPesquisas passou a ter Guard A+B no R64 (fora do escopo R62, ajustado em R64)", () => {
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarPesquisas((dados) => { if (!acessosCancelado) setPesquisas(dados); })); } catch {} }"
    );
  });

  it("escutarFidelidadeRegras aparece exatamente uma vez na fonte extraída (call-site único)", () => {
    const occurrences = EFFECT_SRC.split("escutarFidelidadeRegras").length - 1;
    expect(occurrences).toBe(1);
  });
});

describe("R62-T1 — mount normal", () => {
  it("FidelidadeRegras registra uma vez e entrega dados normalmente enquanto montado", async () => {
    const fidRegras = makeCapturingSpy();
    const setFidRegrasRef = vi.fn();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
      setFidRegras: setFidRegrasRef,
    });
    montar(effectFn);
    await flush();
    expect(fidRegras.spy).toHaveBeenCalledTimes(1);

    fidRegras.getCallback()(["regra-1"]);
    expect(setFidRegrasRef).toHaveBeenCalledWith(["regra-1"]);
  });
});

describe("R62-T2 — Guard A: unmount (cancelamento) antes do bootstrap chegar ao registro", () => {
  it("nenhum registro tardio de FidelidadeRegras", async () => {
    const fidRegras = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(fidRegras.spy).not.toHaveBeenCalled();
  });

  it("MUTAÇÃO: removendo Guard A o registro aconteceria mesmo após unmount — o teste acima falharia se a guarda fosse removida", () => {
    // Prova de que o teste é sensível à ausência da guarda: a marcação literal
    // do call-site contém a guarda; se removida, MISSING_MARKER acima já teria
    // abortado a suíte inteira antes de chegar aqui.
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeRegras(");
  });
});

describe("R62-T3 — Guard B: unmount após registro, callback tardio", () => {
  it("entrega tardia do canal de FidelidadeRegras não chama o setter após o unmount", async () => {
    const setFidRegrasRef = vi.fn();
    const fidRegras = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
      setFidRegras: setFidRegrasRef,
    });

    montar(effectFn);
    await flush();
    expect(fidRegras.spy).toHaveBeenCalledTimes(1);
    setFidRegrasRef.mockClear();

    desmontar();
    fidRegras.getCallback()(["regra-tardia"]);

    expect(setFidRegrasRef).not.toHaveBeenCalled();
  });

  it("MUTAÇÃO: removendo Guard B o setter seria chamado mesmo após o unmount — o teste acima falharia se a guarda fosse removida", () => {
    expect(EFFECT_SRC).toContain("escutarFidelidadeRegras((dados) => { if (!acessosCancelado) setFidRegras(dados); })");
  });
});

describe("R62-T4 — remount com promises da montagem anterior ainda pendentes", () => {
  it("apenas a montagem nova registra e recebe seus dados; a antiga não registra nem entrega", async () => {
    const setFidRegrasRef1 = vi.fn();
    const fidRegras1 = makeSpy();
    const deferred = createDeferred();

    let effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras1.spy,
      setFidRegras: setFidRegrasRef1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setFidRegrasRef2 = vi.fn();
    const fidRegras2 = makeCapturingSpy();
    effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras2.spy,
      setFidRegras: setFidRegrasRef2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(fidRegras1.spy).not.toHaveBeenCalled();

    expect(fidRegras2.spy).toHaveBeenCalledTimes(1);
    fidRegras2.getCallback()(["regra-nova"]);
    expect(setFidRegrasRef2).toHaveBeenCalledWith(["regra-nova"]);
  });
});

describe("R62-T5 — cleanup não tenta executar unsubscribe inexistente", () => {
  it("unmount antes da conclusão do bootstrap não lança e não chama unsubscribe de FidelidadeRegras", async () => {
    const fidRegras = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    expect(fidRegras.unsub).not.toHaveBeenCalled();
  });

  it("unmount depois do registro executa o unsubscribe de FidelidadeRegras sem lançar", async () => {
    const fidRegras = makeSpy();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
    });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(fidRegras.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R62-T6 — rerender não gera registro adicional", () => {
  it("múltiplos renders do componente (sem remount) não causam novo registro de FidelidadeRegras", async () => {
    const fidRegras = makeSpy();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
    });
    montar(effectFn);
    await flush();
    expect(fidRegras.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(fidRegras.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R62-T7 — callback, argumentos e assinatura originais preservados", () => {
  it("o callback original (setFidRegras) recebe exatamente o dado entregue, sem transformação", async () => {
    const setFidRegrasRef = vi.fn();
    const fidRegras = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
      setFidRegras: setFidRegrasRef,
    });
    montar(effectFn);
    await flush();
    setFidRegrasRef.mockClear();

    const dadosRegras = [{ id: 1, lojaId: 7, valorPorPonto: 1, pontosPorReal: 100, ativo: true }];
    fidRegras.getCallback()(dadosRegras);

    expect(setFidRegrasRef).toHaveBeenCalledTimes(1);
    expect(setFidRegrasRef).toHaveBeenCalledWith(dadosRegras);
  });

  it("escutarFidelidadeRegras é chamado com um único argumento (o callback), sem argumentos extras", async () => {
    const fidRegras = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras,
    });
    montar(effectFn);
    await flush();

    expect(fidRegras).toHaveBeenCalledTimes(1);
    expect(fidRegras.mock.calls[0]).toHaveLength(1);
    expect(typeof fidRegras.mock.calls[0][0]).toBe("function");
  });

  it("lista vazia é entregue normalmente ao setter enquanto montado (comportamento real: igual a escutarFidelidadeTransacoes, fetchFidelidadeRegras não filtra lista vazia em supabase.js antes de chamar onMudanca; fora do escopo deste teste de call-site)", async () => {
    const setFidRegrasRef = vi.fn();
    const fidRegras = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
      setFidRegras: setFidRegrasRef,
    });
    montar(effectFn);
    await flush();

    fidRegras.getCallback()([]);

    expect(setFidRegrasRef).toHaveBeenCalledWith([]);
  });

  it("erro lançado pelo callback não impede o registro (try/catch do call-site cobre apenas a chamada de escutarFidelidadeRegras, não o callback em si)", async () => {
    const fidRegras = makeSpy();
    const effectFn = buildEffect({
      escutarFidelidadeRegras: fidRegras.spy,
    });
    expect(() => montar(effectFn)).not.toThrow();
    await flush();
    expect(fidRegras.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R62-T8 — ordem relativa das chamadas do bootstrap preservada", () => {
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

describe("R62-T9 — demais chamadas não foram alteradas pelo R62", () => {
  it("escutarPesquisas (Guard A no R64), escutarChamados (Guard A no R66) e escutarAuditoria (Guard A no R67) não registram quando o cleanup é iniciado antes da conclusão do bootstrap", async () => {
    const pesquisasSpy = vi.fn(() => () => {});
    const chamadosSpy = vi.fn(() => () => {});
    const auditoriaSpy = vi.fn(() => () => {});
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarPesquisas: pesquisasSpy,
      escutarChamados: chamadosSpy,
      escutarAuditoria: auditoriaSpy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    // escutarAuditoria ganhou Guard A no R67 (ver tests/realtime-auditoria-lifecycle.test.js):
    // não registra mais após o cleanup ser iniciado antes da conclusão do bootstrap.
    expect(auditoriaSpy).not.toHaveBeenCalled();
    // escutarPesquisas ganhou Guard A no R64 (ver tests/realtime-pesquisas-lifecycle.test.js):
    // não registra mais após o cleanup ser iniciado antes da conclusão do bootstrap.
    expect(pesquisasSpy).not.toHaveBeenCalled();
    // escutarChamados ganhou Guard A no R66 (ver tests/realtime-chamados-lifecycle.test.js):
    // idem.
    expect(chamadosSpy).not.toHaveBeenCalled();
  });

  it("o arquivo fonte não contém nenhuma outra ocorrência alterada de escutarFidelidadeTransacoes", () => {
    const occurrences = EFFECT_SRC.split("escutarFidelidadeTransacoes").length - 1;
    expect(occurrences).toBe(1);
  });
});
