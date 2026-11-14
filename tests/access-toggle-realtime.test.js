import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parse } from "@babel/parser";

// ════════════════════════════════════════════════════════════
// Microgate 10D-R18a — Opção A: testes permanentes de regressão
// para rollback + concorrência Realtime em handleAcessosRemoto /
// toggleAccessStatus (src/App.jsx), aprovados funcionalmente em R16/R17.
//
// As duas funções sob teste são closures do componente App (fecham
// sobre refs/estado React) e não são exportadas. Para exercitar o
// algoritmo REAL sem reimplementá-lo manualmente, este arquivo:
//   1. Lê src/App.jsx como texto em tempo de execução do teste.
//   2. Faz o parse com @babel/parser (já presente em node_modules,
//      usado para JSX/JS no ecossistema do projeto) para localizar os
//      nós FunctionDeclaration reais — nunca com regex/casamento de
//      chaves ingênuo, que quebraria em strings/comentários/templates.
//   3. Valida que cada função aparece exatamente uma vez e com a
//      assinatura esperada, falhando explicitamente se a estrutura
//      mudar.
//   4. Extrai o literal de origem (source.slice(start, end)) e o
//      executa via `new Function(...)`, injetando como parâmetros as
//      variáveis livres (refs, setState, deps externas) que no
//      componente real vêm de closures — nenhuma cópia manual do
//      corpo da função é mantida neste arquivo.
//
// Nenhum acesso a rede/Supabase/.env. App.jsx nunca é importado como
// módulo (não executa a árvore React nem inicializa serviços).
// ════════════════════════════════════════════════════════════

const APP_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/App.jsx");
const SOURCE = readFileSync(APP_PATH, "utf8");

const ast = parse(SOURCE, { sourceType: "module", plugins: ["jsx"] });

function findFunctionDeclarations(root, name) {
  const matches = [];
  const seen = new Set();
  function visit(node) {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (node.type === "FunctionDeclaration" && node.id && node.id.name === name) {
      matches.push(node);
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

function extractFunction(name, { async: expectAsync, params: expectedParams }) {
  const matches = findFunctionDeclarations(ast, name);
  if (matches.length !== 1) {
    throw new Error(`Extração literal falhou: esperado exatamente 1 declaração de "${name}" em App.jsx, encontrado ${matches.length}.`);
  }
  const node = matches[0];
  if (node.async !== expectAsync) {
    throw new Error(`Extração literal falhou: "${name}" tem async=${node.async}, esperado async=${expectAsync}.`);
  }
  const actualParams = node.params.map((p) => p.name);
  if (actualParams.length !== expectedParams.length || actualParams.some((p, i) => p !== expectedParams[i])) {
    throw new Error(`Extração literal falhou: "${name}" tem parâmetros [${actualParams.join(", ")}], esperado [${expectedParams.join(", ")}].`);
  }
  if (typeof node.start !== "number" || typeof node.end !== "number") {
    throw new Error(`Extração literal falhou: nó AST de "${name}" sem start/end.`);
  }
  return SOURCE.slice(node.start, node.end);
}

const HANDLE_ACESSOS_REMOTO_SRC = extractFunction("handleAcessosRemoto", { async: false, params: ["lista"] });
const TOGGLE_ACCESS_STATUS_SRC = extractFunction("toggleAccessStatus", { async: true, params: ["aid"] });

function buildHandleAcessosRemoto({ accessRemoteRef, accessRemoteGenRef, setAccesses }) {
  const factory = new Function(
    "accessRemoteRef",
    "accessRemoteGenRef",
    "setAccesses",
    `return (${HANDLE_ACESSOS_REMOTO_SRC});`
  );
  return factory(accessRemoteRef, accessRemoteGenRef, setAccesses);
}

function buildToggleAccessStatus({ canAccess, currentUser, accessTogglingRef, accesses, accessRemoteRef, setAccesses, dbReady, atualizarAcesso, notify }) {
  const factory = new Function(
    "canAccess",
    "currentUser",
    "accessTogglingRef",
    "accesses",
    "accessRemoteRef",
    "setAccesses",
    "dbReady",
    "atualizarAcesso",
    "notify",
    `return (${TOGGLE_ACCESS_STATUS_SRC});`
  );
  return factory(canAccess, currentUser, accessTogglingRef, accesses, accessRemoteRef, setAccesses, dbReady, atualizarAcesso, notify);
}

function createDeferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function createHarness(overrides = {}) {
  const state = {
    accesses: overrides.accesses ?? [],
    dbReady: overrides.dbReady ?? true,
    currentUser: overrides.currentUser ?? { active: true, accessIds: ["admin"] },
  };
  const accessRemoteRef = { current: new Map() };
  const accessRemoteGenRef = { current: 0 };
  const accessTogglingRef = { current: new Set() };
  const notifications = [];
  const notify = (type, text) => { notifications.push({ type, text }); };
  const canAccess = overrides.canAccess ?? ((user, accessId) => Boolean(user && user.active && user.accessIds?.includes(accessId)));
  const atualizarAcesso = overrides.atualizarAcesso ?? vi.fn();

  function setAccesses(updater) {
    state.accesses = typeof updater === "function" ? updater(state.accesses) : updater;
  }

  function buildToggle() {
    return buildToggleAccessStatus({
      canAccess,
      currentUser: state.currentUser,
      accessTogglingRef,
      accesses: state.accesses,
      accessRemoteRef,
      setAccesses,
      dbReady: state.dbReady,
      atualizarAcesso,
      notify,
    });
  }

  function buildHandleRemoto() {
    return buildHandleAcessosRemoto({ accessRemoteRef, accessRemoteGenRef, setAccesses });
  }

  return {
    state,
    accessRemoteRef,
    accessRemoteGenRef,
    accessTogglingRef,
    notifications,
    notify,
    canAccess,
    atualizarAcesso,
    setAccesses,
    buildToggle,
    buildHandleRemoto,
    getAccess: (id) => state.accesses.find((a) => a.id === id),
  };
}

describe("Gate 3 — extração literal de App.jsx", () => {
  it("handleAcessosRemoto é extraído literalmente uma única vez e com assinatura (lista)", () => {
    expect(findFunctionDeclarations(ast, "handleAcessosRemoto")).toHaveLength(1);
    expect(HANDLE_ACESSOS_REMOTO_SRC).toContain("function handleAcessosRemoto(lista)");
    expect(HANDLE_ACESSOS_REMOTO_SRC).toContain("accessRemoteGenRef.current += 1");
  });

  it("toggleAccessStatus é extraído literalmente uma única vez e com assinatura async (aid)", () => {
    expect(findFunctionDeclarations(ast, "toggleAccessStatus")).toHaveLength(1);
    expect(TOGGLE_ACCESS_STATUS_SRC).toContain("async function toggleAccessStatus(aid)");
    expect(TOGGLE_ACCESS_STATUS_SRC).toContain("accessTogglingRef.current.delete(aid)");
  });
});

describe("T1–T4, T6–T8 — rollback e concorrência de toggleAccessStatus", () => {
  it("T1 — sucesso: estado otimista mantido, lock liberado, sem notify de erro", async () => {
    const h = createHarness({ accesses: [{ id: 1, active: false }] });
    h.atualizarAcesso.mockResolvedValue(undefined);
    const toggle = h.buildToggle();
    await toggle(1);
    expect(h.getAccess(1).active).toBe(true);
    expect(h.accessTogglingRef.current.has(1)).toBe(false);
    expect(h.notifications.filter((n) => n.type === "error")).toHaveLength(0);
    expect(h.atualizarAcesso).toHaveBeenCalledTimes(1);
    expect(h.atualizarAcesso).toHaveBeenCalledWith(1, { ativo: true });
  });

  it("T2 — falha simples: rollback para estado anterior, notify de erro, lock liberado", async () => {
    const h = createHarness({ accesses: [{ id: 1, active: false }] });
    h.atualizarAcesso.mockRejectedValue(new Error("falha db"));
    const toggle = h.buildToggle();
    await toggle(1);
    expect(h.getAccess(1).active).toBe(false);
    expect(h.accessTogglingRef.current.has(1)).toBe(false);
    expect(h.notifications.filter((n) => n.type === "error")).toHaveLength(1);
  });

  it("T3 — duplo clique: segunda operação sobre o mesmo ID é bloqueada, só uma persistência ativa", async () => {
    const h = createHarness({ accesses: [{ id: 1, active: false }] });
    const deferred = createDeferred();
    h.atualizarAcesso.mockImplementation(() => deferred.promise);
    const toggle = h.buildToggle();
    const p1 = toggle(1);
    const p2 = toggle(1);
    expect(h.atualizarAcesso).toHaveBeenCalledTimes(1);
    deferred.resolve(undefined);
    await Promise.all([p1, p2]);
    expect(h.accessTogglingRef.current.has(1)).toBe(false);
  });

  it("T4 — concorrência no mesmo ID: após o lock ser liberado, uma nova operação pode prosseguir", async () => {
    const h = createHarness({ accesses: [{ id: 1, active: false }] });
    const deferred1 = createDeferred();
    h.atualizarAcesso.mockImplementationOnce(() => deferred1.promise);
    let toggle = h.buildToggle();
    const p1 = toggle(1);
    expect(h.accessTogglingRef.current.has(1)).toBe(true);
    deferred1.resolve(undefined);
    await p1;
    expect(h.accessTogglingRef.current.has(1)).toBe(false);

    h.atualizarAcesso.mockResolvedValueOnce(undefined);
    toggle = h.buildToggle();
    await toggle(1);
    expect(h.atualizarAcesso).toHaveBeenCalledTimes(2);
    expect(h.getAccess(1).active).toBe(false);
  });

  it("T6 — IDs independentes: operações simultâneas em IDs diferentes não interferem entre si", async () => {
    const h = createHarness({ accesses: [{ id: 1, active: false }, { id: 2, active: false }] });
    const d1 = createDeferred();
    const d2 = createDeferred();
    h.atualizarAcesso.mockImplementation((aid) => (aid === 1 ? d1.promise : d2.promise));
    const toggle = h.buildToggle();
    const p1 = toggle(1);
    const p2 = toggle(2);
    expect(h.accessTogglingRef.current.has(1)).toBe(true);
    expect(h.accessTogglingRef.current.has(2)).toBe(true);
    d1.resolve(undefined);
    d2.reject(new Error("falha"));
    await Promise.all([p1, p2]);
    expect(h.getAccess(1).active).toBe(true);
    expect(h.getAccess(2).active).toBe(false);
    expect(h.accessTogglingRef.current.size).toBe(0);
  });

  it("T7 — notificações: erro notifica, sucesso não notifica, clique bloqueado não notifica", async () => {
    const hErro = createHarness({ accesses: [{ id: 1, active: false }] });
    hErro.atualizarAcesso.mockRejectedValue(new Error("x"));
    await hErro.buildToggle()(1);
    expect(hErro.notifications.filter((n) => n.type === "error")).toHaveLength(1);

    const hSucesso = createHarness({ accesses: [{ id: 1, active: false }] });
    hSucesso.atualizarAcesso.mockResolvedValue(undefined);
    await hSucesso.buildToggle()(1);
    expect(hSucesso.notifications).toHaveLength(0);

    const hBloqueado = createHarness({ accesses: [{ id: 1, active: false }] });
    const deferred = createDeferred();
    hBloqueado.atualizarAcesso.mockImplementation(() => deferred.promise);
    const toggle = hBloqueado.buildToggle();
    const p1 = toggle(1);
    const p2 = toggle(1);
    expect(hBloqueado.notifications).toHaveLength(0);
    deferred.resolve(undefined);
    await Promise.all([p1, p2]);
  });

  it("T8 — regressão básica: ativar e desativar preservando outros itens, lock liberado em finally", async () => {
    const h = createHarness({ accesses: [{ id: 1, active: false }, { id: 2, active: true }] });
    h.atualizarAcesso.mockResolvedValue(undefined);
    let toggle = h.buildToggle();
    await toggle(1);
    expect(h.getAccess(1).active).toBe(true);
    expect(h.getAccess(2).active).toBe(true);
    expect(h.accessTogglingRef.current.has(1)).toBe(false);

    toggle = h.buildToggle();
    await toggle(1);
    expect(h.getAccess(1).active).toBe(false);
    expect(h.getAccess(2).active).toBe(true);
    expect(h.accessTogglingRef.current.has(1)).toBe(false);
  });
});

describe("T5A–T5D, T9, T10 — interação entre toggleAccessStatus e eventos Realtime", () => {
  it("T5A — realtime diferente do otimista (após duas mudanças remotas): rollback não sobrescreve estado remoto", async () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    const deferred = createDeferred();
    h.atualizarAcesso.mockImplementation(() => deferred.promise);
    const toggle = h.buildToggle();
    const pending = toggle(1);
    expect(h.getAccess(1).active).toBe(true);
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    deferred.reject(new Error("falha db"));
    await pending;
    expect(h.getAccess(1).active).toBe(false);
    expect(h.accessRemoteRef.current.get(1).gen).toBe(2);
    expect(h.notifications.some((n) => n.type === "error")).toBe(true);
  });

  it("T5B — realtime igual ao otimista: estado remoto preservado, sem rollback", async () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    const deferred = createDeferred();
    h.atualizarAcesso.mockImplementation(() => deferred.promise);
    const toggle = h.buildToggle();
    const pending = toggle(1);
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    deferred.reject(new Error("falha db"));
    await pending;
    expect(h.getAccess(1).active).toBe(true);
    expect(h.accessRemoteRef.current.get(1).gen).toBe(1);
  });

  it("T5C — realtime após falha: evento remoto chega depois do rollback e prevalece", async () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    h.atualizarAcesso.mockRejectedValue(new Error("falha db"));
    const toggle = h.buildToggle();
    await toggle(1);
    expect(h.getAccess(1).active).toBe(false);
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    expect(h.getAccess(1).active).toBe(true);
  });

  it("T5D — realtime antes de sucesso: estado remoto prevalece mesmo com persistência bem-sucedida", async () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    const deferred = createDeferred();
    h.atualizarAcesso.mockImplementation(() => deferred.promise);
    const toggle = h.buildToggle();
    const pending = toggle(1);
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    deferred.resolve(undefined);
    await pending;
    expect(h.getAccess(1).active).toBe(false);
  });

  it("T9 — realtime de outro ID: A pode fazer rollback normalmente, B mantém o estado remoto", async () => {
    const h = createHarness({ accesses: [{ id: 1, active: false }, { id: 2, active: false }] });
    h.buildHandleRemoto()([{ id: 1, active: false }, { id: 2, active: false }]);
    const deferred = createDeferred();
    h.atualizarAcesso.mockImplementation((aid) => (aid === 1 ? deferred.promise : Promise.resolve()));
    const toggle = h.buildToggle();
    const pendingA = toggle(1);
    h.buildHandleRemoto()([{ id: 1, active: false }, { id: 2, active: true }]);
    expect(h.accessRemoteRef.current.get(1).gen).toBe(0);
    expect(h.accessRemoteRef.current.get(2).gen).toBe(1);
    deferred.reject(new Error("falha"));
    await pendingA;
    expect(h.getAccess(1).active).toBe(false);
    expect(h.getAccess(2).active).toBe(true);
  });

  it("T10 — eventos remotos repetidos durante operação pendente: estado final remoto correto", async () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    const deferred = createDeferred();
    h.atualizarAcesso.mockImplementation(() => deferred.promise);
    const toggle = h.buildToggle();
    const pending = toggle(1);
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    expect(h.accessRemoteRef.current.get(1).gen).toBe(1);
    deferred.resolve(undefined);
    await pending;
    expect(h.getAccess(1).active).toBe(true);
  });
});

describe("R1–R5 — bookkeeping de geração em handleAcessosRemoto", () => {
  it("R1 — evento igual ao snapshot: geração não incrementa", () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    const genBaseline = h.accessRemoteRef.current.get(1).gen;
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    expect(h.accessRemoteRef.current.get(1).gen).toBe(genBaseline);
    expect(h.accessRemoteRef.current.get(1).value).toBe(false);
  });

  it("R2 — evento diferente: geração incrementa e rollback obsoleto é suprimido", async () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    const genInicio = h.accessRemoteRef.current.get(1).gen;
    h.atualizarAcesso.mockRejectedValue(new Error("x"));
    const toggle = h.buildToggle();
    const pending = toggle(1);
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    expect(h.accessRemoteRef.current.get(1).gen).toBeGreaterThan(genInicio);
    await pending;
    expect(h.getAccess(1).active).toBe(true);
  });

  it("R3 — eventos repetidos: sem incrementos indevidos após a primeira mudança real", () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    const genAposMudanca = h.accessRemoteRef.current.get(1).gen;
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    expect(h.accessRemoteRef.current.get(1).gen).toBe(genAposMudanca);
    expect(h.accessRemoteRef.current.get(1).value).toBe(true);
  });

  it("R4 — isolamento por ID: geração de A é preservada quando apenas B muda", () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }, { id: 2, active: false }]);
    const genA = h.accessRemoteRef.current.get(1).gen;
    h.buildHandleRemoto()([{ id: 1, active: false }, { id: 2, active: true }]);
    expect(h.accessRemoteRef.current.get(1).gen).toBe(genA);
    expect(h.accessRemoteRef.current.get(2).gen).toBeGreaterThan(genA);
  });

  // R5 — evento atrasado. IMPORTANTE (limitação deliberada, ver relatório):
  // isto exercita apenas a lógica pura de handleAcessosRemoto sendo chamada
  // fora de ordem/mais tarde — NÃO substitui T11E e NÃO comprova o cleanup
  // de subscrição Realtime do useEffect real (unsubscribe em desmontagem).
  it("R5 — evento atrasado: handleAcessosRemoto permanece determinístico quando chamado tardiamente", async () => {
    const h = createHarness();
    h.buildHandleRemoto()([{ id: 1, active: false }]);
    const genBaseline = h.accessRemoteRef.current.get(1).gen;
    await new Promise((r) => setTimeout(r, 0));
    h.buildHandleRemoto()([{ id: 1, active: true }]);
    expect(h.accessRemoteRef.current.get(1).gen).toBeGreaterThan(genBaseline);
    expect(h.getAccess(1).active).toBe(true);
  });
});
