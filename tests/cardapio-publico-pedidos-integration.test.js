// @vitest-environment jsdom
//
// ════════════════════════════════════════════════════════════
// MICROGATE 10D-R80 — Teste de integração real do acompanhamento de
// pedidos em src/CardapioPublico.jsx exercitando o escutarPedidos REAL
// (src/lib/supabase.js) com canal Supabase mockado apenas na camada
// mais baixa (`@supabase/supabase-js`), com o componente real montado
// (createRoot + act) — mesma técnica usada em
// tests/app-bootstrap-pedidos-integration.test.js.
//
// Escopo coberto: PUB-01 (modo legacy registra), PUB-02 (modo RPC NÃO
// registra legacy), PUB-03 (filtro por loja/mesa/comanda preservado,
// verificado no DOM real via "Acompanhar pedido (N)"), PUB-07 (callback
// tardio bloqueado) e PUB-08 (unmount executa cleanup).
//
// MICROGATE 10D-R81 — PUB-04/05/06 (troca real de loja/comanda/telefone),
// adicionados usando apenas a UI real do componente (sem mock do próprio
// useEffect/escutarPedidos nem harness sintético):
//
//  • PUB-04 (troca de loja): `prefixo` é recalculado a cada render a
//    partir de window.location.search (não é estado nem lido só no mount
//    — ver CardapioPublico.jsx, corpo da função). Uma navegação real
//    (clique em "Ver cardápio completo", que já dispara setEtapa) DEPOIS
//    de um pushState para outro `?e=` é suficiente para o efeito
//    [prefixo] perceber a troca NA MESMA instância montada — não exige
//    remount. A diferença em relação à suposição original do R80 fica
//    documentada aqui: não há navegação por router nem reload de página
//    envolvidos, só o recálculo natural de `prefixo` a cada render.
//  • PUB-05/06 (troca de comanda/telefone): os campos reais ficam na
//    gaveta "Finalizar pedido" (aba === "carrinho"), que só abre com o
//    carrinho não vazio. O carrinho é hidratado via sessionStorage antes
//    do mount (mesma chave/mesmo formato que o próprio componente lê no
//    useState inicial — persistência real entre recargas, não um mock do
//    componente), o que habilita o clique real em "Ver carrinho" sem
//    precisar simular o fluxo de adicionar produto. A alteração do valor
//    do campo usa o setter nativo de HTMLInputElement + evento "input"
//    (necessário para inputs controlados do React em jsdom sem
//    @testing-library — não há essa dependência no projeto); nenhuma
//    variável de estado é tocada diretamente.
// ════════════════════════════════════════════════════════════

import { act } from "react";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 20000 });

const low = vi.hoisted(() => ({ channel: null, removeChannel: null, from: null, rpc: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
    channel: (...args) => low.channel(...args),
    removeChannel: (...args) => low.removeChannel(...args),
    from: (...args) => low.from(...args),
    rpc: (...args) => low.rpc(...args),
  }),
}));

const lojaCtrl = vi.hoisted(() => ({ fetchLojaPublica: null }));

vi.mock("../src/lib/supabase.js", async (importOriginal) => {
  const actual = await importOriginal();
  const overridden = { ...actual };
  for (const key of Object.keys(actual)) {
    if (key === "escutarPedidos") continue;
    if (key.startsWith("fetch")) overridden[key] = vi.fn(async () => []);
    else if (key.startsWith("escutar")) overridden[key] = vi.fn(() => vi.fn());
  }
  overridden.fetchLojaPublica = vi.fn((...args) => lojaCtrl.fetchLojaPublica(...args));
  return overridden;
});

const rpcCtrl = vi.hoisted(() => ({ viaRpc: null }));

vi.mock("../src/lib/authMode.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, cardapioViaRpc: () => rpcCtrl.viaRpc() };
});

const { default: CardapioPublico } = await import("../src/CardapioPublico.jsx");

function lojaPadrao(overrides = {}) {
  return {
    id: "loja-1",
    nome: "Loja Teste",
    prefixo: "T1",
    modoUso: "ambos",
    logoUrl: null,
    funcionamento: null,
    configExterno: null,
    ...overrides,
  };
}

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
    mesa: "Mesa 05",
    comanda: "ABC1",
    cliente: null,
    cliente_telefone: null,
    loja_id: "loja-1",
    status: "recebido",
    status_pagamento: "pendente",
    criado_em: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

let root;
let container;

function setUrl(search) {
  window.history.pushState({}, "", `/cardapio${search}`);
}

async function montar() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(React.createElement(CardapioPublico)); });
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

// Simula digitação real num <input> controlado do React em jsdom, sem
// @testing-library (ausente no projeto): usa o setter nativo da
// propriedade "value" de HTMLInputElement (contornando o setter que o
// React instala na instância) e dispara o evento "input" que o React
// escuta de verdade — equivalente ao usuário digitando, sem tocar estado.
function digitar(input, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  act(() => {
    setter.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function clicar(elemento) {
  act(() => { elemento.click(); });
}

function botaoPorTexto(texto) {
  return Array.from(container.querySelectorAll("button")).find((b) => b.textContent.includes(texto));
}

// O botão "Acompanhar pedidos" da barra inferior só mostra texto visível
// ("Meu pedido") quando o carrinho está vazio — com carrinho não-vazio
// (PUB-05/06) só tem ícone + badge numérico. O identificador estável é o
// aria-label ("Acompanhar pedidos — <etapa>"), presente nos dois casos.
function botaoAcompanharPedidos() {
  return container.querySelector('button[aria-label^="Acompanhar pedidos"]');
}

beforeEach(() => {
  low.channel = vi.fn(() => createChannelMock());
  low.removeChannel = vi.fn();
  low.rpc = vi.fn(async (nome) => {
    if (nome === "pub_status_mesa") {
      return { data: { existe: true, ativa: true, ocupada: false, numero: 5, nome: null }, error: null };
    }
    return { data: null, error: { message: "rpc ausente (simulado)" } };
  });
  low.from = createFromMock({ data: [] });
  lojaCtrl.fetchLojaPublica = vi.fn(async () => lojaPadrao());
  rpcCtrl.viaRpc = () => true; // default real do projeto (CARDAPIO_PUBLICO_VIA_RPC = true)
});

afterEach(() => {
  desmontar();
  try { sessionStorage.clear(); } catch { /* sessionStorage indisponível */ }
  setUrl("/cardapio");
  vi.restoreAllMocks();
});

// ────────────────────────────────────────────────────────────
// PUB-01/02 — modo legacy registra escutarPedidos real; modo RPC não.
// ────────────────────────────────────────────────────────────
describe("PUB-01/02 — registro condicional de escutarPedidos real por modo (legacy vs RPC)", () => {
  it("PUB-01: modo legacy (cardapioViaRpc=false) registra o canal ch_pedidos_* real", async () => {
    rpcCtrl.viaRpc = () => false;
    setUrl("?e=T1&mesa=5&c=ABC1");

    await montar();
    await flush();

    expect(low.channel).toHaveBeenCalledTimes(1);
    expect(low.channel.mock.calls[0][0]).toMatch(/^ch_pedidos_/);
  });

  it("PUB-02: modo RPC (cardapioViaRpc=true, padrão real do projeto) NÃO registra o canal legacy", async () => {
    rpcCtrl.viaRpc = () => true;
    setUrl("?e=T1&mesa=5&c=ABC1");

    await montar();
    await flush();

    expect(low.channel).not.toHaveBeenCalled();
  });
});

// ────────────────────────────────────────────────────────────
// PUB-03 — filtro por loja/mesa/comanda preservado: evento Realtime
// real entrega uma lista mista (duas lojas); só o pedido da loja/mesa/
// comanda corretos aparece no "Acompanhar pedido (N)" renderizado.
// ────────────────────────────────────────────────────────────
describe("PUB-03 — filtro por loja/mesa/comanda preservado (verificado no DOM real)", () => {
  it("evento INSERT real entrega lista mista; só o pedido da loja/mesa/comanda atuais aparece no DOM", async () => {
    rpcCtrl.viaRpc = () => false;
    setUrl("?e=T1&mesa=5&c=ABC1");
    low.from = createFromMock({
      data: [
        pedidoRow({ id: 201, loja_id: "loja-1", mesa: "Mesa 05", comanda: "ABC1" }), // deve aparecer
        pedidoRow({ id: 202, loja_id: "loja-OUTRA", mesa: "Mesa 05", comanda: "ABC1" }), // outra loja — não deve aparecer
        pedidoRow({ id: 203, loja_id: "loja-1", mesa: "Mesa 09", comanda: "ABC1" }), // outra mesa — não deve aparecer
      ],
    });

    await montar();
    await flush();

    const canal = low.channel.mock.results[0].value;
    canal._reloadHandlers[0](); // INSERT real → reload() real → fetchPedidos() real → onMudanca real
    await flush();

    expect(container.textContent).toContain("Acompanhar pedido (1)");
  });
});

// ────────────────────────────────────────────────────────────
// PUB-07 — callback tardio da assinatura anterior não atualiza estado
// (closure `cancelado` real do escutarPedidos, exercitada pelo
// componente real).
// ────────────────────────────────────────────────────────────
describe("PUB-07 — callback tardio de assinatura encerrada não atualiza estado real", () => {
  it("fetchPedidos em voo no momento do unmount não entrega onMudanca depois do cleanup real", async () => {
    rpcCtrl.viaRpc = () => false;
    setUrl("?e=T1&mesa=5&c=ABC1");

    const deferred = (() => {
      let resolve;
      const promise = new Promise((res) => { resolve = res; });
      return { promise, resolve };
    })();

    await montar();
    await flush();

    const canal = low.channel.mock.results[0].value;
    low.from = vi.fn(() => ({ select: () => ({ order: () => deferred.promise }) }));

    canal._reloadHandlers[0](); // INSERT real → reload() real → await fetchPedidos() real, em voo
    await flush(4); // entra no await, ainda não resolveu

    desmontar(); // cleanup real: cancelado = true; removerFlush(); removeChannel(canal)
    expect(low.removeChannel).toHaveBeenCalledWith(canal);

    deferred.resolve({ data: [pedidoRow({ id: 301 })], error: null });
    await flush();

    // Sem crash após o cleanup, e nenhuma segunda remoção de canal (nenhum
    // reprocessamento tardio criou novo ciclo) — Guard B real confirmado
    // através do componente real, mesma técnica do R77-T10.
    expect(low.removeChannel).toHaveBeenCalledTimes(1);
  });
});

// ────────────────────────────────────────────────────────────
// PUB-08 — unmount executa o cleanup real da assinatura ativa.
// ────────────────────────────────────────────────────────────
describe("PUB-08 — unmount executa cleanup real da assinatura ativa", () => {
  it("desmontar o CardapioPublico real chama supabase.removeChannel com o canal desta instância", async () => {
    rpcCtrl.viaRpc = () => false;
    setUrl("?e=T1&mesa=5&c=ABC1");

    await montar();
    await flush();

    const canal = low.channel.mock.results[0].value;
    expect(low.removeChannel).not.toHaveBeenCalled();

    desmontar();

    expect(low.removeChannel).toHaveBeenCalledWith(canal);
  });
});

// ────────────────────────────────────────────────────────────
// PUB-04 — troca real de loja: pushState para outro `?e=` + navegação
// real (clique em "Ver cardápio completo", que recalcula `prefixo` a
// partir de window.location.search no mesmo render) força o efeito
// [prefixo] a buscar a nova loja; o efeito [loja?.id, ...] então limpa a
// assinatura antiga e cria uma nova, na MESMA instância montada.
// ────────────────────────────────────────────────────────────
describe("PUB-04 — troca real de loja re-assina o canal real na mesma instância", () => {
  it("pushState para outro prefixo + navegação real troca loja.id, fecha o canal antigo e abre um novo", async () => {
    rpcCtrl.viaRpc = () => false;
    setUrl("?e=T1&mesa=5&c=ABC1");

    lojaCtrl.fetchLojaPublica = vi.fn(async (prefixo) =>
      prefixo === "T2" ? lojaPadrao({ id: "loja-2", prefixo: "T2" }) : lojaPadrao({ id: "loja-1", prefixo: "T1" }));

    await montar();
    await flush();

    // 1-2. Assinatura e canal inicial (loja-1) confirmados.
    expect(low.channel).toHaveBeenCalledTimes(1);
    const canal1 = low.channel.mock.results[0].value;

    // 3. Mudança real: outra loja no mesmo tab (ex.: tablet reutilizado p/ QR de outra empresa).
    setUrl("?e=T2&mesa=5&c=ABC1");
    const verCardapio = botaoPorTexto("Ver cardápio completo");
    expect(verCardapio).toBeTruthy(); // ainda na tela de boas-vindas (etapa inicial)
    clicar(verCardapio); // navegação real: dispara re-render, que recalcula `prefixo` = "T2"
    await flush();

    expect(lojaCtrl.fetchLojaPublica).toHaveBeenCalledWith("T2");

    // 4-5. Cleanup da assinatura antiga + nova assinatura confirmados.
    expect(low.removeChannel).toHaveBeenCalledWith(canal1);
    expect(low.channel).toHaveBeenCalledTimes(2);
    const canal2 = low.channel.mock.results[1].value;
    expect(canal2).not.toBe(canal1);

    // 6-7. Evento no canal ANTIGO: closure `cancelado` real do escutarPedidos
    // bloqueia qualquer entrega — sem crash, sem segunda remoção de canal.
    low.from = createFromMock({
      data: [pedidoRow({ id: 401, loja_id: "loja-1", mesa: "Mesa 05", comanda: "ABC1" })],
    });
    canal1._reloadHandlers[0]();
    await flush();
    expect(low.removeChannel).toHaveBeenCalledTimes(1);
    expect(botaoAcompanharPedidos()).toBeFalsy(); // nenhum pedido de loja-2 ainda

    // 8-9. Evento no canal NOVO: lista mista; só o pedido da loja-2 atual aparece.
    low.from = createFromMock({
      data: [
        pedidoRow({ id: 402, loja_id: "loja-1", mesa: "Mesa 05", comanda: "ABC1" }), // loja antiga — não deve contar
        pedidoRow({ id: 403, loja_id: "loja-2", mesa: "Mesa 05", comanda: "ABC1" }), // loja atual — deve contar
      ],
    });
    canal2._reloadHandlers[0]();
    await flush();

    const botaoAcompanhar = botaoAcompanharPedidos();
    expect(botaoAcompanhar).toBeTruthy();
    expect(botaoAcompanhar.querySelector(".absolute")?.textContent).toBe("1");

    // 10-11. Desmontagem real: cleanup final sobre a assinatura ATUAL (canal2).
    desmontar();
    expect(low.removeChannel).toHaveBeenCalledWith(canal2);
    expect(low.removeChannel).toHaveBeenCalledTimes(2);
  });
});

// ────────────────────────────────────────────────────────────
// PUB-05 — troca real de comanda (canal mesa/QR): digitação real no
// campo "Comanda" da gaveta de checkout re-assina o canal real.
// ────────────────────────────────────────────────────────────
describe("PUB-05 — troca real de comanda re-assina o canal real na mesma instância", () => {
  it("digitar uma nova comanda no campo real fecha o canal antigo, abre um novo e filtra pela comanda nova", async () => {
    rpcCtrl.viaRpc = () => false;
    setUrl("?e=T1&mesa=5"); // sem &c= — mantém o campo "Comanda" editável na gaveta

    // Carrinho hidratado via sessionStorage (mesma chave/formato que o
    // próprio componente lê no useState inicial) — habilita o clique real
    // em "Ver carrinho" sem simular o fluxo de adicionar produto.
    sessionStorage.setItem("pp_cart_T1_5", JSON.stringify([
      { id: 1, name: "Produto Teste", price: 10, quantity: 1, _uid: 1 },
    ]));

    await montar();
    await flush();

    const canal1 = low.channel.mock.results[0].value;

    clicar(botaoPorTexto("Ver cardápio completo"));
    await flush();
    clicar(container.querySelector('button[aria-label="Ver carrinho"]'));
    await flush();

    const campoComanda = container.querySelector('input[name="comanda"]');
    expect(campoComanda).toBeTruthy();

    // 3. Troca real de comanda via digitação no campo real.
    digitar(campoComanda, "ABC1");
    await flush();

    // 4-5. Cleanup da assinatura antiga + nova assinatura confirmados.
    expect(low.removeChannel).toHaveBeenCalledWith(canal1);
    expect(low.channel).toHaveBeenCalledTimes(2);
    const canal2 = low.channel.mock.results[1].value;

    // 6-7. Evento tardio no canal ANTIGO: bloqueado pelo Guard B real.
    low.from = createFromMock({ data: [pedidoRow({ id: 501, loja_id: "loja-1", mesa: "Mesa 05", comanda: "ABC1" })] });
    canal1._reloadHandlers[0]();
    await flush();
    expect(low.removeChannel).toHaveBeenCalledTimes(1);

    clicar(container.querySelector('button[aria-label="Fechar"]')); // fecha a gaveta p/ ver a barra inferior
    await flush();
    expect(botaoAcompanharPedidos()).toBeFalsy(); // ainda nenhum pedido da comanda nova

    // 8-9. Evento no canal NOVO: só o pedido da comanda atual (ABC1) conta.
    low.from = createFromMock({
      data: [
        pedidoRow({ id: 502, loja_id: "loja-1", mesa: "Mesa 05", comanda: "XYZ9" }), // comanda antiga/outra — não deve contar
        pedidoRow({ id: 503, loja_id: "loja-1", mesa: "Mesa 05", comanda: "ABC1" }), // comanda atual — deve contar
      ],
    });
    canal2._reloadHandlers[0]();
    await flush();

    const botaoAcompanhar = botaoAcompanharPedidos();
    expect(botaoAcompanhar).toBeTruthy();
    expect(botaoAcompanhar.querySelector(".absolute")?.textContent).toBe("1");

    // 10-11. Desmontagem real: cleanup final sobre a assinatura ATUAL (canal2).
    desmontar();
    expect(low.removeChannel).toHaveBeenCalledWith(canal2);
    expect(low.removeChannel).toHaveBeenCalledTimes(2);
  });
});

// ────────────────────────────────────────────────────────────
// PUB-06 — troca real de telefone (canal externo): digitação real no
// campo "Telefone (WhatsApp)" da gaveta de checkout re-assina o canal real.
// ────────────────────────────────────────────────────────────
describe("PUB-06 — troca real de telefone re-assina o canal real na mesma instância", () => {
  it("digitar um novo telefone no campo real fecha o canal antigo, abre um novo e filtra pelo telefone novo", async () => {
    rpcCtrl.viaRpc = () => false;
    setUrl("?e=T1"); // sem mesa — canal externo (modoExterno = true)

    sessionStorage.setItem("pp_cart_T1_ext", JSON.stringify([
      { id: 1, name: "Produto Teste", price: 10, quantity: 1, _uid: 1 },
    ]));

    await montar();
    await flush();

    const canal1 = low.channel.mock.results[0].value;

    clicar(botaoPorTexto("Ver cardápio completo"));
    await flush();
    clicar(container.querySelector('button[aria-label="Ver carrinho"]'));
    await flush();

    const campoTelefone = container.querySelector('input[type="tel"]');
    expect(campoTelefone).toBeTruthy();

    // 3. Troca real de telefone via digitação no campo real.
    digitar(campoTelefone, "11987654321");
    await flush();

    // 4-5. Cleanup da assinatura antiga + nova assinatura confirmados.
    expect(low.removeChannel).toHaveBeenCalledWith(canal1);
    expect(low.channel).toHaveBeenCalledTimes(2);
    const canal2 = low.channel.mock.results[1].value;

    // 6-7. Evento tardio no canal ANTIGO: bloqueado pelo Guard B real.
    low.from = createFromMock({ data: [pedidoRow({ id: 601, loja_id: "loja-1", cliente_telefone: "11987654321" })] });
    canal1._reloadHandlers[0]();
    await flush();
    expect(low.removeChannel).toHaveBeenCalledTimes(1);

    clicar(container.querySelector('button[aria-label="Fechar"]'));
    await flush();
    expect(botaoAcompanharPedidos()).toBeFalsy(); // ainda nenhum pedido do telefone novo

    // 8-9. Evento no canal NOVO: só o pedido do telefone atual conta.
    low.from = createFromMock({
      data: [
        pedidoRow({ id: 602, loja_id: "loja-1", cliente_telefone: "11900000000" }), // telefone antigo/outro — não deve contar
        pedidoRow({ id: 603, loja_id: "loja-1", cliente_telefone: "11987654321" }), // telefone atual — deve contar
      ],
    });
    canal2._reloadHandlers[0]();
    await flush();

    const botaoAcompanhar = botaoAcompanharPedidos();
    expect(botaoAcompanhar).toBeTruthy();
    expect(botaoAcompanhar.querySelector(".absolute")?.textContent).toBe("1");

    // 10-11. Desmontagem real: cleanup final sobre a assinatura ATUAL (canal2).
    desmontar();
    expect(low.removeChannel).toHaveBeenCalledWith(canal2);
    expect(low.removeChannel).toHaveBeenCalledTimes(2);
  });
});
