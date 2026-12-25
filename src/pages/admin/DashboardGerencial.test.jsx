// Render estático: basta o texto que cada tela mostra ao abrir.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DashboardGerencial from "./DashboardGerencial.jsx";
import DashboardPainel from "./dashboard/DashboardPainel.jsx";
import { montarDadosDoDashboard } from "./dashboard/dadosDoDashboard.js";
import AnaliseGerencial from "./AnaliseGerencial.jsx";
import { montarMenuDoAdmin } from "../../app/menuDoAdmin.jsx";
import { telaLiberadaNaEmpresa } from "../../lib/plans.js";


describe("Dashboard e Análise Gerencial", () => {
  it("o Dashboard abre na visão geral, com as abas, e não inventa número sem dados", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial />);
    for (const trecho of ["Visão geral", "Vendas", "Financeiro", "Fiscal", "Ticket médio", "Resultado estimado", "Faturamento por", "Meta não cadastrada.", "Pontos de atenção", "Canais de venda", "Produtos com maior faturamento"]) {
      expect(texto).toContain(trecho);
    }
    expect(texto).not.toMatch(/NaN|undefined|O que fazer agora|Repor estoque/);
  });

  it.each([["vendas", "Faturamento médio por horário"], ["financeiro", "Resultado do período"], ["fiscal", "Situação das notas"]])("a aba %s abre vazia sem erro", (aba, trecho) => {
    const dados = montarDadosDoDashboard({});
    const texto = renderToStaticMarkup(<DashboardPainel dados={dados} periodos={[]} abaInicial={aba} />);
    expect(texto).toContain(trecho);
    expect(texto).not.toMatch(/NaN|undefined/);
  });

  it("loja sem módulo fiscal ou financeiro não vê a aba nem o resultado", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial temFinanceiro={false} temFiscal={false} />);
    expect(texto).not.toMatch(/Financeiro|Fiscal|Resultado estimado/);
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
