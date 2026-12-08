import { describe, expect, it } from "vitest";
import { canalControle, controlePorCanal, formatarPct, totaisControle } from "./analiseCanais.js";

const pago = (table, valor, extra = {}) => ({ table, status: "delivered", paymentStatus: "paid", items: [{ name: "X", quantity: 1, price: valor }], ...extra });

describe("canal detalhado do pedido", () => {
  it.each([
    [{ table: "Externo · Entrega" }, "entrega"],
    [{ table: "Externo · Entrega", origem: "whatsapp" }, "whatsapp"],
    [{ table: "Externo · Retirada" }, "retirada"],
    [{ table: "Externo · Consumo no local" }, "local"],
    [{ table: "Externo" }, "local"],
    [{ table: "Balcão" }, "balcao"],
    [{ table: "Mesa 07", command: "CMD-1" }, "mesa"],
    [{ table: "", command: "" }, "outros"],
  ])("%o → %s", (pedido, esperado) => {
    expect(canalControle(pedido)).toBe(esperado);
  });
});

describe("controle por canal", () => {
  // Retirada e consumo no local não cobram taxa de serviço; Mesa cobra 10% (regra antiga sem `cobrado`).
  const atuais = [
    pago("Externo · Entrega", 60), pago("Externo · Entrega", 40),
    pago("Balcão", 50, { cobrado: { total: 50, taxa: 0 } }),
    pago("Externo · Retirada", 50),
    { table: "Externo · Entrega", status: "cancelled", paymentStatus: "open", items: [{ name: "X", quantity: 1, price: 30 }] },
    { table: "Mesa 1", command: "C1", status: "preparing", paymentStatus: "open", items: [] },
  ];
  const anteriores = [pago("Externo · Entrega", 50), pago("Balcão", 100, { cobrado: { total: 100, taxa: 0 } })];

  it("quantidade, valor, % e variação por canal", () => {
    const { linhas, totalPedidos, totalValor } = controlePorCanal(atuais, anteriores);
    expect(totalPedidos).toBe(4);
    expect(totalValor).toBe(200);
    const entrega = linhas.find((l) => l.id === "entrega");
    expect(entrega).toMatchObject({ pedidos: 2, valor: 100, cancelados: 1, pctPedidos: 50, pctValor: 50, ticket: 50, varValor: 100 });
    const balcao = linhas.find((l) => l.id === "balcao");
    expect(balcao.varValor).toBe(-50);
    const retirada = linhas.find((l) => l.id === "retirada");
    expect(retirada.anteriorPedidos).toBe(0);
    expect(retirada.varValor).toBeNull();
    expect(linhas.find((l) => l.id === "mesa")).toMatchObject({ pedidos: 0, abertos: 1 });
    expect(linhas.find((l) => l.id === "outros")).toBeUndefined();
  });

  it("sem período anterior não há variação", () => {
    const { linhas } = controlePorCanal(atuais, null);
    expect(linhas.every((l) => l.varValor === null && l.anteriorPedidos === null)).toBe(true);
  });

  it("totais do período", () => {
    expect(totaisControle(atuais)).toMatchObject({ pedidos: 4, valor: 200, cancelados: 1, abertos: 1, ticket: 50 });
  });

  it("formata %", () => {
    expect(formatarPct(0.42)).toBe("0,4%");
    expect(formatarPct(38.6)).toBe("39%");
    expect(formatarPct(null)).toBe("—");
  });
});
