// Render estático: basta o texto que cada tela mostra ao abrir.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DashboardGerencial from "./DashboardGerencial.jsx";
import AnaliseGerencial from "./AnaliseGerencial.jsx";
import { montarMenuDoAdmin } from "../../app/menuDoAdmin.jsx";
import { telaLiberadaNaEmpresa } from "../../lib/plans.js";


describe("Dashboard e Análise Gerencial", () => {
  it("o Dashboard traz as quatro seções e não inventa número sem dados", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial />);
    for (const trecho of ["Visão geral", "Gerencial", "Financeiro", "Fiscal", "Faturamento por dia", "Meta não cadastrada.", "Vendas por horário", "Da receita ao lucro", "Tributos ainda não disponíveis."]) {
      expect(texto).toContain(trecho);
    }
    expect(texto).not.toMatch(/NaN|O que fazer agora|Repor estoque/);
  });

  it("loja sem módulo fiscal ou financeiro esconde a seção", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial temFinanceiro={false} temFiscal={false} />);
    expect(texto).toContain("dg-sem-financeiro");
    expect(texto).toContain("dg-sem-fiscal");
  });

  it("a Análise Gerencial traz só comparativos", () => {
    const texto = renderToStaticMarkup(<AnaliseGerencial />);
    for (const trecho of ["comparado com", "Antes:", "Faturamento nos dois períodos", "Produtos em alta", "Produtos em queda", "Canais de venda", "Formas de pagamento"]) {
      expect(texto).toContain(trecho);
    }
    expect(texto).not.toMatch(/O que fazer agora|Em aberto|Mesas abertas|Repor estoque|Financeiro|Documentos fiscais/);
  });

  it("a tela nova fica no menu e segue a liberação do Dashboard", () => {
    const ids = montarMenuDoAdmin({ currentUser: null }).flatMap((g) => g.itens.map((i) => i.id));
    expect(ids.indexOf("analise-gerencial")).toBe(ids.indexOf("dashboard") + 1);
    const liberacoes = [{ alvoTipo: "tela", alvo: "dashboard", modo: "removido" }];
    expect(telaLiberadaNaEmpresa("analise-gerencial", { liberacoes })).toBe(false);
  });
});
