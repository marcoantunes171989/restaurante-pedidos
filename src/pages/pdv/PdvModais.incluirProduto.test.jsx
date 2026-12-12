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

describe("ModalIncluirProduto — comanda (regra do número)", () => {
  const COMANDAS = [{ id: 1, codigo: "HAM-000002", lojaId: 9, ativo: true }];
  const base = { exigeComanda: true, prefixoLoja: "HAM", lojaId: 9, comandasRegistradas: COMANDAS };
  const digitarComanda = async (valor) => act(async () => {
    const input = el.querySelector('[data-testid="modal-comanda-campo"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const sair = async () => act(async () => { el.querySelector('[data-testid="modal-comanda-campo"]').dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });

  it("2 vira HAM-000002 e mostra 'Cadastrada' na hora, liberando a busca", async () => {
    await montar(base);
    await digitarComanda("2");
    expect(el.querySelector('[data-testid="modal-comanda-ok"]').textContent).toContain("HAM-000002");
    expect(el.querySelector('[data-testid="modal-comanda-ok"]').textContent).toContain("Cadastrada");
    expect(el.querySelector('[data-testid="campo-produto-busca"]').disabled).toBe(false);
  });

  it("99 (não cadastrada) só mostra o motivo depois de sair do campo e mantém a busca travada", async () => {
    await montar(base);
    await digitarComanda("99");
    expect(el.querySelector('[data-testid="modal-comanda-erro"]')).toBeNull();
    await sair();
    expect(el.querySelector('[data-testid="modal-comanda-erro"]').textContent).toContain("HAM-000099 não está cadastrada");
    expect(el.querySelector('[data-testid="campo-produto-busca"]').disabled).toBe(true);
  });

  it("12345 (mais de 4 dígitos) mostra comanda inválida depois de sair do campo", async () => {
    await montar(base);
    await digitarComanda("12345");
    await sair();
    expect(el.querySelector('[data-testid="modal-comanda-erro"]').textContent).toContain("Comanda inválida");
    expect(el.querySelector('[data-testid="modal-comanda-ok"]')).toBeNull();
  });
});
