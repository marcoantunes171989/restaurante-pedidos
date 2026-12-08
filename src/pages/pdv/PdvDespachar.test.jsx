// @vitest-environment jsdom
// Mesmo cliente com 2 pedidos de entrega → mesma conta (comanda EXT-…) no PDV.
// Achado no teste real de 08/12/2026: o botão Despachar sumia. Agora o caixa escolhe
// o pedido e depois o entregador; cada pedido sai com o seu entregador e código.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const despacharPedido = vi.fn();
vi.mock("../../lib/entregadoresApi", async (orig) => ({
  ...(await orig()),
  listarEntregadores: vi.fn(async () => [
    { id: "E1", nome: "Carlos", ativo: true },
    { id: "E2", nome: "Bia", ativo: true },
  ]),
  despacharPedido: (...a) => despacharPedido(...a),
}));

import PdvDespachar from "./PdvDespachar";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const ENTREGA = "Externo · Entrega";
const P5 = { id: "PED-5", numero: 5, table: ENTREGA, status: "ready", items: [{ name: "Burger", quantity: 1 }] };
const P6 = { id: "PED-6", numero: 6, table: ENTREGA, status: "ready", items: [{ name: "Coca", quantity: 2 }] };

const montar = async (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<PdvDespachar onFechar={() => {}} {...props} />));
};
const botao = (txt) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
const clicar = async (b) => { await act(async () => { b.click(); }); };

beforeEach(() => {
  despacharPedido.mockReset();
  despacharPedido.mockImplementation(async (pedidoId, entregadorId) => ({
    entregadorNome: entregadorId === "E1" ? "Carlos" : "Bia",
    codigo: pedidoId === "PED-5" ? "4721" : "1093",
  }));
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

describe("PdvDespachar — conta com 2 pedidos de entrega prontos", () => {
  it("primeiro escolhe o pedido (número, itens, status)", async () => {
    await montar({ pedidos: [P5, P6] });
    expect(el.textContent).toContain("Qual pedido vai sair?");
    const itens = el.querySelectorAll('[data-testid="despacho-pedido"]');
    expect(itens.length).toBe(2);
    expect(itens[0].textContent).toContain("#5");
    expect(itens[0].textContent).toContain("1x Burger");
    expect(itens[0].textContent).toContain("Pronto");
    expect(itens[1].textContent).toContain("2x Coca");
  });

  it("despacha os dois, cada um com o seu entregador e o seu código", async () => {
    const notify = vi.fn();
    const onFechar = vi.fn();
    await montar({ pedidos: [P5, P6], notify, onFechar });

    await clicar(el.querySelectorAll('[data-testid="despacho-pedido"]')[0]);
    expect(el.textContent).toContain("Despachar pedido #5");
    await clicar(botao("Carlos"));
    expect(despacharPedido).toHaveBeenLastCalledWith("PED-5", "E1");

    // Volta para a lista (não fecha) e já mostra "Saiu com" no #5.
    expect(onFechar).not.toHaveBeenCalled();
    const saiu = el.querySelectorAll('[data-testid="despacho-pedido-saiu"]');
    expect(saiu.length).toBe(1);
    expect(saiu[0].textContent).toBe("Saiu com Carlos · código 4721");

    await clicar(el.querySelectorAll('[data-testid="despacho-pedido"]')[1]);
    expect(el.textContent).toContain("Despachar pedido #6");
    await clicar(botao("Bia"));
    expect(despacharPedido).toHaveBeenLastCalledWith("PED-6", "E2");
    expect(despacharPedido).toHaveBeenCalledTimes(2);

    const textos = [...el.querySelectorAll('[data-testid="despacho-pedido-saiu"]')].map((n) => n.textContent);
    expect(textos).toEqual(["Saiu com Carlos · código 4721", "Saiu com Bia · código 1093"]);
    expect(notify).toHaveBeenCalledWith("success", expect.stringContaining("#6 despachado com Bia"));
  });

  it("Voltar leva de novo para a escolha do pedido", async () => {
    await montar({ pedidos: [P5, P6] });
    await clicar(el.querySelectorAll('[data-testid="despacho-pedido"]')[1]);
    await clicar(el.querySelector('[data-testid="despacho-voltar"]'));
    expect(el.textContent).toContain("Qual pedido vai sair?");
    expect(despacharPedido).not.toHaveBeenCalled();
  });
});

describe("PdvDespachar — um pedido só (como antes)", () => {
  it("vai direto para o entregador e fecha depois de despachar", async () => {
    const onFechar = vi.fn();
    await montar({ pedido: P5, onFechar });
    expect(el.querySelector('[data-testid="despacho-lista-pedidos"]')).toBeNull();
    expect(el.textContent).toContain("Despachar pedido #5");
    await clicar(botao("Carlos"));
    expect(despacharPedido).toHaveBeenCalledWith("PED-5", "E1");
    expect(onFechar).toHaveBeenCalled();
  });
});
