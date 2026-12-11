import { describe, expect, it } from "vitest";
import { rotuloPedidosDaConta } from "./pdvHelpers";

describe("rotuloPedidosDaConta", () => {
  it("um pedido: 'Pedido Nº X' pelo número, nunca pelo código interno", () => {
    expect(rotuloPedidosDaConta([{ id: "PED-851507265", numero: 5 }])).toBe("Pedido Nº 5");
  });
  it("vários pedidos: só a quantidade", () => {
    expect(rotuloPedidosDaConta([{ id: "a", numero: 5 }, { id: "b", numero: 3 }])).toBe("2 pedidos");
  });
  it("sem pedidos: vazio", () => {
    expect(rotuloPedidosDaConta([])).toBe("");
    expect(rotuloPedidosDaConta()).toBe("");
  });
});
