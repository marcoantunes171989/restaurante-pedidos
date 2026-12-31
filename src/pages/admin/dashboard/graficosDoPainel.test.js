import { describe, expect, it } from "vitest";
import { contasDaSemana, montarDadosDoDashboard } from "./dadosDoDashboard.js";
import { textoDaBarra } from "./formatos.js";

const AGORA = new Date(2026, 11, 23, 15, 0); // quarta-feira, 15h
const venda = (diasAtras, hora = 12, total = 100, extra = {}) => {
  const d = new Date(AGORA);
  d.setDate(d.getDate() - diasAtras);
  d.setHours(hora, 0, 0, 0);
  return { id: `${diasAtras}-${hora}-${total}`, createdAtISO: d.toISOString(), paymentStatus: "paid", status: "delivered", table: "Mesa 1", items: [{ name: "X", price: total, quantity: 1 }], cobrado: { total, taxa: 0 }, ...extra };
};
const todoDia = (dias, horas = [12, 20]) => Array.from({ length: dias }, (_, i) => horas.map((h) => venda(i, h))).flat().filter((o) => new Date(o.createdAtISO) <= AGORA);
const montar = (periodo, orders, extra) => montarDadosDoDashboard({ agora: AGORA, periodo, orders, ...extra });
const grafico = (d, id) => d.graficos.find((g) => g.id === id);
const total = (g, campo) => g.pontos.reduce((s, p) => s + (p[campo] ?? 0), 0);

describe("gráficos do Dashboard", () => {
  it("as barras e os traços somam o mesmo que o número de Vendas", () => {
    const d = montar("30", todoDia(90));
    const [agora, antes] = d.indicadores.faturamento;
    for (const id of ["evolucao", "produtos", "canais"]) expect([total(grafico(d, id), "valor"), total(grafico(d, id), "anterior")]).toEqual([agora, antes]);
    expect(total(grafico(d, "horario"), "valor") * 30).toBeCloseTo(agora);
    expect(total(grafico(d, "horario"), "anterior") * 30).toBeCloseTo(antes);
  });

  it("o dia de hoje, pela metade, não aparece como queda", () => {
    const hoje = grafico(montar("30", todoDia(90)), "evolucao").pontos.at(-1);
    expect([hoje.valor, hoje.anterior, hoje.variacao]).toEqual([100, 100, 0]);
  });

  it("em Hoje, a hora atual compara só até esta mesma hora e a que não chegou fica sem valor", () => {
    const meiaHora = (diasAtras, minuto) => { const o = venda(diasAtras, 15); const d = new Date(o.createdAtISO); d.setMinutes(minuto); return { ...o, id: `${o.id}-${minuto}`, createdAtISO: d.toISOString() }; };
    const d = montar("hoje", [venda(1, 9), meiaHora(1, 0), meiaHora(1, 40), venda(1, 20), venda(0, 9), meiaHora(0, 0), venda(5)]);
    const g = grafico(d, "evolucao");
    expect(g.titulo).toBe("Vendas por hora");
    const em = (h) => g.pontos.find((p) => p.id === String(h));
    expect([em(15).valor, em(15).anterior]).toEqual([100, 100]);
    expect([em(20).valor, em(20).anterior, em(20).variacao]).toEqual([null, 100, null]);
    expect(d.graficos.map((x) => x.id)).toEqual(["evolucao", "produtos", "canais"]);
  });

  it("a média por dia da semana usa só dias fechados e exige duas semanas", () => {
    const g = grafico(montar("30", todoDia(90)), "semana");
    expect(g.pontos.map((p) => [p.rotulo, p.valor, p.anterior])).toEqual(["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((d) => [d, 200, 200]));
    expect(grafico(montar("7", todoDia(90)), "semana")).toBeUndefined();
    expect(grafico(montar("15", todoDia(90)), "semana")).toBeDefined();
  });

  it("sem histórico completo não há traço nem variação", () => {
    const d = montar("30", todoDia(20));
    expect(d.periodos).toMatchObject({ antes: null, motivo: "Ainda não há histórico completo para comparar" });
    for (const g of d.graficos) for (const p of g.pontos) expect([p.anterior, p.variacao]).toEqual([null, null]);
  });

  it("período já encerrado compara dias inteiros", () => {
    const d = montar("ontem", todoDia(90));
    expect(d.periodos).toEqual(expect.objectContaining({ agora: "22/12/2026", antes: "21/12/2026", duracao: "1 dia", regra: "dia inteiro" }));
    expect(d.vendidoHoje).toBe(100);
  });

  it("número em cima da barra", () => {
    expect([textoDaBarra(7040.6, 5), textoDaBarra(980, 5), textoDaBarra(2802.7, 7)]).toEqual(["7,0 mil", "980", "2.803"]);
  });
});

describe("avisos e contas do Dashboard", () => {
  it("avisa de produto com estoque baixo, e urgente vem primeiro", () => {
    const products = ["A", "B", "C"].map((name) => ({ name, cost: 1, controlaEstoque: true, estoque: 1, estoqueMinimo: 5 }));
    const lancamentos = [{ tipo: "despesa", status: "pendente", categoria: "Aluguel", valor: 50, vencimento: "2026-12-01", data: "2026-12-01" }];
    const d = montar("30", todoDia(20), { products, financeiro: { situacao: "ok", lancamentos } });
    expect(d.alertas[0]).toMatchObject({ urgente: true, acao: "Pagar" });
    expect(d.alertas.find((a) => a.acao === "Repor")).toMatchObject({ texto: "3 produtos com estoque baixo", detalhe: "A, B e mais 1" });
    expect(d.alertas.map((a) => a.texto)).toContain("Nenhuma despesa paga no período");
    expect(d.contasDaSemana).toEqual({ receber: 0, pagar: 0, vencidas: 50, saldo: -50, ate: "30/12" });
  });

  it("o saldo da semana desconta o que já venceu e ignora o que vence depois", () => {
    const faixa = (rotulo, receber, pagar) => ({ rotulo, receber, pagar });
    expect(contasDaSemana([faixa("Vencidas", 90, 10), faixa("Hoje", 5, 20), faixa("Em até 7 dias", 100, 30), faixa("De 8 a 15 dias", 999, 999)], AGORA)).toMatchObject({ receber: 105, pagar: 50, vencidas: 10, saldo: 45 });
    expect(contasDaSemana(null, AGORA)).toBeNull();
  });
});
