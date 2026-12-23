// Render estático: basta o texto que cada tela mostra ao abrir.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DashboardGerencial from "./DashboardGerencial.jsx";
import AnaliseGerencial from "./AnaliseGerencial.jsx";
import { montarMenuDoAdmin } from "../../app/menuDoAdmin.jsx";
import { telaLiberadaNaEmpresa } from "../../lib/plans.js";


describe("Dashboard e Análise Gerencial", () => {
  it("o Dashboard traz cartões só com nome e valor, mais os painéis", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial />);
    for (const trecho of ["Operação", "Resultado do período", "Faturamento", "Evolução do faturamento", "O que fazer agora", "Produtos que mais faturam", "Repor estoque", "Documentos fiscais"]) {
      expect(texto).toContain(trecho);
    }
    expect(texto).not.toMatch(/vs\.|Nenhum pedido pendente|Salão livre|Antes:/);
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
