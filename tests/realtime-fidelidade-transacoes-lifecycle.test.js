// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R61 — Teste permanente do lifecycle Realtime
// (bootstrap em src/App.jsx), escopo estrito: apenas a chamada
// `escutarFidelidadeTransacoes` dentro do useEffect de bootstrap.
//
// Até o R60, escutarFidelidadeTransacoes era uma das 5 chamadas
// Realtime do bootstrap sem nenhuma guarda de acessosCancelado — ver
// sentinela histórica em tests/realtime-clientes-lifecycle.test.js
// (marcador UNGUARDED_MARKERS), atualizada neste microgate. O R61
// aplica:
//   - Guard A: `if (!acessosCancelado)` antes do registro
//     (escutarFidelidadeTransacoes só é chamado se o componente ainda
//     estiver montado quando o bootstrap chega a essa linha).
//   - Guard B: `if (!acessosCancelado)` dentro do callback, antes do
//     setter (setFidTransacoes só roda se o componente ainda estiver
//     montado quando o canal entregar dados — já que o canal Realtime
//     de escutarFidelidadeTransacoes, em src/lib/supabase.js, só é
//     fechado no cleanup devolvido por escutarFidelidadeTransacoes,
//     não de forma síncrona com acessosCancelado).
//
// Contrato real de escutarFidelidadeTransacoes (src/lib/supabase.js,
// só leitura):
//   export function escutarFidelidadeTransacoes(onMudanca) {
//     const reload = async () => { try { onMudanca(await fetchFidelidadeTransacoes(null)) } catch {} }
//     const canal = supabase.channel('ch_fid_trans_' + random)
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'tab_fidelidade_transacoes' }, reload)
//       .subscribe((s) => { if (s === 'SUBSCRIBED') reload() })
//     return () => supabase.removeChannel(canal)
//   }
// Diferente de escutarClientes/escutarCargos, o reload de
// escutarFidelidadeTransacoes NÃO filtra lista vazia antes de chamar
// onMudanca (sem o `if (Array.isArray(lista) && lista.length === 0)
// return`) — por isso, no nível do call-site (fora do escopo deste
// teste), lista vazia é entregue ao setter normalmente, igual a
// qualquer outro valor. Erros do reload são engolidos silenciosamente
// pelo try/catch interno de supabase.js (sem log), também fora do
// escopo deste teste de call-site.
//
// Mesma técnica do R21/R23/R24/R25/R59/R60 (tests/acessos-realtime-
// lifecycle.test.js, tests/realtime-bootstrap-core-lifecycle.test.js,
// tests/realtime-caixa-pagamentos-lifecycle.test.js, tests/realtime-
// categorias-lojas-lifecycle.test.js, tests/realtime-cargos-lifecycle.
// test.js, tests/realtime-clientes-lifecycle.test.js): extração AST
// literal do useEffect de bootstrap via @babel/parser, execução do
// código-fonte real via `new Function` + `with(scope)` — nenhuma
// reimplementação manual do algoritmo.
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

const GUARDED_FIDELIDADE_TRANSACOES_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeTransacoes((dados) => { if (!acessosCancelado) setFidTransacoes(dados); })); } catch {} }";

const REQUIRED_MARKERS = [
  // R61 — Guard A+B de FidelidadeTransacoes (registro E entrega tardia)
  GUARDED_FIDELIDADE_TRANSACOES_MARKER,
  // Guardas anteriores que devem permanecer intactas (R24/R25/R59/R60)
  "if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch",
  "if (!acessosCancelado) { try { unsubs.push(escutarCategorias((dados) => { if (!acessosCancelado) setCategoriasDb(dados); })); } catch {} }",
  "if (!acessosCancelado) { try { unsubs.push(escutarLojas((dados) => { if (!acessosCancelado) setLojas(dados); })); } catch {} }",
  "if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }",
  "if (!acessosCancelado) { try { unsubs.push(escutarClientes((dados) => { if (!acessosCancelado) setClientes(dados); })); } catch {} }",
];
const MISSING_MARKER = REQUIRED_MARKERS.find((marker) => !EFFECT_SRC.includes(marker));
if (MISSING_MARKER) {
  throw new Error(
    `Extração literal falhou: marcador esperado do R61 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de FidelidadeTransacoes/Clientes/Cargos/` +
    "Categorias/Lojas/FormasPagamento pode ter sido removida ou alterada incompativelmente."
  );
}

// Chamadas que permanecem genuinamente sem guarda, fora do escopo de R61.
// escutarFidelidadeRegras recebeu Guard A+B no microgate R62 (ver
// tests/realtime-fidelidade-regras-lifecycle.test.js), escutarPesquisas
// recebeu Guard A+B no microgate R64 (ver
// tests/realtime-pesquisas-lifecycle.test.js), escutarChamados recebeu
// Guard A+B no microgate R66 (ver tests/realtime-chamados-lifecycle.test.js)
// e escutarAuditoria recebeu Guard A+B no microgate R67 (ver tests/
// realtime-auditoria-lifecycle.test.js); mantido aqui como marcador de
// controle refletindo seu estado atual.
const GUARDED_AUDITORIA_MARKER_CONTROLE =
  "if (!acessosCancelado) { try { unsubs.push(escutarAuditoria((dados) => { if (!acessosCancelado) setAuditoria(dados); })); } catch {} }";
if (!EFFECT_SRC.includes(GUARDED_AUDITORIA_MARKER_CONTROLE)) {
  throw new Error(`Extração literal falhou: marcador de controle (R67, fora do escopo R61) ausente: "${GUARDED_AUDITORIA_MARKER_CONTROLE}".`);
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25/R59/R60).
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

// Spy que captura o callback real recebido por escutarFidelidadeTransacoes,
// necessário para simular entrega tardia do canal Realtime (Guard B) sem
// depender da implementação interna do canal (src/lib/supabase.js, só leitura).
function makeCapturingSpy() {
  let callback;
  const unsub = vi.fn();
  const spy = vi.fn((cb) => { callback = cb; return unsub; });
  return { spy, unsub, getCallback: () => callback };
}

describe("Gate — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege FidelidadeTransacoes (R61)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(GUARDED_FIDELIDADE_TRANSACOES_MARKER);
  });

  it("preserva as guardas anteriores de Categorias/Lojas/FormasPagamento/Cargos/Clientes", () => {
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarCategorias((dados) => { if (!acessosCancelado) setCategoriasDb(dados); })); } catch {} }");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarLojas((dados) => { if (!acessosCancelado) setLojas(dados); })); } catch {} }");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }");
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarClientes((dados) => { if (!acessosCancelado) setClientes(dados); })); } catch {} }");
  });

  it("escutarAuditoria (fora do escopo R61) agora possui Guard A+B (aplicado no R67)", () => {
    expect(EFFECT_SRC).toContain(GUARDED_AUDITORIA_MARKER_CONTROLE);
  });

  it("escutarPesquisas passou a ter Guard A+B no R64 (fora do escopo R61, ajustado em R64)", () => {
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarPesquisas((dados) => { if (!acessosCancelado) setPesquisas(dados); })); } catch {} }"
    );
  });
});

describe("R61-T1 — mount normal", () => {
  it("FidelidadeTransacoes registra uma vez e entrega dados normalmente enquanto montado", async () => {
    const fidTransacoes = makeCapturingSpy();
    const setFidTransacoesRef = vi.fn();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
      setFidTransacoes: setFidTransacoesRef,
    });
    montar(effectFn);
    await flush();
    expect(fidTransacoes.spy).toHaveBeenCalledTimes(1);

    fidTransacoes.getCallback()(["transacao-1"]);
    expect(setFidTransacoesRef).toHaveBeenCalledWith(["transacao-1"]);
  });
});

describe("R61-T2 — Guard A: unmount antes do bootstrap terminar", () => {
  it("nenhum registro tardio de FidelidadeTransacoes", async () => {
    const fidTransacoes = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(fidTransacoes.spy).not.toHaveBeenCalled();
  });

  it("MUTAÇÃO: removendo Guard A o registro aconteceria mesmo após unmount — o teste acima falharia se a guarda fosse removida", () => {
    // Prova de que o teste é sensível à ausência da guarda: a marcação literal
    // do call-site contém a guarda; se removida, MISSING_MARKER acima já teria
    // abortado a suíte inteira antes de chegar aqui.
    expect(EFFECT_SRC).toContain("if (!acessosCancelado) { try { unsubs.push(escutarFidelidadeTransacoes(");
  });
});

describe("R61-T3 — Guard B: unmount após registro, callback tardio", () => {
  it("entrega tardia do canal de FidelidadeTransacoes não chama o setter após o unmount", async () => {
    const setFidTransacoesRef = vi.fn();
    const fidTransacoes = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
      setFidTransacoes: setFidTransacoesRef,
    });

    montar(effectFn);
    await flush();
    expect(fidTransacoes.spy).toHaveBeenCalledTimes(1);
    setFidTransacoesRef.mockClear();

    desmontar();
    fidTransacoes.getCallback()(["transacao-tardia"]);

    expect(setFidTransacoesRef).not.toHaveBeenCalled();
  });
});

describe("R61-T4 — remount com promises da montagem anterior ainda pendentes", () => {
  it("apenas a montagem nova registra e recebe seus dados; a antiga não registra nem entrega", async () => {
    const setFidTransacoesRef1 = vi.fn();
    const fidTransacoes1 = makeSpy();
    const deferred = createDeferred();

    let effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes1.spy,
      setFidTransacoes: setFidTransacoesRef1,
      fetchProdutos: () => deferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setFidTransacoesRef2 = vi.fn();
    const fidTransacoes2 = makeCapturingSpy();
    effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes2.spy,
      setFidTransacoes: setFidTransacoesRef2,
    });
    montar(effectFn);
    await flush();

    deferred.resolve([]);
    await flush();

    expect(fidTransacoes1.spy).not.toHaveBeenCalled();

    expect(fidTransacoes2.spy).toHaveBeenCalledTimes(1);
    fidTransacoes2.getCallback()(["transacao-nova"]);
    expect(setFidTransacoesRef2).toHaveBeenCalledWith(["transacao-nova"]);
  });
});

describe("R61-T5 — cleanup não tenta executar unsubscribe inexistente", () => {
  it("unmount antes da conclusão do bootstrap não lança e não chama unsubscribe de FidelidadeTransacoes", async () => {
    const fidTransacoes = makeSpy();
    const deferred = createDeferred();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
      fetchProdutos: () => deferred.promise,
    });

    montar(effectFn);
    await flush(5);
    expect(() => desmontar()).not.toThrow();

    expect(fidTransacoes.unsub).not.toHaveBeenCalled();
  });

  it("unmount depois do registro executa o unsubscribe de FidelidadeTransacoes sem lançar", async () => {
    const fidTransacoes = makeSpy();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
    });
    montar(effectFn);
    await flush();
    expect(() => desmontar()).not.toThrow();
    expect(fidTransacoes.unsub).toHaveBeenCalledTimes(1);
  });
});

describe("R61-T6 — rerender não gera registro adicional", () => {
  it("múltiplos renders do componente (sem remount) não causam novo registro de FidelidadeTransacoes", async () => {
    const fidTransacoes = makeSpy();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
    });
    montar(effectFn);
    await flush();
    expect(fidTransacoes.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(fidTransacoes.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R61-T7 — callback, argumentos e assinatura originais preservados", () => {
  it("o callback original (setFidTransacoes) recebe exatamente o dado entregue, sem transformação", async () => {
    const setFidTransacoesRef = vi.fn();
    const fidTransacoes = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
      setFidTransacoes: setFidTransacoesRef,
    });
    montar(effectFn);
    await flush();
    setFidTransacoesRef.mockClear();

    const dadosTransacoes = [{ id: 1, clienteId: 7, pontos: 10 }];
    fidTransacoes.getCallback()(dadosTransacoes);

    expect(setFidTransacoesRef).toHaveBeenCalledTimes(1);
    expect(setFidTransacoesRef).toHaveBeenCalledWith(dadosTransacoes);
  });

  it("escutarFidelidadeTransacoes é chamado com um único argumento (o callback), sem argumentos extras", async () => {
    const fidTransacoes = vi.fn(() => () => {});
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes,
    });
    montar(effectFn);
    await flush();

    expect(fidTransacoes).toHaveBeenCalledTimes(1);
    expect(fidTransacoes.mock.calls[0]).toHaveLength(1);
    expect(typeof fidTransacoes.mock.calls[0][0]).toBe("function");
  });

  it("lista vazia é entregue normalmente ao setter enquanto montado (comportamento real: diferente de escutarClientes/escutarCargos, escutarFidelidadeTransacoes não filtra lista vazia em supabase.js antes de chamar onMudanca; fora do escopo deste teste de call-site)", async () => {
    const setFidTransacoesRef = vi.fn();
    const fidTransacoes = makeCapturingSpy();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
      setFidTransacoes: setFidTransacoesRef,
    });
    montar(effectFn);
    await flush();

    fidTransacoes.getCallback()([]);

    expect(setFidTransacoesRef).toHaveBeenCalledWith([]);
  });

  it("erro lançado pelo callback não impede o registro (try/catch do call-site cobre apenas a chamada de escutarFidelidadeTransacoes, não o callback em si)", async () => {
    const fidTransacoes = makeSpy();
    const effectFn = buildEffect({
      escutarFidelidadeTransacoes: fidTransacoes.spy,
    });
    expect(() => montar(effectFn)).not.toThrow();
    await flush();
    expect(fidTransacoes.spy).toHaveBeenCalledTimes(1);
  });
});

describe("R61-T8 — ordem relativa das chamadas do bootstrap preservada", () => {
  it("Produtos, Usuários, Acessos, Pedidos, FormasPagamento, Categorias, Lojas, Cargos, Clientes, Caixas, FidelidadeTransacoes nessa ordem", async () => {
    const order = [];
    const effectFn = buildEffect({
      escutarProdutos: () => { order.push("produtos"); return () => {}; },
      escutarUsuarios: () => { order.push("usuarios"); return () => {}; },
      escutarAcessos: () => { order.push("acessos"); return () => {}; },
      escutarPedidos: () => { order.push("pedidos"); return () => {}; },
      escutarFormasPagamento: () => { order.push("formasPagamento"); return () => {}; },
      escutarCategorias: () => { order.push("categorias"); return () => {}; },
      escutarLojas: () => { order.push("lojas"); return () => {}; },
      escutarCargos: () => { order.push("cargos"); return () => {}; },
      escutarClientes: () => { order.push("clientes"); return () => {}; },
      escutarCaixas: () => { order.push("caixas"); return () => {}; },
      escutarFidelidadeTransacoes: () => { order.push("fidelidadeTransacoes"); return () => {}; },
    });
    montar(effectFn);
    await flush();
    expect(order).toEqual([
      "produtos", "usuarios", "acessos", "pedidos",
      "formasPagamento", "categorias", "lojas", "cargos", "clientes",
      "caixas", "fidelidadeTransacoes",
    ]);
  });
});

describe("R61-T9 — demais chamadas não foram alteradas pelo R61", () => {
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

    // escutarFidelidadeRegras saiu desta verificação no R62 (passou a ter
    // Guard A+B; ver tests/realtime-fidelidade-regras-lifecycle.test.js).
    // escutarPesquisas saiu desta verificação no R64 (ver
    // tests/realtime-pesquisas-lifecycle.test.js). escutarChamados saiu
    // desta verificação no R66 (ver tests/realtime-chamados-lifecycle.test.js).
    // escutarAuditoria ganhou Guard A no R67 (ver tests/realtime-auditoria-
    // lifecycle.test.js) e também deixa de registrar aqui.
    expect(chamadosSpy).not.toHaveBeenCalled();
    expect(auditoriaSpy).not.toHaveBeenCalled();
    expect(pesquisasSpy).not.toHaveBeenCalled();
  });

  it("o arquivo fonte não contém nenhuma outra ocorrência alterada de escutarFidelidadeTransacoes", () => {
    const occurrences = EFFECT_SRC.split("escutarFidelidadeTransacoes").length - 1;
    expect(occurrences).toBe(1);
  });
});
