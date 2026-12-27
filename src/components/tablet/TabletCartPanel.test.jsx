/** @vitest-environment jsdom */
// O painel "Seu pedido" só mostra o que o cliente pode usar naquele momento.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../App", () => ({ formatCurrency: (v) => `R$ ${Number(v).toFixed(2)}` }));
const { default: TabletCartPanel } = await import("./TabletCartPanel");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ITEM = { id: 1, _uid: "a", name: "X-Salada", price: 20, quantity: 2, removedIngredients: [], extraIngredients: [], selectedOptions: [] };
const BASE = {
  cart: [], subtotal: 0, serviceFee: 0, total: 0, message: { text: "" }, tableNumber: "5", dadosCompletos: true,
  customerName: "", setCustomerName: () => {}, commandCode: "", comandaValida: false, podeEscanear: false,
};
const COM_ITEM = { cart: [ITEM], subtotal: 40, total: 44, podeEscanear: true };
let raiz;
let caixa;

function abrir(props) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  act(() => raiz.render(<TabletCartPanel {...BASE} {...props} />));
}
const botao = (texto) => [...caixa.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
const tocar = (texto) => act(() => botao(texto).click());

afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
});

describe("Painel Seu pedido do tablet", () => {
  it("vazio: orienta e não mostra envio, total nem conta", () => {
    abrir();
    expect(caixa.textContent).toContain("Seu pedido começa aqui");
    expect(botao("enviar pedido")).toBeUndefined();
    expect(botao("Fechar conta")).toBeUndefined();
    expect(caixa.textContent).not.toContain("Total");
  });

  it("com item e sem comanda: o botão principal abre o leitor", () => {
    const onAbrirScanner = vi.fn();
    const onEnviar = vi.fn();
    abrir({ ...COM_ITEM, onAbrirScanner, onEnviar });
    tocar("Ler comanda e enviar pedido");
    expect(onAbrirScanner).toHaveBeenCalledTimes(1);
    expect(onEnviar).not.toHaveBeenCalled();
  });

  it("com comanda lida: envia, e ainda dá para trocar a comanda", () => {
    const onAbrirScanner = vi.fn();
    const onEnviar = vi.fn();
    abrir({ ...COM_ITEM, commandCode: "HAM-000101", comandaValida: true, onAbrirScanner, onEnviar });
    expect(caixa.textContent).toContain("HAM-000101");
    tocar("Enviar pedido");
    expect(onEnviar).toHaveBeenCalledTimes(1);
    act(() => caixa.querySelector('[aria-label="Ler outra comanda"]').click());
    expect(onAbrirScanner).toHaveBeenCalledTimes(1);
  });

  it("sem mesa: avisa e não deixa ler a comanda", () => {
    abrir({ ...COM_ITEM, tableNumber: "", dadosCompletos: false, podeEscanear: false });
    expect(caixa.querySelector('[role="alert"]').textContent).toContain("Escolha a mesa");
    expect(botao("Ler comanda").disabled).toBe(true);
  });

  it("com pedido na mesa: a conta só libera quando pode fechar", () => {
    const onFecharConta = vi.fn();
    abrir({ temPedidoNaMesa: true, hasActiveOrder: true, orderStage: 1, podeFecharConta: false, onFecharConta });
    expect(botao("Fechar conta da mesa").disabled).toBe(true);
    act(() => raiz.render(<TabletCartPanel {...BASE} temPedidoNaMesa hasActiveOrder orderStage={3} podeFecharConta onFecharConta={onFecharConta} />));
    tocar("Fechar conta da mesa");
    expect(onFecharConta).toHaveBeenCalledTimes(1);
  });

  it("mostra a mensagem do sistema mesmo com o pedido vazio", () => {
    abrir({ message: { type: "success", text: "Pedido enviado!" } });
    expect(caixa.querySelector('[role="status"]').textContent).toBe("Pedido enviado!");
  });
});
