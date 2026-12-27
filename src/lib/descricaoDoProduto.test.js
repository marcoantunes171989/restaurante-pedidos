import { describe, expect, it } from "vitest";
import { completarComanda, comandaValida } from "../components/qrscanner/leituraQR";
import { descricaoDoProduto, ingredientesRetiraveis } from "./descricaoDoProduto";
import { fallbackImage, fotoDoProduto, imagemSemFoto, temFoto } from "./fallbackImage";

describe("o que o cliente vê do produto", () => {
  it("descrição que só repete o nome não aparece", () => {
    expect(descricaoDoProduto({ name: "Coca Cola Lata 350ml", description: "Coca Cola lata 350ml." })).toBe("");
    expect(descricaoDoProduto({ name: "X-Bacon", description: "Hambúrguer, queijo e bacon." })).toBe("Hambúrguer, queijo e bacon.");
    expect(descricaoDoProduto({ name: "X-Bacon" })).toBe("");
  });

  it("produto de um ingrediente só não oferece retirar", () => {
    expect(ingredientesRetiraveis({ ingredients: ["Refrigerante"] })).toEqual([]);
    expect(ingredientesRetiraveis({ ingredients: ["Queijo", "Bacon"] })).toEqual(["Queijo", "Bacon"]);
    expect(ingredientesRetiraveis({})).toEqual([]);
  });

  it("sem foto própria usa o desenho neutro, também para quem ficou com a foto padrão gravada", () => {
    expect(fotoDoProduto("")).toBe(imagemSemFoto);
    expect(fotoDoProduto(fallbackImage)).toBe(imagemSemFoto);
    expect(fotoDoProduto("https://exemplo.com/a.png")).toBe("https://exemplo.com/a.png");
    expect(temFoto(fallbackImage)).toBe(false);
  });
});

describe("comanda digitada", () => {
  it("aceita só o número e completa com o prefixo da loja", () => {
    expect(completarComanda(" 30 ", "ham")).toBe("HAM-000030");
    expect(comandaValida(completarComanda("30", "HAM"))).toBe(true);
  });

  it("não mexe em código completo nem em texto que não é número", () => {
    expect(completarComanda("ham-000030", "HAM")).toBe("HAM-000030");
    expect(completarComanda("OUT-000030", "HAM")).toBe("OUT-000030");
    expect(comandaValida(completarComanda("abc", "HAM"))).toBe(false);
  });
});
