// @vitest-environment jsdom
// Texto que cada tela mostra ao abrir e, no Dashboard, o destaque fixo dos gráficos.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DashboardGerencial from "./DashboardGerencial.jsx";
import DashboardPainel from "./dashboard/DashboardPainel.jsx";
import { montarDadosDoDashboard } from "./dashboard/dadosDoDashboard.js";
import AnaliseGerencial from "./AnaliseGerencial.jsx";
import { montarMenuDoAdmin } from "../../app/menuDoAdmin.jsx";
import { telaLiberadaNaEmpresa } from "../../lib/plans.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("Dashboard e Análise Gerencial", () => {
  const agora = new Date(2026, 11, 23, 22);
  const venda = (dia, total, extra = {}) => ({ id: `${dia}-${total}`, createdAtISO: new Date(2026, 11, dia, 12).toISOString(), paymentStatus: "paid", table: "Balcão", items: [{ name: "X", price: total, quantity: 1 }], cobrado: { total, taxa: 0 }, ...extra });
  const montar = (extra) => montarDadosDoDashboard({ periodo: "7", agora, ...extra });

  it("o Dashboard abre em uma tela só, sem abas, e não inventa número sem dados", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial />);
    for (const trecho of ["Vendas de ", "Ainda não há histórico completo para comparar", "Valor por pedido", "Sobrou (estimado)", "Meta do período", "Não cadastrada", "Horários", "Dias da semana", "Mais vendidos", "Por onde você vendeu", "Precisa de você", "Próximos 7 dias"]) {
      expect(texto).toContain(trecho);
    }
    expect(texto).not.toMatch(/NaN|undefined|que de|Notas fiscais/);
  });

  it("os gráficos vêm antes do que precisa de atenção", () => {
    const texto = renderToStaticMarkup(<DashboardPainel dados={montar({ orders: [venda(22, 100)] })} />);
    expect(texto.indexOf("Por onde você vendeu")).toBeLessThan(texto.indexOf("Precisa de você"));
  });

  it("compara as vendas com o período anterior em uma frase, sem traço nem legenda no gráfico", () => {
    const orders = [venda(10, 300), venda(22, 100)];
    const texto = renderToStaticMarkup(<DashboardPainel dados={montar({ orders })} />);
    for (const trecho of ["Vendas de 17/12 a 23/12", "R$ 100,00", "66,7% a menos</span> que de 10/12 a 16/12"]) expect(texto).toContain(trecho);
    expect(texto).not.toMatch(/dp-traco|dp-legenda|Antes:/);
    expect(renderToStaticMarkup(<DashboardPainel dados={montar({ orders: [...orders, venda(23, 60)], periodo: "ontem" })} />)).toContain("Vendas em 22/12");
  });

  it("o destaque começa na maior barra e só muda com clique ou tecla, não com o mouse", async () => {
    const alvo = document.createElement("div");
    document.body.append(alvo);
    const raiz = createRoot(alvo);
    await act(async () => raiz.render(<DashboardPainel dados={montar({ orders: [venda(20, 500), venda(22, 100)] })} />));
    const grafico = alvo.querySelector('[role="slider"][aria-label="Vendas por dia"]');
    grafico.getBoundingClientRect = () => ({ left: 0, width: 700, top: 0, height: 100 });
    const lido = () => grafico.getAttribute("aria-valuetext");
    const mouse = (tipo, clientX) => act(async () => { const e = new MouseEvent(tipo, { bubbles: true, clientX }); Object.defineProperty(e, "pointerType", { value: "mouse" }); grafico.dispatchEvent(e); });
    expect(lido()).toContain("R$ 500,00");
    await mouse("pointermove", 550); // sexta coluna: dia 22
    expect(alvo.querySelector(".dp-balao").textContent).toContain("R$ 100,00");
    expect(lido()).toContain("R$ 500,00");
    await mouse("pointerout", 550);
    expect(alvo.querySelector(".dp-balao")).toBeNull();
    await mouse("click", 550);
    expect(lido()).toContain("R$ 100,00");
    await act(async () => grafico.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })));
    expect(lido()).toMatch(/^Qui 17\/12/);
    await act(async () => raiz.unmount());
    alvo.remove();
  });

  it("o botão do aviso abre a primeira tela liberada; sem nenhuma, não há botão", async () => {
    const lancamentos = [{ tipo: "despesa", status: "pendente", categoria: "Aluguel", valor: 640, vencimento: "2026-12-20", data: "2026-12-20" }];
    const dados = montar({ financeiro: { situacao: "ok", lancamentos } });
    expect(renderToStaticMarkup(<DashboardPainel dados={dados} />)).not.toContain(">Pagar<");
    const alvo = document.createElement("div");
    const raiz = createRoot(alvo);
    const abrir = vi.fn();
    await act(async () => raiz.render(<DashboardPainel dados={dados} podeAbrir={(d) => d === "lancamentos"} abrir={abrir} />));
    await act(async () => alvo.querySelector(".dp-alertas button").click());
    expect(abrir).toHaveBeenCalledWith("lancamentos");
    await act(async () => raiz.unmount());
  });

  it("mostra quatro avisos e abre o restante a pedido", async () => {
    const dados = { ...montar({}), alertas: Array.from({ length: 6 }, (_, i) => ({ texto: `Aviso ${i}`, detalhe: "" })) };
    const alvo = document.createElement("div");
    const raiz = createRoot(alvo);
    await act(async () => raiz.render(<DashboardPainel dados={dados} />));
    expect(alvo.querySelectorAll(".dp-alertas li")).toHaveLength(4);
    expect(alvo.querySelector(".dp-mais").textContent).toBe("Ver mais 2");
    await act(async () => alvo.querySelector(".dp-mais").click());
    expect(alvo.querySelectorAll(".dp-alertas li")).toHaveLength(6);
    await act(async () => raiz.unmount());
  });

  it("loja sem módulo fiscal ou financeiro não vê contas nem quanto sobrou", () => {
    const texto = renderToStaticMarkup(<DashboardGerencial temFinanceiro={false} temFiscal={false} />);
    expect(texto).not.toMatch(/Próximos 7 dias|Sobrou/);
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
