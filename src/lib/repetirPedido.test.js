import { describe, expect, it } from "vitest";
import { produtoEhSimples, itemDeCarrinho, montarItensParaRepetir } from "./repetirPedido.js";

const BURGER = { id: 1, name: "X-Bacon", price: 30, ingredients: ["cebola", "maionese"], adicionais: [{ nome: "Bacon extra", preco: 4 }] };
const SUCO = { id: 2, name: "Suco", price: 9 };
const BROWNIE = { id: 3, name: "Brownie", price: 12, disponivel: false };
const GRUPOS = [{ id: "g1", produtoId: 1, nome: "Ponto", obrigatorio: true, minSelect: 1, maxSelect: 1 }];
const OPCOES = [{ id: "o1", grupoId: "g1", nome: "Ao ponto", precoDelta: 0 }, { id: "o2", grupoId: "g1", nome: "Bem passada", precoDelta: 2 }];
const ctx = { produtos: [BURGER, SUCO, BROWNIE], grupos: GRUPOS, opcoes: OPCOES };

describe("itens de carrinho a partir do cadastro atual", () => {
  it("produto simples é o que não pede nenhuma escolha", () => {
    expect(produtoEhSimples(SUCO, GRUPOS)).toBe(true);
    expect(produtoEhSimples(BURGER, GRUPOS)).toBe(false);
  });

  it("item direto usa o preço da promoção vigente e guarda a economia", () => {
    const item = itemDeCarrinho(SUCO, { preco: 7, original: 9 });
    expect(item).toMatchObject({ id: 2, price: 7, quantity: 1, precoOriginal: 9, economiaUnit: 2, selectedOptions: [], removedIngredients: [] });
  });

  it("pedir de novo: refaz com preço, opções e adicionais de HOJE (nunca o preço antigo)", () => {
    const pedido = { items: [
      { name: "X-Bacon", quantity: 2, price: 99, selectedOptions: [{ optionId: "o2", nome: "Bem passada" }], extraIngredients: ["Bacon extra", "Ovo"], removedIngredients: ["cebola", "picles"], observation: "cortar" },
      { name: "Suco", quantity: 1, price: 1 },
    ] };
    const { itens, faltando } = montarItensParaRepetir(pedido, ctx);
    expect(faltando).toEqual([]);
    expect(itens[0]).toMatchObject({ id: 1, quantity: 2, price: 36, extraIngredients: ["Bacon extra"], removedIngredients: ["cebola"], selectedIngredients: ["maionese"], observation: "cortar" });
    expect(itens[0].selectedOptions).toEqual([{ grupo: "Ponto", nome: "Bem passada", preco: 2, optionId: "o2", grupoId: "g1" }]);
    expect(itens[1]).toMatchObject({ id: 2, price: 9, quantity: 1 });
  });

  it("deixa de fora o que não dá para repetir e diz o nome", () => {
    const pedido = { items: [
      { name: "Brownie", quantity: 1 },                 // esgotado
      { name: "Pizza", quantity: 1 },                   // saiu do cardápio
      { name: "X-Bacon", quantity: 1, selectedOptions: [{ optionId: "o9", nome: "Mal passada" }] }, // escolha obrigatória que não existe mais
      { name: "Suco", quantity: 3 },
    ] };
    const { itens, faltando } = montarItensParaRepetir(pedido, ctx);
    expect(faltando).toEqual(["Brownie", "Pizza", "X-Bacon"]);
    expect(itens.map((i) => [i.name, i.quantity])).toEqual([["Suco", 3]]);
  });

  it("opção antiga sem identificador é reconhecida pelo nome, dentro do mesmo produto", () => {
    const { itens } = montarItensParaRepetir({ items: [{ name: "X-Bacon", quantity: 1, selectedOptions: [{ nome: "Ao ponto" }] }] }, ctx);
    expect(itens[0].selectedOptions[0].optionId).toBe("o1");
  });
});
