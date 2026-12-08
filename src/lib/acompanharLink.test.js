import { describe, expect, it } from "vitest";
import { situacaoDoPedido } from "./acompanharLink.js";

describe("situação no link de acompanhamento", () => {
  it("etapas do pedido", () => {
    expect(situacaoDoPedido({ status: "recebido" }).etapa).toBe(0);
    expect(situacaoDoPedido({ status: "preparando" }).etapa).toBe(1);
    expect(situacaoDoPedido({ status: "finalizado" })).toEqual({ etapa: 2, titulo: "Pronto, aguardando o entregador" });
    expect(situacaoDoPedido({ status: "finalizado", saiuEm: "2026-12-08T20:00:00Z" }).titulo).toBe("Saiu para entrega");
    expect(situacaoDoPedido({ status: "finalizado", saiuEm: "x", entregueEm: "2026-12-08T20:30:00Z" }).etapa).toBe(4);
    expect(situacaoDoPedido({ status: "cancelado" }).etapa).toBe(-1);
  });
});
