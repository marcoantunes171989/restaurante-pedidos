import { describe, expect, it } from "vitest";
import { resumoFinanceiro } from "./financeiro.js";

const l = (extra) => ({ id: Math.random(), data: "2026-11-10", tipo: "despesa", status: "pendente", valor: 100, documentoFiscalId: null, ...extra });

describe("resumoFinanceiro", () => {
  it("soma pendentes de receita e despesa, ignorando cancelados e notas fiscais", () => {
    const lista = [
      l({ tipo: "despesa", status: "pendente", valor: 100 }),
      l({ tipo: "despesa", status: "pendente", valor: 50 }),
      l({ tipo: "receita", status: "pendente", valor: 200 }),
      l({ tipo: "despesa", status: "cancelado", valor: 999 }),
      l({ tipo: "despesa", status: "pendente", valor: 10, documentoFiscalId: "doc1" }),
    ];
    const r = resumoFinanceiro(lista);
    expect(r.aPagar).toBe(150);
    expect(r.aReceber).toBe(200);
  });

  it("filtra pagas por período quando desde/ate são informados", () => {
    const lista = [
      l({ tipo: "despesa", status: "pago", data: "2026-11-01", valor: 100 }),
      l({ tipo: "despesa", status: "pago", data: "2026-11-20", valor: 50 }),
      l({ tipo: "receita", status: "pago", data: "2026-11-20", valor: 300 }),
    ];
    const r = resumoFinanceiro(lista, { desde: new Date(2026, 10, 15), ate: new Date(2026, 10, 25) });
    expect(r.despesasPagasPeriodo).toBe(50);
    expect(r.receitasPagasPeriodo).toBe(300);
  });

  it("sem lançamentos devolve zeros", () => {
    expect(resumoFinanceiro([])).toEqual({ aReceber: 0, aPagar: 0, receitasPagasPeriodo: 0, despesasPagasPeriodo: 0 });
  });
});
