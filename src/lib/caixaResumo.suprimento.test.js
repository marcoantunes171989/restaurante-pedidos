import { describe, expect, it } from "vitest";
import { resumoDoCaixa, resumoPorFinalizadora } from "./caixaResumo";
import { montarRelatorioFechamento } from "./relatorioFechamentoCaixa";

// Suprimento lançado no PDV (F11): soma no esperado em dinheiro, no resumo do turno e no fechamento.
const MOVIMENTOS = [
  { tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 1" },
  { tipo: "venda", valor: 70, descricao: "Venda PIX · Mesa 2" },
  { tipo: "suprimento", valor: 80, descricao: "Reforço de troco", criadoEmISO: "2026-12-25T10:00:00Z" },
  { tipo: "sangria", valor: 150, descricao: "Recolhimento para o cofre", criadoEmISO: "2026-12-25T11:00:00Z" },
];

describe("suprimento no caixa", () => {
  it("resumo do turno: abertura + suprimentos − sangrias + vendas em dinheiro", () => {
    const r = resumoDoCaixa(MOVIMENTOS, 200);
    expect(r).toMatchObject({ suprimentos: 80, sangrias: 150, esperadoEmDinheiro: 230, totalVendido: 170, quantidadeDeVendas: 2 });
  });

  it("fechamento: só o dinheiro leva o suprimento; o relatório mostra o movimento", () => {
    const formas = [{ nome: "Dinheiro" }, { nome: "PIX" }];
    const porForma = Object.fromEntries(resumoPorFinalizadora(MOVIMENTOS, 200, formas).map((f) => [f.forma, f.esperado]));
    expect(porForma).toEqual({ Dinheiro: 230, PIX: 70 });

    const rel = montarRelatorioFechamento({ movimentos: MOVIMENTOS, valorAbertura: 200, formasPagamento: formas, informados: { Dinheiro: 230 } });
    expect(rel.movimentoDinheiro).toMatchObject({ suprimentos: { qtd: 1, valor: 80 }, sangrias: { qtd: 1, valor: 150 }, esperadoNaGaveta: 230 });
    expect(rel.quebraCaixa).toBe(0);
  });
});
