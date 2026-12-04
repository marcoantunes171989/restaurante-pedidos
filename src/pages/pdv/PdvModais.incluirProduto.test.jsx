// @vitest-environment jsdom
// Campo de produto (seção 3.4 da V3): QTD*código ou QTD*nome lança direto, sem clicar na lista.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModalIncluirProduto } from "./PdvModais";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const PRODUTOS = [
  { id: 401, name: "Burger Artesanal", price: 29.9 },
  { id: 402, name: "Batata Frita", price: 18.5 },
];
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<ModalIncluirProduto products={PRODUTOS} onFechar={() => {}} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const digitar = async (valor) => act(async () => {
  const input = el.querySelector('[data-testid="campo-produto-busca"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const enter = async () => act(async () => {
  el.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
});

describe("ModalIncluirProduto — QTD*código (seção 3.4 da V3)", () => {
  it("2*401 (código) lança o produto com quantidade 2", async () => {
    const onIncluir = vi.fn();
    await montar({ onIncluir });
    await digitar("2*401");
    await enter();
    expect(onIncluir).toHaveBeenCalledWith(PRODUTOS[0], expect.objectContaining({ quantidade: 2 }));
  });

  it("3*batata (nome parcial) lança o produto certo", async () => {
    const onIncluir = vi.fn();
    await montar({ onIncluir });
    await digitar("3*batata");
    await enter();
    expect(onIncluir).toHaveBeenCalledWith(PRODUTOS[1], expect.objectContaining({ quantidade: 3 }));
  });

  it("código que não existe não dispara nada (e não limpa o campo)", async () => {
    const onIncluir = vi.fn();
    await montar({ onIncluir });
    await digitar("2*9999");
    await enter();
    expect(onIncluir).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="campo-produto-busca"]').value).toBe("2*9999");
  });

  it("texto sem o formato QTD*algo não é tratado como atalho (busca normal)", async () => {
    const onIncluir = vi.fn();
    await montar({ onIncluir });
    await digitar("burger");
    await enter();
    expect(onIncluir).not.toHaveBeenCalled();
  });

  it("clicar no produto da lista continua lançando quantidade 1 (comportamento de sempre)", async () => {
    const onIncluir = vi.fn();
    await montar({ onIncluir });
    const botao = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Burger Artesanal"));
    await act(async () => botao.click());
    expect(onIncluir).toHaveBeenCalledWith(PRODUTOS[0], expect.objectContaining({ quantidade: 1 }));
  });
});
