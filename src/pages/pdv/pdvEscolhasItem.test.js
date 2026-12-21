import { describe, expect, it } from "vitest";
import {
  escolhaDeItem, grupoObrigatorioFaltando, itensIguais, montarItemComOpcoes, produtoDoItem, produtoTemOpcoes, somarItem,
} from "./pdvEscolhasItem";

const burger = { id: 7, name: "Burger", price: 30, ingredients: ["Cebola", "Bacon"], adicionais: [{ nome: "Queijo extra", preco: 4 }] };
const grupos = [{ id: 1, produtoId: 7, nome: "Ponto da carne", obrigatorio: true, minSelect: 1, maxSelect: 1 }];
const opcoes = [
  { id: 10, grupoId: 1, nome: "Ao ponto", precoDelta: 0 },
  { id: 11, grupoId: 1, nome: "Bem passada", precoDelta: 2 },
];
const ctx = { grupos, opcoes };

describe("opções do item no PDV", () => {
  it("detecta produto com escolhas e grupo obrigatório faltando", () => {
    expect(produtoTemOpcoes(burger, grupos)).toBe(true);
    expect(produtoTemOpcoes({ id: 9, name: "Água", price: 5 }, grupos)).toBe(false);
    expect(grupoObrigatorioFaltando(burger, grupos, {})?.nome).toBe("Ponto da carne");
    expect(grupoObrigatorioFaltando(burger, grupos, { 1: [10] })).toBeUndefined();
  });

  it("soma adicional e opção ao preço e guarda as escolhas", () => {
    const it = montarItemComOpcoes(burger, ctx, { quantidade: 2, escolhas: { 1: [11] }, extras: ["Queijo extra", "Inexistente"], removidos: ["Cebola"], observacao: " sem sal " });
    expect(it.price).toBe(36);
    expect(it.quantity).toBe(2);
    expect(it.extraIngredients).toEqual(["Queijo extra"]);
    expect(it.removedIngredients).toEqual(["Cebola"]);
    expect(it.selectedIngredients).toEqual(["Bacon"]);
    expect(it.selectedOptions).toEqual([{ grupo: "Ponto da carne", nome: "Bem passada", preco: 2, optionId: 11, grupoId: 1 }]);
    expect(it.observation).toBe("sem sal");
    expect(it.productId).toBe(7);
  });

  it("devolve as escolhas de um item para editar e acha o produto", () => {
    const it = montarItemComOpcoes(burger, ctx, { quantidade: 3, escolhas: { 1: [10] }, extras: ["Queijo extra"] });
    expect(escolhaDeItem(it)).toMatchObject({ quantidade: 3, escolhas: { 1: [10] }, extras: ["Queijo extra"], removidos: [], observacao: "" });
    expect(produtoDoItem(it, [burger])).toBe(burger);
    expect(produtoDoItem({ name: "Burger" }, [burger])).toBe(burger);
    expect(produtoDoItem({ name: "Outro" }, [burger])).toBeNull();
  });

  it("só soma quantidade quando o item é igual em tudo", () => {
    const a = montarItemComOpcoes(burger, ctx, { escolhas: { 1: [10] } });
    const b = montarItemComOpcoes(burger, ctx, { escolhas: { 1: [10] } });
    const c = montarItemComOpcoes(burger, ctx, { escolhas: { 1: [11] } });
    expect(itensIguais(a, b)).toBe(true);
    expect(itensIguais(a, c)).toBe(false);
    const r = somarItem(somarItem([a], b).itens, c);
    expect(r.itens).toHaveLength(2);
    expect(r.itens[0].quantity).toBe(2);
    expect(r.indice).toBe(1);
  });
});
