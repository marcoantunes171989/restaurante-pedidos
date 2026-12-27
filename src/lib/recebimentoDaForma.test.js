// Taxa e prazo por forma de pagamento (migration 398): da resposta do banco às telas.
import { describe, expect, it, vi } from "vitest";
import { anotarCobranca, distribuirPagamentos } from "./valoresCobrados.js";
import { aCair, recebidoNaVenda, recebimentosDasVendas } from "./financeiro.js";
import { movimentoDoPeriodo } from "./contas.js";
import { buscarRecebimentos, prazoDigitado, recebimentoDaForma, resumoDoRecebimento, salvarRecebimento, taxaDigitada } from "./recebimentoDaForma.js";
import { emDias } from "./periodos.js";
import { resumoVendas } from "./relatorios/analiseVendas.js";
import { contasPorVencimento, montarDadosDoDashboard, resultadoDoPeriodo } from "../pages/admin/dashboard/dadosDoDashboard.js";

const AGORA = new Date(2026, 11, 26, 22, 30);
const pedido = (id, preco, dia = "2026-12-10") => ({ id, table: "Balcão", status: "delivered", paymentStatus: "paid", createdAtISO: `${dia}T15:00:00Z`, items: [{ name: "X", price: preco, quantity: 1 }] });
const cobrar = (pedidos, composicoes) => anotarCobranca(pedidos, distribuirPagamentos(composicoes, pedidos));
const cartao = (valor, taxa, dia) => ({ forma: "Cartão de Crédito", valor, taxa, dia });
const fechado = (total, extra) => ({ id: 1, pedidos: ["A"], taxaServico: 0, taxaEntrega: 0, total, convenio: 0, ...extra });
const centavos = (v) => Math.round(v * 100);

describe("cartão entra no dia em que cai", () => {
  it("separa o que entrou na hora, o cartão e os pontos", () => {
    const [o] = cobrar([pedido("A", 100)], [fechado(100, { pontos: 10, recebimentos: [cartao(70, 2.45, "2026-12-21")] })]);
    expect(recebidoNaVenda(o)).toBe(20);
    expect(recebimentosDasVendas([o])).toEqual([{ forma: "Cartão de Crédito", dia: "2026-12-21", valor: 70, taxa: 2.45, liquido: 67.55 }]);
  });

  it("conta de vários pedidos: nada sobra nem falta nos centavos", () => {
    const pedidos = [pedido("A", 10), pedido("B", 10), pedido("C", 13.33)];
    const r = cobrar(pedidos, [{ ...fechado(33.33), pedidos: ["A", "B", "C"], recebimentos: [cartao(33.33, 1.07, "2026-12-11")] }]);
    const partes = recebimentosDasVendas(r);
    expect([centavos(partes.reduce((s, x) => s + x.valor, 0)), centavos(partes.reduce((s, x) => s + x.taxa, 0)), r.map(recebidoNaVenda)]).toEqual([3333, 107, [0, 0, 0]]);
  });

  it("partes que passam do total cobrado não deixam a venda negativa", () => {
    const [o] = cobrar([pedido("A", 100)], [fechado(100, { convenio: 60, recebimentos: [cartao(70, 7, "2026-12-11")] })]);
    expect([recebidoNaVenda(o), o.cobrado.recebimentos[0].valor]).toEqual([0, 40]);
  });

  it("banco sem a 398 e venda sem taxa ficam como antes", () => {
    const [o] = cobrar([pedido("A", 100)], [fechado(100)]);
    expect([recebidoNaVenda(o), recebimentosDasVendas([o]), o.cobrado.recebimentos]).toEqual([100, [], undefined]);
  });

  it("venda de novembro que cai em dezembro entra em dezembro; o que cai depois de hoje ainda não entrou", () => {
    const pagos = cobrar([pedido("A", 100, "2026-11-20"), pedido("B", 200)], [
      fechado(100, { recebimentos: [cartao(100, 3, "2026-12-21")] }), { ...fechado(200), id: 2, pedidos: ["B"], recebimentos: [cartao(200, 6, "2027-01-11")] },
    ]);
    const dezembro = movimentoDoPeriodo(pagos, [], [new Date(2026, 11, 1), new Date(2026, 11, 31, 23, 59)], AGORA);
    expect([dezembro.vendas, dezembro.cartao, dezembro.sobra]).toEqual([0, 97, 97]);
    expect(movimentoDoPeriodo(pagos, [], undefined, AGORA).cartao).toBe(97);
    expect([aCair(pagos, "2026-12-26"), aCair(pagos, "2026-12-26", "2027-01-02")]).toEqual([194, 0]);
  });
});

describe("Dashboard", () => {
  const vendas = cobrar([pedido("A", 100, "2026-11-20"), pedido("B", 200)], [
    fechado(100, { recebimentos: [cartao(100, 3, "2026-12-21")] }), { ...fechado(200), id: 2, pedidos: ["B"], recebimentos: [cartao(200, 6, "2026-12-30")] },
  ]);
  const d = montarDadosDoDashboard({ orders: vendas, products: [{ name: "X", cost: 10 }], periodo: "mes", agora: AGORA });

  it("a taxa sai do resultado no mês da venda, e a entrada é a do mês em que caiu", () => {
    expect(d.resultado.atual).toMatchObject({ receita: 200, tarifas: 6, resultado: 184 });
    expect(d.fluxo.reduce((s, x) => s + x.entradas, 0)).toBe(97);
    expect(d.temTaxas).toBe(true);
  });
  it("as entradas são iguais às de Lançamentos", () => {
    const m = movimentoDoPeriodo(vendas, [], [new Date(2026, 11, 1), AGORA], AGORA);
    expect(m.vendas + m.cartao).toBe(d.fluxo.reduce((s, x) => s + x.entradas, 0));
  });
  it("o que ainda vai cair entra em contas a receber, pelo dia", () => {
    expect(contasPorVencimento([], AGORA, recebimentosDasVendas(vendas)).map((f) => f.receber)).toEqual([0, 0, 194, 0, 0]);
  });
  it("venda cancelada não deixa taxa nem recebimento", () => {
    const r = montarDadosDoDashboard({ orders: vendas.map((o) => ({ ...o, status: "cancelled" })), periodo: "mes", agora: AGORA });
    expect([r.fluxo, r.contas, r.temTaxas]).toEqual([null, null, false]);
    expect(resultadoDoPeriodo(resumoVendas([]), [], [new Date(0), AGORA]).tarifas).toBe(0);
  });
});

describe("o que a pessoa digita", () => {
  it("sete dias depois vira o mês e o ano", () => { expect([emDias("2026-12-26", 7), emDias("2027-02-25", 7)]).toEqual(["2027-01-02", "2027-03-04"]); });
  it("taxa e prazo", () => {
    expect(["3,19", "3.19", " 2 % ", "", "100", "1,234", "abc", "-1"].map(taxaDigitada)).toEqual([3.19, 3.19, 2, 0, null, null, null, null]);
    expect(["30", "", "365", "366", "1,5", "-1"].map(prazoDigitado)).toEqual([30, 0, 365, null, null, null]);
    expect([{ taxa: 3.19, prazo: 30 }, { taxa: 0, prazo: 1 }, { taxa: 1, prazo: 0 }, { taxa: 0, prazo: 0 }, null].map(resumoDoRecebimento))
      .toEqual(["Taxa de 3,19% · cai em 30 dias", "Sem taxa · cai em 1 dia", "Taxa de 1% · cai no dia", "", ""]);
  });
  it("leitura por nome, banco sem a migration e recusas em português", async () => {
    const cliente = (data, error = null) => ({ rpc: vi.fn().mockResolvedValue({ data, error }) });
    const mapa = await buscarRecebimentos(cliente([{ forma: "Cartão de Crédito", taxa: 3.5, prazo: 30, desde: "2026-12-01" }]), 1);
    expect(recebimentoDaForma(mapa, " cartão de crédito")).toEqual({ taxa: 3.5, prazo: 30, desde: "2026-12-01" });
    const ausente = { code: "PGRST202", message: "Could not find the function" };
    expect(await buscarRecebimentos(cliente(null, ausente), 1)).toBeNull();
    const salvar = (error) => salvarRecebimento(cliente(null, error), {});
    expect(await salvar(null)).toBeNull();
    expect(await salvar(ausente)).toContain("398");
    for (const c of ["recebimento_taxa_invalida", "recebimento_prazo_invalido", "recebimento_data_invalida", "recebimento_forma_sem_taxa", "recebimento_forma_nao_encontrada", "forbidden"]) expect(await salvar({ message: c })).not.toContain("Tente de novo");
  });
});
