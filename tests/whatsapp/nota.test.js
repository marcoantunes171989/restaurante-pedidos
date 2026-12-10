import { describe, it, expect } from "vitest";
import { validarNota, validarRemocaoNota, NOTA_MAX } from "../../supabase/functions/whatsapp-evolution/nota.js";

describe("validarNota", () => {
  it("nota válida: texto aparado, autor limpo", () => {
    expect(validarNota({ conversa_id: 5, texto: "  Cliente alérgico a amendoim  ", autor: "  Carla   Souza " }))
      .toEqual({ conversaId: 5, texto: "Cliente alérgico a amendoim", autor: "Carla Souza" });
    expect(validarNota({ conversa_id: "7", texto: "ok" }).autor).toBeNull();
  });
  it("recusa conversa inválida e texto vazio", () => {
    expect(validarNota({ conversa_id: "x", texto: "a" }).erro).toMatch(/Conversa/);
    expect(validarNota({ conversa_id: 0, texto: "a" }).erro).toMatch(/Conversa/);
    expect(validarNota({ conversa_id: 5, texto: "   " }).erro).toMatch(/Escreva/);
    expect(validarNota({ conversa_id: 5 }).erro).toMatch(/Escreva/);
  });
  it("limita o tamanho do texto e do autor", () => {
    expect(validarNota({ conversa_id: 5, texto: "a".repeat(NOTA_MAX + 500) }).texto).toHaveLength(NOTA_MAX);
    expect(validarNota({ conversa_id: 5, texto: "a", autor: "b".repeat(200) }).autor).toHaveLength(60);
  });
});

describe("validarRemocaoNota", () => {
  it("só aceita id inteiro positivo", () => {
    expect(validarRemocaoNota({ id: 9 })).toEqual({ id: 9 });
    expect(validarRemocaoNota({ id: "9" })).toEqual({ id: 9 });
    expect(validarRemocaoNota({ id: -1 }).erro).toMatch(/inválida/);
    expect(validarRemocaoNota({}).erro).toMatch(/inválida/);
  });
});
