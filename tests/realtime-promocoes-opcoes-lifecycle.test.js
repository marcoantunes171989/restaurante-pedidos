// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R27 — Testes permanentes do lifecycle Realtime
// (bootstrap em src/App.jsx), LOTE 4: Promoções, Grupos de Opções
// e Opções.
//
// Escopo estrito: apenas as três chamadas `escutarPromocoes`,
// `escutarGruposOpcoes` e `escutarOpcoes` dentro do useEffect de
// bootstrap, e a preservação das guardas/ordem já existentes de
// Acessos (R21), Produtos/Usuários/Pedidos (R23), Formas de
// Pagamento/Caixa (R24) e Categorias/Lojas (R25). Nenhuma outra
// assinatura do mesmo useEffect é coberta por garantia de lifecycle
// aqui.
//
// Particularidade do R27 (igual R25): escutarPromocoes/
// escutarGruposOpcoes/escutarOpcoes (src/lib/supabase.js) são
// FETCH_ONCE — fetchX().then(onMudanca).catch(() => {}); return
// () => {} — sem canal Realtime. Risco A (registro tardio) e risco
// B (entrega tardia do resultado do fetch após o cleanup) precisam
// ser cobertos. Os mocks abaixo preservam literalmente a estrutura
// `promise.then(onMudanca).catch(() => {})` usando promises deferred
// controladas pelo teste, para que a resolução possa ocorrer antes
// OU depois do unmount, sem reimplementar o algoritmo real.
//
// Mesma técnica do R21/R23/R24/R25 (tests/acessos-realtime-lifecycle.
// test.js, tests/realtime-bootstrap-core-lifecycle.test.js,
// tests/realtime-caixa-pagamentos-lifecycle.test.js,
// tests/realtime-categorias-lojas-lifecycle.test.js): extração AST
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

const REQUIRED_MARKERS = [
  // R27 — guardas novas (Promoções, Grupos de Opções e Opções), registro E entrega tardia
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
    `Extração literal falhou: marcador esperado do R27 (ou de guardas anteriores) não encontrado ` +
    `no useEffect extraído: "${MISSING_MARKER}". A proteção de Promoções/GruposOpcoes/Opções/Categorias/` +
    "Lojas/Caixa/FormasPagamento/Acessos/Produtos/Usuários/Pedidos pode ter sido removida ou alterada incompativelmente."
  );
}

// GUARDED_CARGOS_MARKER (R27-T21): escutarCargos ganhou Guard A+B no
// MICROGATE 10D-R59 (ver tests/realtime-cargos-lifecycle.test.js); mantido
// aqui apenas como regressão de que o call-site protegido permanece
// intacto e não foi alterado por R27.
const GUARDED_CARGOS_MARKER =
  "if (!acessosCancelado) { try { unsubs.push(escutarCargos((dados) => { if (!acessosCancelado) setCargos(dados); })); } catch {} }";
const UNGUARDED_MARKERS = [];
if (!EFFECT_SRC.includes(GUARDED_CARGOS_MARKER)) {
  throw new Error(`Extração literal falhou: marcador protegido de escutarCargos (Guard A+B, R59) ausente: "${GUARDED_CARGOS_MARKER}".`);
}
for (const marker of UNGUARDED_MARKERS) {
  if (!EFFECT_SRC.includes(marker)) {
    throw new Error(`Extração literal falhou: marcador de controle (fora do escopo R27) ausente: "${marker}".`);
  }
}

// Scope de execução: Proxy que intercepta todo identificador livre do
// código-fonte real extraído (mesmo padrão do R21/R23/R24/R25).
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

// Mock FETCH_ONCE fiel: preserva literalmente
// `fetchPromise.then(onMudanca).catch(() => {}); return () => {}`
// (estrutura real de escutarPromocoes/escutarGruposOpcoes/escutarOpcoes
// em src/lib/supabase.js), com a promise controlada pelo teste
// (deferred), permitindo resolver antes OU depois do unmount.
function makeFetchOnceSpy() {
  const deferred = createDeferred();
  const spy = vi.fn((onMudanca) => {
    deferred.promise.then(onMudanca).catch(() => {});
    return () => {};
  });
  return { spy, deferred };
}

describe("Gate 3 — extração literal do useEffect de bootstrap (App.jsx)", () => {
  it("o useEffect com a guarda acessosCancelado protege Promoções, Grupos de Opções e Opções (R27)", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarPromocoes((dados) => { if (!acessosCancelado) setPromocoes(dados); })); } catch {} }"
    );
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarGruposOpcoes((dados) => { if (!acessosCancelado) setGruposOpcoes(dados); })); } catch {} }"
    );
    expect(EFFECT_SRC).toContain(
      "if (!acessosCancelado) { try { unsubs.push(escutarOpcoes((dados) => { if (!acessosCancelado) setOpcoes(dados); })); } catch {"
    );
  });

  it("preserva as guardas anteriores de Categorias/Lojas (R25), Formas de Pagamento/Caixa (R24) e Produtos/Usuários/Acessos/Pedidos (R21/R23)", () => {
    for (const marker of REQUIRED_MARKERS) {
      expect(EFFECT_SRC).toContain(marker);
    }
  });
});

// R27-T1/T2/T3 — Mount normal: cada função entrega resultado.
describe("R27-T1 — mount normal: Promoções entrega resultado", () => {
  it("escutarPromocoes registra uma vez e entrega dados ao resolver a promise enquanto montado", async () => {
    const setPromocoesRef = vi.fn();
    const promocoes = makeFetchOnceSpy();
    const effectFn = buildEffect({ escutarPromocoes: promocoes.spy, setPromocoes: setPromocoesRef });

    montar(effectFn);
    await flush();
    expect(promocoes.spy).toHaveBeenCalledTimes(1);

    promocoes.deferred.resolve(["promo-1"]);
    await flush();
    expect(setPromocoesRef).toHaveBeenCalledWith(["promo-1"]);
  });
});

describe("R27-T2 — mount normal: Grupos de Opções entrega resultado", () => {
  it("escutarGruposOpcoes registra uma vez e entrega dados ao resolver a promise enquanto montado", async () => {
    const setGruposOpcoesRef = vi.fn();
    const grupos = makeFetchOnceSpy();
    const effectFn = buildEffect({ escutarGruposOpcoes: grupos.spy, setGruposOpcoes: setGruposOpcoesRef });

    montar(effectFn);
    await flush();
    expect(grupos.spy).toHaveBeenCalledTimes(1);

    grupos.deferred.resolve(["grupo-1"]);
    await flush();
    expect(setGruposOpcoesRef).toHaveBeenCalledWith(["grupo-1"]);
  });
});

describe("R27-T3 — mount normal: Opções entrega resultado", () => {
  it("escutarOpcoes registra uma vez e entrega dados ao resolver a promise enquanto montado", async () => {
    const setOpcoesRef = vi.fn();
    const opcoes = makeFetchOnceSpy();
    const effectFn = buildEffect({ escutarOpcoes: opcoes.spy, setOpcoes: setOpcoesRef });

    montar(effectFn);
    await flush();
    expect(opcoes.spy).toHaveBeenCalledTimes(1);

    opcoes.deferred.resolve(["opcao-1"]);
    await flush();
    expect(setOpcoesRef).toHaveBeenCalledWith(["opcao-1"]);
  });
});

// R27-T4/T5/T6 — Unmount antes de concluir bootstrap: não registra.
describe("R27-T4 — unmount antes do bootstrap terminar: Promoções não registra", () => {
  it("escutarPromocoes nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const promocoes = makeSpy();
    const bootstrapDeferred = createDeferred();
    const effectFn = buildEffect({ escutarPromocoes: promocoes.spy, fetchProdutos: () => bootstrapDeferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    bootstrapDeferred.resolve([]);
    await flush();

    expect(promocoes.spy).not.toHaveBeenCalled();
  });
});

describe("R27-T5 — unmount antes do bootstrap terminar: Grupos de Opções não registra", () => {
  it("escutarGruposOpcoes nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const grupos = makeSpy();
    const bootstrapDeferred = createDeferred();
    const effectFn = buildEffect({ escutarGruposOpcoes: grupos.spy, fetchProdutos: () => bootstrapDeferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    bootstrapDeferred.resolve([]);
    await flush();

    expect(grupos.spy).not.toHaveBeenCalled();
  });
});

describe("R27-T6 — unmount antes do bootstrap terminar: Opções não registra", () => {
  it("escutarOpcoes nunca é chamado se o cleanup ocorre antes da conclusão do bootstrap", async () => {
    const opcoes = makeSpy();
    const bootstrapDeferred = createDeferred();
    const effectFn = buildEffect({ escutarOpcoes: opcoes.spy, fetchProdutos: () => bootstrapDeferred.promise });

    montar(effectFn);
    await flush(5);
    desmontar();

    bootstrapDeferred.resolve([]);
    await flush();

    expect(opcoes.spy).not.toHaveBeenCalled();
  });
});

// R27-T7/T8/T9 — Fetch pendente durante unmount: resolução posterior não entrega estado.
describe("R27-T7 — fetch de Promoções pendente durante unmount", () => {
  it("resolução posterior da promise não entrega dados ao estado", async () => {
    const setPromocoesRef = vi.fn();
    const promocoes = makeFetchOnceSpy();
    const effectFn = buildEffect({ escutarPromocoes: promocoes.spy, setPromocoes: setPromocoesRef });

    montar(effectFn);
    await flush();
    expect(promocoes.spy).toHaveBeenCalledTimes(1);
    // Descarta a chamada da carga inicial não-realtime (linha 852 do
    // App.jsx: `setPromocoes(await fetchPromocoes())`, fora do escopo
    // deste teste) para isolar apenas a entrega via Realtime.
    setPromocoesRef.mockClear();

    desmontar();
    promocoes.deferred.resolve(["promo-tardia"]);
    await flush();

    expect(setPromocoesRef).not.toHaveBeenCalled();
  });
});

describe("R27-T8 — fetch de Grupos de Opções pendente durante unmount", () => {
  it("resolução posterior da promise não entrega dados ao estado", async () => {
    const setGruposOpcoesRef = vi.fn();
    const grupos = makeFetchOnceSpy();
    const effectFn = buildEffect({ escutarGruposOpcoes: grupos.spy, setGruposOpcoes: setGruposOpcoesRef });

    montar(effectFn);
    await flush();
    expect(grupos.spy).toHaveBeenCalledTimes(1);
    // Descarta a chamada da carga inicial não-realtime (linha 857 do
    // App.jsx: `setGruposOpcoes(await fetchGruposOpcoes())`, fora do
    // escopo deste teste) para isolar apenas a entrega via Realtime.
    setGruposOpcoesRef.mockClear();

    desmontar();
    grupos.deferred.resolve(["grupo-tardio"]);
    await flush();

    expect(setGruposOpcoesRef).not.toHaveBeenCalled();
  });
});

describe("R27-T9 — fetch de Opções pendente durante unmount", () => {
  it("resolução posterior da promise não entrega dados ao estado", async () => {
    const setOpcoesRef = vi.fn();
    const opcoes = makeFetchOnceSpy();
    const effectFn = buildEffect({ escutarOpcoes: opcoes.spy, setOpcoes: setOpcoesRef });

    montar(effectFn);
    await flush();
    expect(opcoes.spy).toHaveBeenCalledTimes(1);
    // Descarta a chamada da carga inicial não-realtime (linha 858 do
    // App.jsx: `setOpcoes(await fetchOpcoes())`, fora do escopo deste
    // teste) para isolar apenas a entrega via Realtime.
    setOpcoesRef.mockClear();

    desmontar();
    opcoes.deferred.resolve(["opcao-tardia"]);
    await flush();

    expect(setOpcoesRef).not.toHaveBeenCalled();
  });
});

// R27-T10 — Três fetches pendentes simultaneamente.
describe("R27-T10 — três fetches pendentes simultaneamente durante unmount", () => {
  it("nenhuma das três entrega dados tardiamente", async () => {
    const setPromocoesRef = vi.fn();
    const setGruposOpcoesRef = vi.fn();
    const setOpcoesRef = vi.fn();
    const promocoes = makeFetchOnceSpy();
    const grupos = makeFetchOnceSpy();
    const opcoes = makeFetchOnceSpy();
    const effectFn = buildEffect({
      escutarPromocoes: promocoes.spy,
      escutarGruposOpcoes: grupos.spy,
      escutarOpcoes: opcoes.spy,
      setPromocoes: setPromocoesRef,
      setGruposOpcoes: setGruposOpcoesRef,
      setOpcoes: setOpcoesRef,
    });

    montar(effectFn);
    await flush();
    expect(promocoes.spy).toHaveBeenCalledTimes(1);
    expect(grupos.spy).toHaveBeenCalledTimes(1);
    expect(opcoes.spy).toHaveBeenCalledTimes(1);
    // Descarta as chamadas da carga inicial não-realtime (fora do escopo).
    setPromocoesRef.mockClear();
    setGruposOpcoesRef.mockClear();
    setOpcoesRef.mockClear();

    desmontar();
    promocoes.deferred.resolve(["promo-tardia"]);
    grupos.deferred.resolve(["grupo-tardio"]);
    opcoes.deferred.resolve(["opcao-tardia"]);
    await flush();

    expect(setPromocoesRef).not.toHaveBeenCalled();
    expect(setGruposOpcoesRef).not.toHaveBeenCalled();
    expect(setOpcoesRef).not.toHaveBeenCalled();
  });
});

// R27-T11 — Remount rápido: instância antiga não atualiza instância nova.
describe("R27-T11 — remount rápido com promises da montagem anterior ainda pendentes", () => {
  it("apenas a montagem nova registra e recebe seus dados; a antiga não registra nem entrega", async () => {
    const setPromocoesRef1 = vi.fn();
    const promocoes1 = makeSpy();
    const bootstrapDeferred = createDeferred();

    let effectFn = buildEffect({
      escutarPromocoes: promocoes1.spy,
      setPromocoes: setPromocoesRef1,
      fetchProdutos: () => bootstrapDeferred.promise,
    });
    montar(effectFn);
    await flush(5);
    desmontar();

    const setPromocoesRef2 = vi.fn();
    const promocoes2 = makeFetchOnceSpy();
    effectFn = buildEffect({
      escutarPromocoes: promocoes2.spy,
      setPromocoes: setPromocoesRef2,
    });
    montar(effectFn);
    await flush();

    bootstrapDeferred.resolve([]);
    await flush();

    // Montagem antiga: cleanup já rodou antes do bootstrap terminar —
    // a assinatura Realtime nunca registra (risco A). A carga inicial
    // não-realtime (linha 852 do App.jsx) não tem guarda e está fora
    // do escopo do R27 — mesma ressalva do R25 (ver cabeçalho do arquivo).
    expect(promocoes1.spy).not.toHaveBeenCalled();

    expect(promocoes2.spy).toHaveBeenCalledTimes(1);
    promocoes2.deferred.resolve(["promo-nova"]);
    await flush();
    expect(setPromocoesRef2).toHaveBeenCalledWith(["promo-nova"]);
  });
});

// R27-T12 — R21 preservado: escutarAcessos continua com guard.
describe("R27-T12 — guard de Acessos (R21) preservado", () => {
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

// R27-T13 — R23 preservado: Produtos, Usuários e Pedidos continuam com guard.
describe("R27-T13 — guardas de Produtos/Usuários/Pedidos (R23) preservadas", () => {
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

// R27-T14 — R24 preservado: Caixa e Formas de Pagamento continuam com guard.
describe("R27-T14 — guardas de Formas de Pagamento/Caixa (R24) preservadas", () => {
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

// R27-T15 — R25 preservado: Categorias e Lojas continuam com guard duplo.
describe("R27-T15 — guarda dupla de Categorias/Lojas (R25) preservada", () => {
  it("nenhum registro tardio e nenhuma entrega tardia de Categorias ou Lojas", async () => {
    const setCategoriasDbRef = vi.fn();
    const setLojasRef = vi.fn();
    const categorias = makeFetchOnceSpy();
    const lojas = makeFetchOnceSpy();
    const effectFn = buildEffect({
      escutarCategorias: categorias.spy,
      escutarLojas: lojas.spy,
      setCategoriasDb: setCategoriasDbRef,
      setLojas: setLojasRef,
    });

    montar(effectFn);
    await flush();
    expect(categorias.spy).toHaveBeenCalledTimes(1);
    expect(lojas.spy).toHaveBeenCalledTimes(1);
    setCategoriasDbRef.mockClear();
    setLojasRef.mockClear();

    desmontar();
    categorias.deferred.resolve(["cat-tardio"]);
    lojas.deferred.resolve(["loja-tardia"]);
    await flush();

    expect(setCategoriasDbRef).not.toHaveBeenCalled();
    expect(setLojasRef).not.toHaveBeenCalled();
  });
});

// R27-T16 — Ordem das chamadas preservada.
describe("R27-T16 — ordem relativa das chamadas do bootstrap preservada", () => {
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

// R27-T17 — Argumentos originais dos callbacks preservados.
describe("R27-T17 — argumentos originais dos callbacks preservados", () => {
  it("os dados resolvidos pela promise chegam intactos aos setters originais", async () => {
    const setPromocoesRef = vi.fn();
    const setGruposOpcoesRef = vi.fn();
    const setOpcoesRef = vi.fn();
    const promocoes = makeFetchOnceSpy();
    const grupos = makeFetchOnceSpy();
    const opcoes = makeFetchOnceSpy();
    const effectFn = buildEffect({
      escutarPromocoes: promocoes.spy,
      escutarGruposOpcoes: grupos.spy,
      escutarOpcoes: opcoes.spy,
      setPromocoes: setPromocoesRef,
      setGruposOpcoes: setGruposOpcoesRef,
      setOpcoes: setOpcoesRef,
    });
    montar(effectFn);
    await flush();

    const dadosPromocoes = [{ id: "promo-1" }];
    const dadosGrupos = [{ id: "grupo-1" }];
    const dadosOpcoes = [{ id: "opcao-1" }];
    promocoes.deferred.resolve(dadosPromocoes);
    grupos.deferred.resolve(dadosGrupos);
    opcoes.deferred.resolve(dadosOpcoes);
    await flush();

    expect(setPromocoesRef).toHaveBeenCalledWith(dadosPromocoes);
    expect(setGruposOpcoesRef).toHaveBeenCalledWith(dadosGrupos);
    expect(setOpcoesRef).toHaveBeenCalledWith(dadosOpcoes);
  });
});

// R27-T18 — Falha do fetch não provoca entrega indevida.
describe("R27-T18 — falha da promise não provoca entrega indevida", () => {
  it("rejeição de Promoções/Grupos de Opções/Opções é absorvida pelo catch, sem chamar os setters", async () => {
    const setPromocoesRef = vi.fn();
    const setGruposOpcoesRef = vi.fn();
    const setOpcoesRef = vi.fn();
    const promocoes = makeFetchOnceSpy();
    const grupos = makeFetchOnceSpy();
    const opcoes = makeFetchOnceSpy();
    const effectFn = buildEffect({
      escutarPromocoes: promocoes.spy,
      escutarGruposOpcoes: grupos.spy,
      escutarOpcoes: opcoes.spy,
      setPromocoes: setPromocoesRef,
      setGruposOpcoes: setGruposOpcoesRef,
      setOpcoes: setOpcoesRef,
    });
    montar(effectFn);
    await flush();
    // Descarta as chamadas da carga inicial não-realtime (fora do escopo).
    setPromocoesRef.mockClear();
    setGruposOpcoesRef.mockClear();
    setOpcoesRef.mockClear();

    promocoes.deferred.reject(new Error("falha simulada Promoções"));
    grupos.deferred.reject(new Error("falha simulada Grupos de Opções"));
    opcoes.deferred.reject(new Error("falha simulada Opções"));
    await flush();

    expect(setPromocoesRef).not.toHaveBeenCalled();
    expect(setGruposOpcoesRef).not.toHaveBeenCalled();
    expect(setOpcoesRef).not.toHaveBeenCalled();
  });
});

// R27-T19 — Rerender normal não reinscreve as funções.
describe("R27-T19 — rerender não gera resubscribe indevido", () => {
  it("múltiplos renders do componente (sem remount) não causam resubscribe das três funções", async () => {
    const promocoes = makeSpy();
    const grupos = makeSpy();
    const opcoes = makeSpy();
    const effectFn = buildEffect({
      escutarPromocoes: promocoes.spy,
      escutarGruposOpcoes: grupos.spy,
      escutarOpcoes: opcoes.spy,
    });
    montar(effectFn);
    await flush();
    expect(promocoes.spy).toHaveBeenCalledTimes(1);
    expect(grupos.spy).toHaveBeenCalledTimes(1);
    expect(opcoes.spy).toHaveBeenCalledTimes(1);

    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    act(() => { root.render(React.createElement(Harness, { effectFn })); });
    await flush();

    expect(promocoes.spy).toHaveBeenCalledTimes(1);
    expect(grupos.spy).toHaveBeenCalledTimes(1);
    expect(opcoes.spy).toHaveBeenCalledTimes(1);
  });
});

// R27-T20 — Cleanup não tenta cancelar fetch inexistente nem altera unsubscribe.
describe("R27-T20 — cleanup antes do registro não lança e não altera unsubscribe", () => {
  it("unmount antes da conclusão do bootstrap não lança, mesmo sem nenhuma das três assinaturas registradas", async () => {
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
    expect(() => desmontar()).not.toThrow();

    expect(promocoes.spy).not.toHaveBeenCalled();
    expect(grupos.spy).not.toHaveBeenCalled();
    expect(opcoes.spy).not.toHaveBeenCalled();
  });
});

// R27-T21 — Outros listeners permanecem sem alteração.
describe("R27-T21 — outros listeners não modificados pelo R27", () => {
  it("escutarCargos (Guard A+B desde R59) e escutarAssinaturas (sem guarda) continuam sendo chamados normalmente no mount", async () => {
    const cargosSpy = vi.fn(() => () => {});
    const assinaturasSpy = vi.fn(() => () => {});
    const effectFn = buildEffect({ escutarCargos: cargosSpy, escutarAssinaturas: assinaturasSpy });
    montar(effectFn);
    await flush();
    expect(cargosSpy).toHaveBeenCalledTimes(1);
    expect(assinaturasSpy).toHaveBeenCalledTimes(1);
  });
});

// R27-T22 — Extração AST corresponde ao código real.
describe("R27-T22 — extração AST corresponde ao código real", () => {
  it("exatamente um useEffect de bootstrap foi extraído e contém os marcadores R27 literalmente", () => {
    expect(EFFECT_MATCHES).toHaveLength(1);
    expect(MISSING_MARKER).toBeUndefined();
  });
});

// R27-T23 — Nenhum cenário marcado como skip/todo.
describe("R27-T23 — nenhum cenário deste arquivo está marcado como skip/todo", () => {
  it("o próprio arquivo de teste não contém describe.skip/it.skip/it.todo", () => {
    const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8");
    expect(/\b(describe|it)\.(skip|todo)\s*\(/.test(ownSource)).toBe(false);
  });
});
