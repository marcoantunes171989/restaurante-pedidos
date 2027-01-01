// Falhas encontradas na revisão de 25/12/2026.
import { describe, expect, it, vi } from "vitest";
import { criarAcoesPromocoes } from "./acoesGestao";
import { itemDetails } from "./pedidoUtil";

describe("detalhes do item", () => {
  it("mostra as opções escolhidas (ponto, sabor, tamanho) antes das retiradas", () => {
    expect(itemDetails({ selectedOptions: [{ nome: "Bem passado" }, { nome: "Grande" }], removedIngredients: ["cebola"] }))
      .toBe("Opções: Bem passado, Grande • Sem: cebola");
    expect(itemDetails({})).toBe("");
  });
});

describe("ligar e desligar promoção", () => {
  it("volta ao estado anterior e avisa quando o banco recusa", async () => {
    let promocoes = [{ id: 1, nome: "Terça", ativo: true, lojaId: 9 }];
    const notify = vi.fn();
    const ctx = {
      promocoes, dbReady: true, lojaAtual: 9, notify, canAccess: () => true, currentUser: {},
      setPromocoes: (f) => { promocoes = f(promocoes); },
      servicos: { atualizarPromocao: vi.fn(async () => { throw new Error("sem permissão"); }) },
    };
    await criarAcoesPromocoes(ctx).togglePromocao(1);
    expect(promocoes[0].ativo).toBe(true);
    expect(notify).toHaveBeenCalledWith("error", expect.stringContaining("sem permissão"));
  });
});
