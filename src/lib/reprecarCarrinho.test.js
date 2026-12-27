import { describe, expect, it } from "vitest";
import { montarCombosVigentes, montarItensDoCombo } from "./cardapioPublicoRegras.js";
import { reprecarCarrinho } from "./reprecarCarrinho.js";

const burger = { id: 1, name: "Burger", price: 25, categoriaId: 7, adicionais: [{ nome: "Bacon", preco: 4 }] };
const suco = { id: 2, name: "Suco", price: 10, categoriaId: 8 };
const produtos = [burger, suco];
const promo5 = { id: 90, tipo: "valor", nome: "Happy hour", descontoValor: 5, produtoIds: [1] };
const combo = { id: 91, tipo: "combo", nome: "Dupla", descontoValor: 28, produtoIds: [1, 2] };
const opcoes = [{ id: 50, nome: "Duplo", precoDelta: 8 }];
const linha = (extra) => ({ _uid: 1, id: 1, name: "Burger", price: 20, precoOriginal: 25, economiaUnit: 5, quantity: 1, selectedOptions: [], extraIngredients: [], ...extra });
const linhasDoCombo = () => montarItensDoCombo(montarCombosVigentes([combo], produtos)[0]);
const total = (carrinho) => carrinho.reduce((s, i) => s + i.price * i.quantity, 0);

describe("reprecarCarrinho", () => {
  it("nada mudou: mesmo preço e nenhum aviso", () => {
    const r = reprecarCarrinho([linha()], { produtos, promocoes: [promo5] });
    expect(r.mudancas).toEqual([]);
    expect(r.carrinho[0]).toMatchObject({ price: 20, economiaUnit: 5, _uid: 1 });
  });

  it("promoção acabou: volta a R$ 25, sem desconto na tela", () => {
    const r = reprecarCarrinho([linha({ quantity: 2 })], { produtos });
    expect(r.mudancas).toEqual([{ nome: "2× Burger", de: 40, para: 50 }]);
    expect(r.carrinho[0]).toMatchObject({ price: 25, economiaUnit: 0, quantity: 2 });
    expect(r.carrinho[0].precoOriginal).toBeUndefined();
  });

  it("preço baixou: também avisa", () => {
    const r = reprecarCarrinho([linha({ price: 25, precoOriginal: undefined, economiaUnit: 0 })], { produtos, promocoes: [promo5] });
    expect(r.mudancas).toEqual([{ nome: "1× Burger", de: 25, para: 20 }]);
    expect(r.carrinho[0]).toMatchObject({ price: 20, precoOriginal: 25, economiaUnit: 5 });
  });

  it("o desconto vale só para o produto; opção e adicional usam o preço do cadastro", () => {
    const item = linha({ price: 20 + 8 + 4, selectedOptions: [{ nome: "Duplo", preco: 8, optionId: 50 }], extraIngredients: ["Bacon"] });
    expect(reprecarCarrinho([item], { produtos, opcoes, promocoes: [promo5] }).mudancas).toEqual([]);
    const r = reprecarCarrinho([item], { produtos, opcoes: [{ ...opcoes[0], precoDelta: 9 }] });
    expect(r.carrinho[0].price).toBe(25 + 9 + 4);
    expect(r.carrinho[0].selectedOptions).toEqual([{ nome: "Duplo", preco: 9, optionId: 50 }]);
  });

  it("quantidade fracionada (peso) é mantida e o preço por quilo é conferido", () => {
    const quilo = { id: 3, name: "Self-service", price: 70 };
    const r = reprecarCarrinho([linha({ id: 3, name: "Self-service", price: 60, quantity: 0.45 })], { produtos: [quilo] });
    expect(r.carrinho[0]).toMatchObject({ price: 70, quantity: 0.45 });
    expect(r.mudancas[0]).toMatchObject({ de: 27, para: 31.5 });
  });

  it("combo vigente continua fechado no preço dele, mesmo com o preço dos produtos alterado", () => {
    const r = reprecarCarrinho(linhasDoCombo(), { produtos: [{ ...burger, price: 30 }, suco], promocoes: [combo] });
    expect(r.mudancas).toEqual([]);
    expect(total(r.carrinho)).toBeCloseTo(28, 6);
    expect(r.carrinho.every((i) => i.comboPromoId === 91)).toBe(true);
  });

  it("combo com preço novo é um aviso só", () => {
    const r = reprecarCarrinho(linhasDoCombo(), { produtos, promocoes: [{ ...combo, descontoValor: 30 }] });
    expect(r.mudancas).toEqual([{ nome: "Combo Dupla", de: 28, para: 30 }]);
    expect(total(r.carrinho)).toBeCloseTo(30, 6);
  });

  it("combo encerrado é desfeito e cada item vale o preço de agora, com a promoção dele", () => {
    const r = reprecarCarrinho([...linhasDoCombo(), linha()], { produtos, promocoes: [promo5] });
    expect(r.mudancas).toEqual([{ nome: "Combo Dupla", de: 28, para: 30, comboDesfeito: true }]);
    expect(r.carrinho.map((i) => i.price)).toEqual([20, 10, 20]);
    expect(r.carrinho.some((i) => i.comboId || i.comboPromoId)).toBe(false);
  });

  it("combo que mudou de itens também é desfeito, e dois combos iguais são conferidos em separado", () => {
    expect(reprecarCarrinho(linhasDoCombo(), { produtos, promocoes: [{ ...combo, produtoIds: [1] }] }).mudancas[0].comboDesfeito).toBe(true);
    const outro = linhasDoCombo().map((i) => ({ ...i, comboId: "outro" }));
    expect(reprecarCarrinho([...linhasDoCombo(), ...outro], { produtos, promocoes: [combo] }).mudancas).toEqual([]);
  });

  it("produto que saiu do cardápio fica como está: o servidor recusa com o motivo", () => {
    const item = linha({ id: 99 });
    expect(reprecarCarrinho([item], { produtos })).toEqual({ carrinho: [item], mudancas: [] });
  });
});
