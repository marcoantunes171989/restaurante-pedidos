import { describe, expect, it } from "vitest";
import { analisarTurno } from "./pdvAnaliseTurno.js";

const pago = (id, table, pagamentoForma, price, updatedAtISO) => ({
  id, table, pagamentoForma, updatedAtISO, taxaServico: 0, paymentStatus: "paid", items: [{ name: "X", price, quantity: 1 }],
});

describe("analisarTurno", () => {
  it("separa mesa e delivery, divide o pagamento misto e ordena do mais recente", () => {
    const a = analisarTurno({
      pagosHoje: [
        pago("1", "Mesa 01", "PIX", 100, "2026-12-16T10:00:00Z"),
        pago("2", "Externo · Entrega", "PIX + Dinheiro", 50, "2026-12-16T12:00:00Z"),
      ],
      contasAbertas: [{ total: 30, externo: false }, { total: 20, externo: true }],
      mesasOcupadas: 2, mesasDisponiveis: 8,
    });
    expect([a.fatMesa, a.fatDelivery, a.maiorVenda, a.totalAberto, a.ocupacaoPct]).toEqual([100, 50, 100, 50, 20]);
    expect(a.porForma).toEqual([
      { nome: "PIX", valor: 125, qtd: 2, pct: 83 },
      { nome: "Dinheiro", valor: 25, qtd: 1, pct: 17 },
    ]);
    expect(a.pagosOrdenados.map((o) => o.id)).toEqual(["2", "1"]);
  });

  it("sem movimento, tudo zerado e sem divisão por zero", () => {
    const a = analisarTurno();
    expect([a.totalAberto, a.ticketMesa, a.ticketDelivery, a.maiorVenda, a.ocupacaoPct, a.porForma.length]).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
