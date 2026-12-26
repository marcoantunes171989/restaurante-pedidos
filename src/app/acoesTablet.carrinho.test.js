import { describe, expect, it } from "vitest";
import { criarAcoesTablet } from "./acoesTablet";
import { createCartItem } from "./pedidoUtil";
import { noCarrinhoDoProduto } from "./tabletLogica";

const XBURGER = { id: 1, name: "X-Burger", price: 25, ingredients: ["cebola", "queijo"] };
const configurado = (extra) => ({ ...XBURGER, quantity: 1, selectedIngredients: [], removedIngredients: [], extraIngredients: [], selectedOptions: [], observation: "", ...extra });

function montar() {
  let cart = [];
  const acoes = criarAcoesTablet({ clearMessage() {}, setCart: (f) => { cart = f(cart); }, servicos: { createCartItem } });
  return { acoes, cart: () => cart, total: () => cart.reduce((s, i) => s + i.price * i.quantity, 0) };
}

describe("carrinho do tablet com o mesmo produto personalizado de formas diferentes", () => {
  it("mantém linhas separadas, cada uma com preço e restrição próprios", () => {
    const { acoes, cart, total } = montar();
    acoes.addConfiguredToCart(configurado({ removedIngredients: ["cebola"], observation: "alergia a cebola" }));
    acoes.addConfiguredToCart(configurado({ extraIngredients: ["bacon"], price: 30 }));
    expect(total()).toBe(55);
    expect(cart().map((i) => [i.quantity, i.observation])).toEqual([[1, "alergia a cebola"], [1, ""]]);
    expect(new Set(cart().map((i) => i._uid)).size).toBe(2);
    expect(noCarrinhoDoProduto(cart(), 1)).toEqual({ quantity: 2 });
  });

  it("soma quando a personalização é a mesma, e o item simples soma com o do cardápio", () => {
    const { acoes, cart } = montar();
    acoes.addConfiguredToCart(configurado({ extraIngredients: ["bacon"], price: 30 }));
    acoes.addConfiguredToCart(configurado({ extraIngredients: ["bacon"], price: 30, quantity: 2 }));
    acoes.addToCart(XBURGER);
    acoes.addToCart(XBURGER);
    expect(cart().map((i) => i.quantity)).toEqual([3, 2]);
  });

  it("+ e − do carrinho mexem só na linha tocada; − do cartão tira da última", () => {
    const { acoes, cart } = montar();
    acoes.addConfiguredToCart(configurado({ removedIngredients: ["cebola"] }));
    acoes.addConfiguredToCart(configurado({ extraIngredients: ["bacon"], price: 30 }));
    const primeira = cart()[0];
    acoes.addToCart(primeira);
    expect(cart().map((i) => i.quantity)).toEqual([2, 1]);
    acoes.removeFromCart(primeira); // referência antiga (dois toques rápidos): ainda acha a linha certa
    acoes.removeFromCart(primeira);
    expect(cart().map((i) => i.extraIngredients)).toEqual([["bacon"]]);
    acoes.removeFromCart(XBURGER);
    expect(cart()).toEqual([]);
    expect(noCarrinhoDoProduto(cart(), 1)).toBeNull();
  });

  it("item de combo não é tocado pelos botões do item avulso", () => {
    const { acoes, cart } = montar();
    const combo = { ...createCartItem(XBURGER), comboId: "c1" };
    acoes.addToCart(XBURGER);
    cart().push(combo);
    acoes.removeFromCart(XBURGER);
    expect(cart()).toEqual([combo]);
  });
});
