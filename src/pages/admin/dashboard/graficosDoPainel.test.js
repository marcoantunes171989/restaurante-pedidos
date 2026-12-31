import { describe, expect, it } from "vitest";
import { contasDaSemana, montarDadosDoDashboard } from "./dadosDoDashboard.js";

const AGORA = new Date(2026, 11, 23, 15, 0); // quarta-feira, 15h
const venda = (diasAtras, hora = 12, total = 100, extra = {}) => {
  const d = new Date(AGORA);
  d.setDate(d.getDate() - diasAtras);
  d.setHours(hora, 0, 0, 0);
  return { id: `${diasAtras}-${hora}-${total}`, createdAtISO: d.toISOString(), paymentStatus: "paid", status: "delivered", table: "Mesa 1", items: [{ name: "X", price: total, quantity: 1 }], cobrado: { total, taxa: 0 }, ...extra };
};
const todoDia = (dias, horas = [12, 20]) => Array.from({ length: dias }, (_, i) => horas.map((h) => venda(i, h))).flat().filter((o) => new Date(o.createdAtISO) <= AGORA);
const montar = (periodo, orders, extra) => montarDadosDoDashboard({ agora: AGORA, periodo, orders, ...extra });
const total = (itens) => itens.reduce((s, p) => s + p.valor, 0);

describe("gráficos do Dashboard", () => {
  it("evolução, horários, produtos e canais somam o mesmo que o número de Vendas", () => {
    const d = montar("30", todoDia(90));
    const vendido = d.indicadores.faturamento[0];
    expect(vendido).toBeGreaterThan(0);
    expect([d.graficos.evolucao.pontos, d.graficos.ritmo[0].pontos, ...d.listas.map((l) => l.itens)].map(total)).toEqual([vendido, vendido, vendido, vendido]);
  });

  it("em um dia só mostra as vendas por hora, sem as horas que não chegaram e sem horários e semana", () => {
    const d = montar("hoje", [venda(1, 9), venda(1, 20), venda(0, 9), venda(0, 14), venda(5)]);
    expect(d.graficos.evolucao.titulo).toBe("Vendas por hora");
    expect(d.graficos.evolucao.pontos.every((p) => Number(p.id) <= 15)).toBe(true);
    expect(total(d.graficos.evolucao.pontos)).toBe(200);
    expect(d.graficos.ritmo).toEqual([]);
  });

  it("o valor por dia da semana usa só dias fechados e exige duas semanas", () => {
    const semana = (periodo) => montar(periodo, todoDia(90)).graficos.ritmo.find((g) => g.id === "semana");
    expect(semana("30").pontos.map((p) => [p.rotulo, p.nome, p.valor])).toEqual([["Seg", "segunda"], ["Ter", "terça"], ["Qua", "quarta"], ["Qui", "quinta"], ["Sex", "sexta"], ["Sáb", "sábado"], ["Dom", "domingo"]].map(([r, n]) => [r, `por ${n}`, 200]));
    expect(semana("7")).toBeUndefined();
    expect(semana("15")).toBeDefined();
  });

  it("listas do maior para o menor, com até cinco produtos e só canal com venda", () => {
    const d = montar("30", ["A", "B", "C", "D", "E", "F"].map((name, i) => venda(i + 1, 12, 10 * (i + 1), { items: [{ name, price: 10 * (i + 1), quantity: 1 }] })));
    expect(d.listas[0].itens.map((x) => x.nome)).toEqual(["F", "E", "D", "C", "B"]);
    expect(d.listas[1].itens).toHaveLength(1);
  });

  it("sem histórico completo diz o motivo em vez de comparar", () => {
    expect(montar("30", todoDia(20)).periodos).toMatchObject({ antes: null, motivo: "Ainda não há histórico completo para comparar" });
    expect(montar("ontem", todoDia(90)).periodos).toMatchObject({ agora: "22/12/2026", antes: "21/12/2026" });
  });
});

describe("avisos e contas do Dashboard", () => {
  it("avisa de produto com estoque baixo, e urgente vem primeiro", () => {
    const products = ["A", "B", "C"].map((name) => ({ name, cost: 1, controlaEstoque: true, estoque: 1, estoqueMinimo: 5 }));
    const lancamentos = [{ tipo: "despesa", status: "pendente", categoria: "Aluguel", valor: 50, vencimento: "2026-12-01", data: "2026-12-01" }];
    const d = montar("30", todoDia(20), { products, financeiro: { situacao: "ok", lancamentos } });
    expect(d.alertas[0]).toMatchObject({ urgente: true, acao: "Pagar" });
    expect(d.alertas.find((a) => a.acao === "Repor")).toMatchObject({ texto: "Estoque baixo", detalhe: "3 produtos" });
    expect(d.alertas.map((a) => a.texto)).toContain("Sem despesa paga");
    expect(d.contasDaSemana).toEqual({ receber: 0, pagar: 0, vencidas: 50, saldo: -50, ate: "30/12" });
  });

  it("o saldo da semana desconta o que já venceu e ignora o que vence depois", () => {
    const faixa = (rotulo, receber, pagar) => ({ rotulo, receber, pagar });
    expect(contasDaSemana([faixa("Vencidas", 90, 10), faixa("Hoje", 5, 20), faixa("Em até 7 dias", 100, 30), faixa("De 8 a 15 dias", 999, 999)], AGORA)).toMatchObject({ receber: 105, pagar: 50, vencidas: 10, saldo: 45 });
    expect(contasDaSemana(null, AGORA)).toBeNull();
  });
});
