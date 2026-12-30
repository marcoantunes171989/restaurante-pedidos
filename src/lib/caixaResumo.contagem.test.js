import { describe, it, expect } from "vitest";
import { resumoDoCaixa } from "./caixaResumo.js";

const venda = (forma, destino, criadoEmISO, valor = 10) => ({ tipo: "venda", valor, descricao: `Venda ${forma} · ${destino}`, criadoEmISO });

describe("quantidade de vendas do caixa", () => {
  it("conta um recebimento com duas formas como uma venda", () => {
    const r = resumoDoCaixa([
      venda("Dinheiro", "Balcão", "2026-12-27T06:26:01Z", 7),
      venda("Cartão de Crédito", "Mesa 07", "2026-12-27T06:46:08Z", 20),
      venda("Cartão de Débito", "Mesa 07", "2026-12-27T06:46:08Z", 51.28),
    ]);
    expect(r.quantidadeDeVendas).toBe(2);
    expect(r.totalVendido).toBe(78.28);
  });

  it("não junta contas diferentes, horas diferentes nem linhas sem hora", () => {
    expect(resumoDoCaixa([venda("PIX", "Mesa 1", "2026-12-27T06:00:00Z"), venda("PIX", "Mesa 2", "2026-12-27T06:00:00Z")]).quantidadeDeVendas).toBe(2);
    expect(resumoDoCaixa([venda("PIX", "Mesa 1", "2026-12-27T06:00:00Z"), venda("PIX", "Mesa 1", "2026-12-27T06:05:00Z")]).quantidadeDeVendas).toBe(2);
    expect(resumoDoCaixa([venda("PIX", "Mesa 1"), venda("PIX", "Mesa 1")]).quantidadeDeVendas).toBe(2);
  });
});
