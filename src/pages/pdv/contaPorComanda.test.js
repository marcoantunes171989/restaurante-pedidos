import { describe, expect, it } from "vitest";
import { chaveConta, ehMesaBalcao } from "./pdvHelpers";

// Achado testando a balança em HML (07/12/2026): todas as vendas de balcão caíam numa conta só.
describe("conta do PDV — uma conta por comanda de balcão", () => {
  it("balcão com comanda: cada comanda é uma conta", () => {
    expect(chaveConta({ table: "Balcão", command: "HAM-990001" })).toBe("HAM-990001");
    expect(chaveConta({ table: "Balcão", command: "HAM-958714" })).toBe("HAM-958714");
    expect(chaveConta({ table: "Balcao", command: "CHU-0042" })).toBe("CHU-0042");
    expect(chaveConta({ table: "", command: "CHU-0043" })).toBe("CHU-0043");
  });

  it("mesa continua somando os pedidos da mesa, mesmo com comandas diferentes", () => {
    expect(chaveConta({ table: "Mesa 07", command: "CMD-1" })).toBe("Mesa 07");
    expect(chaveConta({ table: "Mesa 07", command: "CMD-2" })).toBe("Mesa 07");
  });

  it("delivery/retirada continua pela comanda", () => {
    expect(chaveConta({ table: "Externo · Entrega", command: "EXT-123456" })).toBe("EXT-123456");
  });

  it("balcão sem comanda continua na conta Balcão", () => {
    expect(chaveConta({ table: "Balcão", command: "" })).toBe("Balcão");
  });

  it("reconhece balcão", () => {
    expect(ehMesaBalcao("Balcão")).toBe(true);
    expect(ehMesaBalcao("balcao")).toBe(true);
    expect(ehMesaBalcao("")).toBe(true);
    expect(ehMesaBalcao("Mesa 01")).toBe(false);
  });
});
