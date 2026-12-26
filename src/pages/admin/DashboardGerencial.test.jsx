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
  it("o Dashboard abre no resumo, com as abas, e não inventa número sem dados", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial />);
    for (const trecho of ["Resumo", "Vendas", "Dinheiro", "Notas fiscais", "Você vendeu", "Média por pedido", "Sobrou (estimado)", "Vendas por", "Meta não cadastrada.", "O que precisa da sua atenção", "Mais vendidos", "Por onde você vendeu", "Como o cliente pagou"]) {
      expect(texto).toContain(trecho);
    }
    expect(texto).not.toMatch(/NaN|undefined|O que fazer agora|Repor estoque/);
  });

  it.each([["vendas", "Vendas por horário"], ["financeiro", "Das vendas ao que sobrou"], ["fiscal", "Situação das notas"]])("a aba %s abre vazia sem erro", (aba, trecho) => {
    const dados = montarDadosDoDashboard({});
    const texto = renderToStaticMarkup(<DashboardPainel dados={dados} periodos={[]} abaInicial={aba} />);
    expect(texto).toContain(trecho);
    expect(texto).not.toMatch(/NaN|undefined/);
  });

  it("canal em queda mostra em Vendas quanto vendeu agora e antes, na mesma linha", () => {
    const venda = (dia, total) => ({ id: dia, createdAtISO: new Date(2026, 11, dia, 12).toISOString(), paymentStatus: "paid", table: "Balcão", items: [{ name: "X", price: total, quantity: 1 }], cobrado: { total, taxa: 0 } });
    const dados = montarDadosDoDashboard({ periodo: "7", agora: new Date(2026, 11, 23, 22), orders: [venda(10, 300), venda(22, 100)] });
    const texto = renderToStaticMarkup(<DashboardPainel dados={dados} periodos={[]} abaInicial="vendas" />);
    const canais = texto.slice(texto.indexOf("Canais comparados com antes"), texto.indexOf("Clientes novos"));
    for (const trecho of ["Vendeu", "Antes", "R$ 100,00", "R$ 300,00", "66,7%"]) expect(canais).toContain(trecho);
    expect(canais).not.toContain('class="dp-some"');
  });

  it("o tempo de preparo não é distorcido por um pedido esquecido", () => {
    const venda = (id, minutos) => ({ id, createdAtISO: new Date(2026, 11, 22, 12).toISOString(), paymentStatus: "paid", table: "Balcão", items: [], preparoEmISO: new Date(2026, 11, 22, 12).toISOString(), prontoEmISO: new Date(2026, 11, 22, 12, minutos).toISOString() });
    const dados = montarDadosDoDashboard({ periodo: "7", agora: new Date(2026, 11, 23, 22), orders: [venda(1, 8), venda(2, 8), venda(3, 500)] });
    const texto = renderToStaticMarkup(<DashboardPainel dados={dados} periodos={[]} abaInicial="vendas" />);
    expect(texto).toContain("Tempo típico de preparo");
    expect(texto).toContain("8 min");
    expect(texto).not.toContain("Tempo médio");
  });

  it("loja sem módulo fiscal ou financeiro não vê a aba nem o resultado", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial temFinanceiro={false} temFiscal={false} />);
    expect(texto).not.toMatch(/>Dinheiro<|Notas fiscais|Sobrou/);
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
