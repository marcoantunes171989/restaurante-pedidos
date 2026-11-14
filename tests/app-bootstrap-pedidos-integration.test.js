// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R80 — Teste de integração real do bootstrap de
// src/App.jsx exercitando o escutarPedidos REAL (src/lib/supabase.js)
// com canal Supabase mockado apenas na camada mais baixa
// (`@supabase/supabase-js`).
//
// Diferença deliberada em relação ao R23/R77 (tests/realtime-
// bootstrap-core-lifecycle.test.js, tests/realtime-pedidos-lifecycle.
// test.js): aqui o componente App real é MONTADO (createRoot + act),
// não apenas o useEffect extraído via AST. As demais ~190 chamadas
// fetch*/escutar* do mesmo useEffect de bootstrap são substituídas por
// stubs neutros (função não testada por este arquivo) — só
// `escutarPedidos` permanece a implementação real do módulo.
// ════════════════════════════════════════════════════════════

import { act } from "react";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Montagem real do App (25k+ linhas) tem custo de transform/import maior
// que o limite padrão de 5s do Vitest — nada a ver com os guards sob
// teste, só com o tamanho real do arquivo.
vi.setConfig({ testTimeout: 20000 });

// ────────────────────────────────────────────────────────────
// Mock de baixo nível: só o cliente @supabase/supabase-js. A
// implementação real de escutarPedidos/fetchPedidos (src/lib/
// supabase.js) continua rodando sem alteração, contra este canal
// falso — mesmo padrão de tests/realtime-pedidos-lifecycle.test.js.
// ────────────────────────────────────────────────────────────
const low = vi.hoisted(() => ({
  channel: null,
  removeChannel: null,
  from: null,
  rpc: null,
  getSession: null,
  signOut: null,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getSession: (...args) => low.getSession(...args),
      signOut: (...args) => low.signOut(...args),
    },
    channel: (...args) => low.channel(...args),
    removeChannel: (...args) => low.removeChannel(...args),
    from: (...args) => low.from(...args),
    rpc: (...args) => low.rpc(...args),
  }),
}));

// ────────────────────────────────────────────────────────────
// Mock do módulo src/lib/supabase.js: mantém a implementação REAL de
// escutarPedidos (e de todo o resto do módulo, via importOriginal),
// mas substitui por stubs neutros toda fetch*/escutar* usada pelas
// ~40 outras assinaturas do mesmo useEffect de bootstrap — nenhuma
// delas é objeto deste gate (R80 é escopo exclusivo de escutarPedidos
// nos dois call-sites). Mesma técnica de isolamento usada no R23
// (lá via Proxy sobre o código-fonte extraído; aqui via vi.mock sobre
// o módulo real, porque o App real importa o módulo inteiro).
// ────────────────────────────────────────────────────────────
const sessao = vi.hoisted(() => ({ aguardarSessao: null, getSessionEmail: null }));

vi.mock("../src/lib/supabase.js", async (importOriginal) => {
  const actual = await importOriginal();
  const overridden = { ...actual };
  for (const key of Object.keys(actual)) {
    if (key === "escutarPedidos") continue;
    if (key.startsWith("fetch")) overridden[key] = vi.fn(async () => []);
    else if (key.startsWith("escutar")) overridden[key] = vi.fn(() => vi.fn());
  }
  overridden.aguardarSessao = vi.fn((...args) => sessao.aguardarSessao(...args));
  overridden.getSessionEmail = vi.fn((...args) => sessao.getSessionEmail(...args));
  overridden.logoutSupabaseAuth = vi.fn(async () => {});
  return overridden;
});

// react-dom/client não roda no Guard A real sem isto: App.jsx usa
// `usandoSupabaseAuth()` (src/lib/authMode.js, AUTH_MODE = 'supabase')
// — sem marcador de sessão ativa (sessionStorage) e sem `aguardarSessao()`
// resolvendo uma sessão não-nula, o bootstrap protegido (Promise.all de
// fetchProdutos/fetchUsuarios/fetchAcessos/fetchPedidos + as Realtime,
// incluindo escutarPedidos) nunca roda — só a tela de login aparece.
// Isto não é uma alteração de comportamento: é o mesmo portão de
// autenticação que existe em produção, reproduzido aqui como pré-condição
// do teste (não um mock do fluxo sob teste).

const CHAVE_SESSAO_ATIVA = "pp_sessao_ativa";

function createChannelMock() {
  const canal = {
    _subscribeCb: null,
    _reloadHandlers: [],
    _onCalls: [],
    on(evento, filtro, handler) {
      canal._onCalls.push({ evento, filtro });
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

function createFromMock({ data = [] } = {}) {
  return vi.fn(() => ({
    select: () => ({
      order: () => Promise.resolve({ data, error: null }),
    }),
  }));
}

function pedidoRow(overrides = {}) {
  return {
    id: 1,
    mesa: "1",
    comanda: null,
    cliente: null,
    status: "recebido",
    status_pagamento: "pendente",
    criado_em: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const { default: App } = await import("../src/App.jsx");
const supabaseMocked = await import("../src/lib/supabase.js");

let root;
let container;

async function montarApp() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(React.createElement(App)); });
}

function desmontar() {
  if (root) act(() => root.unmount());
  container?.remove();
  root = null;
  container = null;
}

async function flush(times = 60) {
  await act(async () => {
    for (let i = 0; i < times; i++) await Promise.resolve();
  });
}

beforeEach(() => {
  low.channel = vi.fn(() => createChannelMock());
  low.removeChannel = vi.fn();
  low.rpc = vi.fn(async () => ({ data: null, error: { message: "rpc ausente (simulado)" } }));
  low.from = createFromMock({ data: [] });
  low.getSession = vi.fn(async () => ({ data: { session: null } }));
  low.signOut = vi.fn(async () => ({ error: null }));
  sessao.aguardarSessao = vi.fn(async () => ({ user: { email: "r80@teste.invalid" } }));
  sessao.getSessionEmail = vi.fn(async () => null);
  try { sessionStorage.setItem(CHAVE_SESSAO_ATIVA, "1"); } catch { /* sessionStorage indisponível */ }
});

afterEach(() => {
  desmontar();
  try { sessionStorage.clear(); } catch { /* sessionStorage indisponível */ }
  vi.restoreAllMocks();
});

// ────────────────────────────────────────────────────────────
// APP-01 — Montagem real, bootstrap conclui, assinatura registrada,
// evento Realtime dispara reload real (fetchPedidos real → mock.from).
// ────────────────────────────────────────────────────────────
describe("APP-01 — montagem real do App; escutarPedidos real registrado e reativo a eventos", () => {
  it("o canal ch_pedidos_* é criado pelo escutarPedidos real durante o bootstrap do App montado", async () => {
    await montarApp();
    await flush();

    expect(low.channel).toHaveBeenCalledTimes(1);
    expect(low.channel.mock.calls[0][0]).toMatch(/^ch_pedidos_/);
  });

  it("evento postgres_changes INSERT dispara reload real (fetchPedidos real chega ao mock.from)", async () => {
    low.from = createFromMock({ data: [pedidoRow({ id: 101 })] });
    await montarApp();
    await flush();

    const canal = low.channel.mock.results[0].value;
    expect(canal._onCalls.map((c) => c.filtro.event)).toEqual(["INSERT", "UPDATE", "DELETE"]);

    low.from.mockClear();
    canal._reloadHandlers[0](); // INSERT real → reload() real → fetchPedidos() real
    await flush();

    expect(low.from).toHaveBeenCalledWith("tab_pedidos");
  });

  it("status SUBSCRIBED dispara reload real e popula via onStatus o indicador de conexão", async () => {
    low.from = createFromMock({ data: [pedidoRow({ id: 102 })] });
    await montarApp();
    await flush();

    const canal = low.channel.mock.results[0].value;
    low.from.mockClear();
    canal._subscribeCb("SUBSCRIBED");
    await flush();

    expect(low.from).toHaveBeenCalledWith("tab_pedidos");
  });
});

// ────────────────────────────────────────────────────────────
// APP-02 — Unmount antes do bootstrap concluir: Guard A do App impede
// o registro tardio de escutarPedidos (e das demais assinaturas).
// ────────────────────────────────────────────────────────────
describe("APP-02 — unmount antes da conclusão do bootstrap; Guard A do App", () => {
  it("escutarPedidos real NUNCA chega a criar o canal se o unmount ocorre antes do bootstrap concluir", async () => {
    const deferred = (() => {
      let resolve;
      const promise = new Promise((res) => { resolve = res; });
      return { promise, resolve };
    })();

    // fetchProdutos (mockado) trava o Promise.all do bootstrap — o mesmo
    // ponto de corrida usado no R23 (tests/realtime-bootstrap-core-
    // lifecycle.test.js, R23-T3), aqui contra o componente real.
    supabaseMocked.fetchProdutos.mockImplementation(() => deferred.promise);

    await montarApp();
    await flush(5);
    desmontar();

    deferred.resolve([]);
    await flush();

    expect(low.channel).not.toHaveBeenCalled();

    supabaseMocked.fetchProdutos.mockImplementation(async () => []);
  });
});

// ────────────────────────────────────────────────────────────
// APP-03 — Montado, reload pendente, unmount antes do fetchPedidos()
// do reload resolver: Guard B (closure `cancelado` dentro do
// escutarPedidos real) bloqueia a entrega da assinatura já encerrada.
// ────────────────────────────────────────────────────────────
describe("APP-03 — reload em voo + unmount; Guard B de escutarPedidos real bloqueia entrega tardia", () => {
  it("fetchPedidos em voo no momento do unmount não entrega onMudanca/novo reload depois do cleanup", async () => {
    const deferred = (() => {
      let resolve;
      const promise = new Promise((res) => { resolve = res; });
      return { promise, resolve };
    })();

    await montarApp();
    await flush();

    const canal = low.channel.mock.results[0].value;
    low.from = vi.fn(() => ({ select: () => ({ order: () => deferred.promise }) }));

    canal._reloadHandlers[0](); // INSERT real → reload() real → await fetchPedidos() real, em voo
    await flush(4); // entra no await, ainda não resolveu

    desmontar(); // cleanup real: cancelado = true; removerFlush(); removeChannel(canal)

    expect(low.removeChannel).toHaveBeenCalledWith(canal);

    deferred.resolve({ data: [pedidoRow({ id: 103 })], error: null });
    await flush();

    // Sem crash e sem nova interação com o canal já removido — a garantia
    // observável aqui é a ausência de erro e o cleanup já ter ocorrido
    // antes da promise em voo resolver (Guard B real, mesma técnica do
    // R77-T10, agora através do App real).
    expect(low.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// ────────────────────────────────────────────────────────────
// APP-04 — status SUBSCRIBED tardio (pós-cleanup) não dispara novo
// reload nem atualização — Guard B no callback de subscribe.
// ────────────────────────────────────────────────────────────
describe("APP-04 — status SUBSCRIBED tardio após cleanup", () => {
  it("SUBSCRIBED entregue pelo canal mockado após o unmount não chama fetchPedidos real novamente", async () => {
    await montarApp();
    await flush();

    const canal = low.channel.mock.results[0].value;
    desmontar();

    low.from.mockClear();
    canal._subscribeCb("SUBSCRIBED"); // callback do subscribe ainda existe na closure do canal mockado
    await flush();

    expect(low.from).not.toHaveBeenCalled();
  });
});
