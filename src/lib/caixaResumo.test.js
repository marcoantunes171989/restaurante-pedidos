import { describe, expect, it } from "vitest";
import { resumoPorFinalizadora } from "./caixaResumo";

// Fechamento de Caixa cego (F12, mockup 05/12/2026): o esperado por finalizadora não aparece
// na tela (ver PdvFechamentoCaixa.jsx) — só é calculado aqui pra cruzar com o informado na
// fita impressa, depois de encerrar.
describe("resumoPorFinalizadora", () => {
  const movimentos = [
    { tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 1" },
    { tipo: "venda", valor: 50, descricao: "Venda Pix · Mesa 2" },
    { tipo: "estorno", valor: 20, descricao: "Estorno Pix · Mesa 2" },
  ];
  const formas = [{ nome: "Dinheiro" }, { nome: "Pix" }, { nome: "Crédito" }];

  it("dinheiro soma abertura + vendas em dinheiro (passa pela gaveta); as demais não", () => {
    const r = resumoPorFinalizadora(movimentos, 200, formas);
    const porForma = Object.fromEntries(r.map((it) => [it.forma, it.esperado]));
    expect(porForma["Dinheiro"]).toBe(300); // 200 abertura + 100 venda em dinheiro
    expect(porForma["Pix"]).toBe(30); // 50 venda − 20 estorno, sem abertura
  });

  it("inclui formas cadastradas sem nenhum movimento, com esperado 0", () => {
    const r = resumoPorFinalizadora(movimentos, 200, formas);
    const porForma = Object.fromEntries(r.map((it) => [it.forma, it.esperado]));
    expect(porForma["Crédito"]).toBe(0);
  });

  it("sangria desconta só do dinheiro, nunca das outras formas", () => {
    const comSangria = [...movimentos, { tipo: "sangria", valor: 80, descricao: "Sangria" }];
    const r = resumoPorFinalizadora(comSangria, 200, formas);
    const porForma = Object.fromEntries(r.map((it) => [it.forma, it.esperado]));
    expect(porForma["Dinheiro"]).toBe(220); // 300 − 80
    expect(porForma["Pix"]).toBe(30);
  });
});
