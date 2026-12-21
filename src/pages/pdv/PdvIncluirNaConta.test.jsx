// @vitest-environment jsdom
// Lançamento em rodada na mesa aberta: opções do item, carrinho e "Enviar à cozinha e sair".
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvIncluirNaConta from "./PdvIncluirNaConta";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const PRODUTOS = [
  { id: 7, name: "Burger", price: 30, adicionais: [{ nome: "Queijo extra", preco: 4 }] },
  { id: 9, name: "Água", price: 5 },
];
const montar = async (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<PdvIncluirNaConta products={PRODUTOS} onFechar={() => {}} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const clicar = async (node) => act(async () => { node.click(); });
const botaoDoProduto = (nome) => [...el.querySelectorAll("li button")].find((b) => b.textContent.includes(nome));

describe("PdvIncluirNaConta", () => {
  it("produto com adicional abre as opções, entra no carrinho e vai à cozinha com o preço certo", async () => {
    const onEnviarCozinha = vi.fn();
    await montar({ onEnviarCozinha });
    await clicar(botaoDoProduto("Burger"));
    await clicar([...el.querySelectorAll('[role="checkbox"]')].find((b) => b.textContent.includes("Queijo extra")));
    await clicar(el.querySelector('[data-testid="opcoes-confirmar"]'));
    expect(el.querySelectorAll('[data-testid="lancamento-linha"]')).toHaveLength(1);
    await clicar(el.querySelector('[data-testid="lancamento-enviar-cozinha"]'));
    const [itens] = onEnviarCozinha.mock.calls[0];
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ name: "Burger", price: 34, extraIngredients: ["Queijo extra"] });
  });

  it("produto simples entra direto e o botão de cozinha some quando a conta não aceita", async () => {
    const onIncluirNaConta = vi.fn();
    await montar({ onIncluirNaConta, permiteCozinha: false });
    expect(el.querySelector('[data-testid="lancamento-enviar-cozinha"]')).toBeNull();
    expect(el.querySelector('[data-testid="lancamento-so-conta"]').disabled).toBe(true);
    await clicar(botaoDoProduto("Água"));
    await clicar(botaoDoProduto("Água"));
    await clicar(el.querySelector('[data-testid="lancamento-so-conta"]'));
    const [itens] = onIncluirNaConta.mock.calls[0];
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ name: "Água", quantity: 2 });
  });
});
