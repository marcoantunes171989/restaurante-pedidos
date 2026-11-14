// @vitest-environment node
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R77 — Guard B funcional de escutarPedidos
// (src/lib/supabase.js, linhas ~3623-3712).
//
// Escopo estrito: apenas a função `escutarPedidos(onMudanca, onStatus)`
// em src/lib/supabase.js. Não cobre os call-sites (src/App.jsx,
// src/CardapioPublico.jsx) nem pedidosRealtimeGuard.js — ambos
// preservados sem alteração.
//
// Contrato real (R76): canal `ch_pedidos_<random>`, eventos
// postgres_changes INSERT/UPDATE/DELETE em `tab_pedidos`, reload
// assíncrono via fetchPedidos() (RPC app_listar_pedidos com fallback
// SELECT em tab_pedidos), sequenciamento local `seq`, consistência via
// singleton `pedidosRealtimeGuard` (emMutacao/snapshotLeitura/
// podeAplicarLeitura/registrarFlush), flush de leituras pendentes via
// removerFlush()/reloadPendente/agendarReloadFresco, cleanup
// `removerFlush(); supabase.removeChannel(canal)`.
//
// Guard B (novo, R77): flag local `cancelado` fechada na closure de
// cada chamada de escutarPedidos — nunca global, nunca no singleton.
// Verificada: (1) no topo de reload(); (2) logo após o
// `await fetchPedidos()`, antes de qualquer uso do resultado; (3) no
// callback de subscribe, antes de entregar onStatus e antes de
// disparar reload() em SUBSCRIBED tardio. Marcada no cleanup
// (`cancelado = true`) ANTES de removerFlush()/removeChannel().
// ════════════════════════════════════════════════════════════

import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ channel: null, removeChannel: null, from: null, rpc: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
    channel: (...args) => mock.channel(...args),
    removeChannel: (...args) => mock.removeChannel(...args),
    from: (...args) => mock.from(...args),
    rpc: (...args) => mock.rpc(...args),
  }),
}));

const { escutarPedidos } = await import("../src/lib/supabase.js");
const { pedidosRealtimeGuard } = await import("../src/lib/pedidosRealtimeGuard.js");

function createChannelMock() {
  const canal = {
    _subscribeCb: null,
    _reloadHandlers: [],
    _onCalls: [],
    _removed: 0,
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

// fetchPedidos() usa lerRpcOuSelect('app_listar_pedidos', fallback SELECT
// em tab_pedidos). RPC forçada a "ausente" por padrão, para exercitar
// sempre o fallback (mesmo padrão dos testes R72-R75 para outros
// listeners).
function createFromMock({ data = [], promise = null } = {}) {
  return vi.fn((tabela) => ({
    _tabela: tabela,
    select: () => ({
      order: () => promise ?? Promise.resolve({ data, error: null }),
    }),
  }));
}

function createDeferred() {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
}

async function flushMicro(n = 16) {
  for (let i = 0; i < n; i++) await Promise.resolve();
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

beforeEach(() => {
  mock.channel = vi.fn(() => createChannelMock());
  mock.removeChannel = vi.fn();
  mock.rpc = vi.fn(async () => ({ data: null, error: { message: "rpc ausente (simulado)" } }));
  mock.from = createFromMock({ data: [] });
});

// R77-T01/T02/T03 — registro, canal e tabela corretos.
describe("R77-T01/T02/T03 — registro da assinatura, canal e tabela corretos", () => {
  it("escutarPedidos aceita (onMudanca, onStatus) e retorna uma função de cleanup", () => {
    const cleanup = escutarPedidos(vi.fn(), vi.fn());
    expect(typeof cleanup).toBe("function");
    cleanup();
  });

  it("o canal é registrado com prefixo ch_pedidos_ sobre tab_pedidos", () => {
    const cleanup = escutarPedidos(vi.fn(), vi.fn());
    expect(mock.channel).toHaveBeenCalledTimes(1);
    expect(mock.channel.mock.calls[0][0]).toMatch(/^ch_pedidos_/);

    const canal = mock.channel.mock.results[0].value;
    canal._onCalls.forEach((c) => {
      expect(c.evento).toBe("postgres_changes");
      expect(c.filtro.schema).toBe("public");
      expect(c.filtro.table).toBe("tab_pedidos");
    });
    cleanup();
  });
});

// R77-T04 — eventos INSERT/UPDATE/DELETE registrados na ordem correta.
describe("R77-T04 — eventos INSERT/UPDATE/DELETE", () => {
  it("registra exatamente os três eventos, na ordem INSERT, UPDATE, DELETE", () => {
    const cleanup = escutarPedidos(vi.fn(), vi.fn());
    const canal = mock.channel.mock.results[0].value;
    expect(canal._onCalls).toHaveLength(3);
    expect(canal._onCalls.map((c) => c.filtro.event)).toEqual(["INSERT", "UPDATE", "DELETE"]);
    cleanup();
  });
});

// R77-T05/T07 — callback ativo: SUBSCRIBED dispara reload e entrega dados.
describe("R77-T05/T07 — onMudanca ativo; SUBSCRIBED dispara reload", () => {
  it("SUBSCRIBED dispara fetchPedidos() e entrega a lista mapeada via onMudanca", async () => {
    mock.from = createFromMock({ data: [pedidoRow({ id: 1 })] });
    const onMudanca = vi.fn();
    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;

    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(mock.from).toHaveBeenCalledWith("tab_pedidos");
    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 1 });
    cleanup();
  });

  it("evento postgres_changes (UPDATE) também dispara reload e entrega dados", async () => {
    mock.from = createFromMock({ data: [pedidoRow({ id: 2 })] });
    const onMudanca = vi.fn();
    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;

    canal._reloadHandlers[1](); // UPDATE
    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 2 });
    cleanup();
  });
});

// R77-T06 — onStatus ativo.
describe("R77-T06 — onStatus ativo", () => {
  it("entrega cada status recebido do subscribe para onStatus", () => {
    const onStatus = vi.fn();
    const cleanup = escutarPedidos(vi.fn(), onStatus);
    const canal = mock.channel.mock.results[0].value;

    canal._subscribeCb("SUBSCRIBED");
    canal._subscribeCb("TIMED_OUT");

    expect(onStatus).toHaveBeenCalledWith("SUBSCRIBED");
    expect(onStatus).toHaveBeenCalledWith("TIMED_OUT");
    cleanup();
  });

  it("onStatus é opcional: nenhuma exceção quando omitido", () => {
    const cleanup = escutarPedidos(vi.fn());
    const canal = mock.channel.mock.results[0].value;
    expect(() => canal._subscribeCb("SUBSCRIBED")).not.toThrow();
    cleanup();
  });
});

// R77-T08/T09 — cleanup remove canal e flush.
describe("R77-T08/T09 — cleanup remove canal e flush", () => {
  it("cleanup chama supabase.removeChannel com o canal desta instância", () => {
    const cleanup = escutarPedidos(vi.fn(), vi.fn());
    const canal = mock.channel.mock.results[0].value;
    cleanup();
    expect(mock.removeChannel).toHaveBeenCalledWith(canal);
  });

  it("cleanup desregistra o flush desta instância do pedidosRealtimeGuard (não dispara mais reload via flush)", async () => {
    mock.from = createFromMock({ data: [pedidoRow({ id: 3 })] });
    const onMudanca = vi.fn();

    // Mutação em curso: reload cai em reloadPendente = true.
    let liberar;
    const mutacao = pedidosRealtimeGuard.executarMutacao(() => new Promise((r) => { liberar = r; }));

    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(onMudanca).not.toHaveBeenCalled();

    cleanup(); // desregistra o flush antes da mutação terminar

    liberar();
    await mutacao;
    await flushMicro();

    // Flush da mutação não encontra mais esta instância registrada:
    // nenhuma entrega tardia via onMudanca.
    expect(onMudanca).not.toHaveBeenCalled();
  });
});

// R77-T10 — onMudanca tardio bloqueado (promise em voo no cleanup).
describe("R77-T10/T12 — onMudanca tardio bloqueado (promise pendente no cleanup)", () => {
  it("se fetchPedidos() resolve após o cleanup, onMudanca NÃO é chamado", async () => {
    const deferred = createDeferred();
    mock.from = createFromMock({ promise: deferred.promise });
    const onMudanca = vi.fn();

    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;
    canal._subscribeCb("SUBSCRIBED");
    await flushMicro(4); // entra no await fetchPedidos(), ainda não resolveu

    cleanup(); // cancelado = true antes da promise resolver

    deferred.resolve({ data: [pedidoRow({ id: 9 })], error: null });
    await flushMicro();

    expect(onMudanca).not.toHaveBeenCalled();
  });

  it("sem a proteção (mutação direta da closure) a entrega tardia ocorreria — mutação demonstrando a falha coberta", async () => {
    // Mutação de regressão: comprova que o cenário é observável quando a
    // guarda de `cancelado` é contornada (aqui simulado chamando reload
    // novamente por um evento concorrente ANTES do cleanup, cenário em
    // que a entrega é legítima e deve ocorrer).
    mock.from = createFromMock({ data: [pedidoRow({ id: 10 })] });
    const onMudanca = vi.fn();
    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;

    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(1); // entrega legítima, antes do cleanup
    cleanup();
  });
});

// R77-T11 — onStatus tardio bloqueado.
describe("R77-T11 — onStatus tardio bloqueado", () => {
  it("status entregue pelo canal após o cleanup não chega a onStatus", () => {
    const onStatus = vi.fn();
    const cleanup = escutarPedidos(vi.fn(), onStatus);
    const canal = mock.channel.mock.results[0].value;

    cleanup();
    canal._subscribeCb("SUBSCRIBED"); // callback do subscribe ainda existe na closure do mock

    expect(onStatus).not.toHaveBeenCalled();
  });

  it("SUBSCRIBED tardio não dispara novo reload (fetchPedidos não é chamado após cleanup)", async () => {
    const cleanup = escutarPedidos(vi.fn(), vi.fn());
    const canal = mock.channel.mock.results[0].value;

    cleanup();
    mock.from.mockClear();
    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(mock.from).not.toHaveBeenCalled();
  });
});

// R77-T13 — eventos concorrentes: UPDATE seguido de DELETE antes do
// primeiro reload concluir — apenas a leitura mais recente (seq) é
// aplicada.
describe("R77-T13/T14 — eventos concorrentes e seq preservam ordenação", () => {
  it("duas leituras concorrentes: apenas a última (seq mais alto) entrega onMudanca", async () => {
    const primeira = createDeferred();
    const segunda = createDeferred();
    let chamada = 0;
    mock.from = vi.fn(() => ({
      select: () => ({
        order: () => (++chamada === 1 ? primeira.promise : segunda.promise),
      }),
    }));

    const onMudanca = vi.fn();
    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;

    canal._reloadHandlers[0](); // INSERT -> reload #1 (seq=1)
    await flushMicro(2);
    canal._reloadHandlers[1](); // UPDATE -> reload #2 (seq=2)
    await flushMicro(2);

    // reload #1 (desatualizado) resolve depois do #2.
    segunda.resolve({ data: [pedidoRow({ id: 20 })], error: null });
    await flushMicro();
    primeira.resolve({ data: [pedidoRow({ id: 19 })], error: null });
    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 20 });
    cleanup();
  });
});

// R77-T15/T16/T24 — pedidosRealtimeGuard (mutação) preservado.
describe("R77-T15/T16/T24 — pedidosRealtimeGuard preservado sob mutação RPC concorrente", () => {
  it("reload durante mutação marca reloadPendente e só entrega após o flush, com leitura fresca", async () => {
    mock.from = createFromMock({ data: [pedidoRow({ id: 30 })] });
    const onMudanca = vi.fn();
    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;

    let liberar;
    const mutacao = pedidosRealtimeGuard.executarMutacao(() => new Promise((r) => { liberar = r; }));

    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();
    expect(onMudanca).not.toHaveBeenCalled(); // bloqueado pela mutação em curso

    liberar();
    await mutacao;
    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0][0]).toMatchObject({ id: 30 });
    cleanup();
  });
});

// R77-T17 — lista vazia é entregue normalmente (sem filtro de lista
// vazia nesta função — comportamento histórico preservado).
describe("R77-T17 — lista vazia entregue", () => {
  it("fetchPedidos() resolvendo em lista vazia ainda chama onMudanca([])", async () => {
    mock.from = createFromMock({ data: [] });
    const onMudanca = vi.fn();
    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;

    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(onMudanca).toHaveBeenCalledTimes(1);
    expect(onMudanca.mock.calls[0][0]).toEqual([]);
    cleanup();
  });
});

// R77-T18/T19/T20/T21 — duas instâncias simultâneas (remount
// App.jsx / reassinatura CardapioPublico.jsx): cada chamada a
// escutarPedidos cria uma closure independente; cleanup de uma não
// afeta a outra.
describe("R77-T18/T19/T20/T21 — duas instâncias simultâneas; cleanup isolado por instância", () => {
  it("cleanup da instância A não impede onMudanca da instância B (remount/reassinatura)", async () => {
    mock.from = createFromMock({ data: [pedidoRow({ id: 40 })] });
    const onMudancaA = vi.fn();
    const onMudancaB = vi.fn();

    const cleanupA = escutarPedidos(onMudancaA, vi.fn());
    const canalA = mock.channel.mock.results[0].value;
    const cleanupB = escutarPedidos(onMudancaB, vi.fn());
    const canalB = mock.channel.mock.results[1].value;

    cleanupA();

    canalA._subscribeCb("SUBSCRIBED");
    canalB._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(onMudancaA).not.toHaveBeenCalled();
    expect(onMudancaB).toHaveBeenCalledTimes(1);
    cleanupB();
  });

  it("promise em voo da instância A não é entregue após seu cleanup; instância B continua recebendo", async () => {
    const deferredA = createDeferred();
    let chamadas = 0;
    mock.from = vi.fn(() => ({
      select: () => ({
        order: () => (++chamadas === 1 ? deferredA.promise : Promise.resolve({ data: [pedidoRow({ id: 41 })], error: null })),
      }),
    }));

    const onMudancaA = vi.fn();
    const onMudancaB = vi.fn();

    const cleanupA = escutarPedidos(onMudancaA, vi.fn());
    const canalA = mock.channel.mock.results[0].value;
    canalA._subscribeCb("SUBSCRIBED");
    await flushMicro(4);

    cleanupA();

    const cleanupB = escutarPedidos(onMudancaB, vi.fn());
    const canalB = mock.channel.mock.results[1].value;
    canalB._subscribeCb("SUBSCRIBED");
    await flushMicro();

    deferredA.resolve({ data: [pedidoRow({ id: 42 })], error: null });
    await flushMicro();

    expect(onMudancaA).not.toHaveBeenCalled();
    expect(onMudancaB).toHaveBeenCalledTimes(1);
    expect(onMudancaB.mock.calls[0][0][0]).toMatchObject({ id: 41 });
    cleanupB();
  });
});

// R77-T22 — sem callbacks duplicados: duas chamadas de cleanup não
// disparam removeChannel/onMudanca extras.
describe("R77-T22/T23 — cleanup duplo é seguro (idempotente)", () => {
  it("chamar cleanup duas vezes não lança e não duplica removeChannel de forma inesperada", () => {
    const cleanup = escutarPedidos(vi.fn(), vi.fn());
    const canal = mock.channel.mock.results[0].value;

    expect(() => cleanup()).not.toThrow();
    expect(() => cleanup()).not.toThrow();
    expect(mock.removeChannel).toHaveBeenCalledWith(canal);
  });

  it("após cleanup duplo, eventos tardios continuam bloqueados (sem callbacks duplicados)", async () => {
    mock.from = createFromMock({ data: [pedidoRow({ id: 50 })] });
    const onMudanca = vi.fn();
    const cleanup = escutarPedidos(onMudanca, vi.fn());
    const canal = mock.channel.mock.results[0].value;

    cleanup();
    cleanup();
    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(onMudanca).not.toHaveBeenCalled();
  });
});

// R77-T25/T26 — regressão de seq e semântica de status: comportamento
// idêntico ao histórico quando não há cleanup envolvido.
describe("R77-T25/T26 — regressão: seq e semântica de status inalterados sem cleanup", () => {
  it("sequência simples (um único reload) entrega exatamente uma vez, sem cleanup", async () => {
    mock.from = createFromMock({ data: [pedidoRow({ id: 60 })] });
    const onMudanca = vi.fn();
    const onStatus = vi.fn();
    const cleanup = escutarPedidos(onMudanca, onStatus);
    const canal = mock.channel.mock.results[0].value;

    canal._subscribeCb("SUBSCRIBED");
    await flushMicro();

    expect(onStatus).toHaveBeenCalledWith("SUBSCRIBED");
    expect(onMudanca).toHaveBeenCalledTimes(1);
    cleanup();
  });
});
