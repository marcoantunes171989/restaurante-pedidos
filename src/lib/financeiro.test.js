import { describe, expect, it } from "vitest";
import { CATEGORIAS, categoriaPadrao, diaDePagamentoValido, diaDoDinheiro, motivoDaRecusa, motivoDeCancelamentoValido, resumoFinanceiro, vendasDosPedidos } from "./financeiro.js";
import { montarDadosDoDashboard } from "../pages/admin/dashboard/dadosDoDashboard.js";

const l = (extra) => ({ id: Math.random(), data: "2026-11-10", tipo: "despesa", status: "pendente", valor: 100, documentoFiscalId: null, ...extra });

describe("resumoFinanceiro", () => {
  it("soma pendentes de receita e despesa, ignorando cancelados e notas fiscais", () => {
    const lista = [
      l({ tipo: "despesa", status: "pendente", valor: 100 }),
      l({ tipo: "despesa", status: "pendente", valor: 50 }),
      l({ tipo: "receita", status: "pendente", valor: 200 }),
      l({ tipo: "despesa", status: "cancelado", valor: 999 }),
      l({ tipo: "despesa", status: "pendente", valor: 10, documentoFiscalId: "doc1" }),
    ];
    const r = resumoFinanceiro(lista);
    expect(r.aPagar).toBe(150);
    expect(r.aReceber).toBe(200);
  });

  it("filtra pagas por período quando desde/ate são informados", () => {
    const lista = [
      l({ tipo: "despesa", status: "pago", data: "2026-11-01", valor: 100 }),
      l({ tipo: "despesa", status: "pago", data: "2026-11-20", valor: 50 }),
      l({ tipo: "receita", status: "pago", data: "2026-11-20", valor: 300 }),
    ];
    const r = resumoFinanceiro(lista, { desde: new Date(2026, 10, 15), ate: new Date(2026, 10, 25) });
    expect(r.despesasPagasPeriodo).toBe(50);
    expect(r.receitasPagasPeriodo).toBe(300);
  });

  it("sem lançamentos devolve zeros", () => {
    expect(resumoFinanceiro([])).toEqual({ aReceber: 0, aPagar: 0, receitasPagasPeriodo: 0, despesasPagasPeriodo: 0 });
  });
});

describe("vendasDosPedidos", () => {
  const pedido = (extra) => ({
    id: Math.random(), table: "Mesa 01", status: "delivered", paymentStatus: "paid", pagamentoForma: "Pix",
    createdAtISO: "2026-11-10T12:00:00", items: [{ name: "Prato", price: 100, quantity: 1 }], ...extra,
  });
  const pedidos = [
    pedido({ cobrado: { total: 80, taxa: 10 } }), // itens 100 + serviço 10 − desconto 30
    pedido({ cobrado: { total: 107, taxa: 0, entrega: 7 }, pagamentoForma: "Dinheiro" }),
    pedido({ paymentStatus: "open", cobrado: { total: 110, taxa: 10 } }),
    pedido({ paymentStatus: "requested", cobrado: { total: 110, taxa: 10 } }),
    pedido({ status: "cancelled", cobrado: { total: 100, taxa: 0 } }),
    pedido({ status: "cancelled", paymentStatus: "open" }),
  ];

  it("usa o valor cobrado, não a soma dos itens", () => {
    const v = vendasDosPedidos([pedidos[0]]);
    expect([v.receita, v.ticket]).toEqual([80, 80]);
    expect(v.formas).toEqual([{ nome: "Pix", valor: 80 }]);
  });

  it("separa pago, em aberto e cancelado", () => {
    const v = vendasDosPedidos(pedidos);
    expect(v.pagos).toHaveLength(2);
    expect(v.receita).toBe(187);
    expect([v.qtdEmAberto, v.emAberto]).toEqual([2, 220]);
    expect(v.formas.reduce((s, f) => s + f.valor, 0)).toBe(v.receita);
  });

  it("fecha com o faturamento do Dashboard", () => {
    const d = montarDadosDoDashboard({ orders: pedidos, periodo: "tudo", agora: new Date("2026-11-11T12:00:00") });
    expect(vendasDosPedidos(pedidos).receita).toBe(d.faturamento);
  });

  it("sem pedidos, tudo zero", () => {
    expect(vendasDosPedidos([])).toMatchObject({ receita: 0, ticket: 0, emAberto: 0, qtdEmAberto: 0, formas: [] });
  });
});

describe("cancelamento de lançamento (migration 390)", () => {
  it("motivo precisa de 5 letras, sem contar espaços nas pontas", () => {
    expect(motivoDeCancelamentoValido("  erro  ")).toBe(false);
    expect(motivoDeCancelamentoValido(" dobro ")).toBe(true);
    expect(motivoDeCancelamentoValido(null)).toBe(false);
    expect(motivoDeCancelamentoValido("a b c d")).toBe(false);
    expect(motivoDeCancelamentoValido("\u00a0\u200b\u2003\n\u3000\t")).toBe(false);
  });
  it("traduz a recusa do banco e, sem motivo conhecido, usa o texto da tela", () => {
    expect(motivoDaRecusa({ message: "lancamento_ja_cancelado" }, "x")).toContain("já foi cancelado");
    expect(motivoDaRecusa({ code: "42501", message: 'new row violates row-level security policy for table "tab_lancamentos"' }, "x")).toContain("não tem permissão");
    expect(motivoDaRecusa({ code: "PGRST204", message: "Could not find the 'motivo_cancelamento' column of 'tab_lancamentos' in the schema cache" }, "x")).toContain("390");
    expect(motivoDaRecusa({ code: "PGRST116", message: "0 rows" }, "x")).toContain("não encontrado");
    expect(motivoDaRecusa(new Error("Failed to fetch"), "Tente de novo.")).toBe("Tente de novo.");
  });
});

describe("dia do pagamento e convênio (migration 391)", () => {
  it("conta paga vale no dia do pagamento; a antiga, sem o dia, na data do lançamento", () => {
    expect(diaDoDinheiro({ data: "2026-11-25", dataPagamento: "2026-12-05" })).toBe("2026-12-05");
    expect(diaDoDinheiro({ data: "2026-11-25", dataPagamento: null })).toBe("2026-11-25");
    const dezembro = { desde: new Date(2026, 11, 1), ate: new Date(2026, 11, 31, 23, 59) };
    const contas = [l({ status: "pago", data: "2026-11-25", dataPagamento: "2026-12-05", valor: 30 }), l({ status: "pago", data: "2026-11-25", valor: 7 })];
    expect(resumoFinanceiro(contas, dezembro).despesasPagasPeriodo).toBe(30);
  });
  it("dia da baixa: até hoje e no máximo 5 anos atrás", () => {
    const hoje = "2026-12-26";
    expect(["2026-12-26", "2021-12-26", "2026-11-05"].map((d) => diaDePagamentoValido(d, hoje))).toEqual([true, true, true]);
    expect(["2026-12-27", "0202-12-05", "2021-12-25", "", null].map((d) => diaDePagamentoValido(d, hoje))).toEqual([false, false, false, false, false]);
  });
  it("Visão Financeira separa quanto das vendas foi em convênio", () => {
    expect(vendasDosPedidos([venda(10, 80), venda(11, 0), venda(12)])).toMatchObject({ receita: 300, emConvenio: 80 });
  });

  const venda = (dia, convenio) => ({ id: `V${dia}`, status: "delivered", paymentStatus: "paid", table: "Balcão", createdAtISO: new Date(2026, dia > 100 ? 10 : 11, dia % 100, 12).toISOString(),
    items: [{ name: "X", price: 100, quantity: 1 }], cobrado: { total: 100, taxa: 0, ...(convenio == null ? {} : { convenio, pagamentoId: dia }) } });
  const painel = (orders, lancamentos) => montarDadosDoDashboard({ orders, products: [{ name: "X", cost: 40 }], periodo: "mes", agora: new Date(2026, 11, 26, 12), financeiro: { situacao: "ok", lancamentos } });
  const total = (d, k) => d.fluxo.reduce((s, x) => s + x[k], 0);
  const titulo = (extra) => ({ id: 9, tipo: "receita", status: "pendente", valor: 80, data: "2026-12-10", empresaConvenioId: 7, pagamentoId: 10, ...extra });

  it("Insumos e Impostos escritos de outro jeito têm a mesma conta", () => {
    const conta = (categoria) => { const d = painel([venda(10, 0)], [l({ status: "pago", categoria, data: "2026-12-05", valor: 50 })]); return [d.resultado.atual.despesas, d.resultado.atual.impostos, d.resultado.atual.resultado, total(d, "saidas")]; };
    ["Insumos", "insumos ", "INSUMO"].forEach((c) => expect(conta(c), c).toEqual([0, 0, 60, 50]));
    ["Impostos", "imposto"].forEach((c) => expect(conta(c), c).toEqual([0, 50, 10, 50]));
    expect(conta("Aluguel")).toEqual([50, 0, 10, 50]);
  });
  it("aluguel lançado em novembro e pago em dezembro sai em dezembro, no resultado e nas saídas", () => {
    const d = painel([venda(10, 0)], [l({ status: "pago", categoria: "Aluguel", data: "2026-11-25", dataPagamento: "2026-12-05", valor: 30 })]);
    expect([d.resultado.atual.despesas, d.resultado.atual.resultado, total(d, "saidas")]).toEqual([30, 30, 30]);
  });
  it("convênio a receber não é entrada, mas a venda continua no resultado", () => {
    const d = painel([venda(10, 80)], [titulo({})]);
    expect([total(d, "entradas"), d.faturamento, d.resultado.atual.resultado]).toEqual([20, 100, 60]);
  });
  it("convênio de novembro recebido em dezembro é entrada de dezembro", () => {
    const d = painel([venda(110, 80), venda(10, 0)], [titulo({ pagamentoId: 110, status: "pago", data: "2026-11-10", dataPagamento: "2026-12-15" })]);
    expect([total(d, "entradas"), d.faturamento]).toEqual([180, 100]);
  });
  it("venda e recebimento no mesmo período não somam duas vezes", () => {
    expect(total(painel([venda(10, 80)], [titulo({ status: "pago", dataPagamento: "2026-12-20" })]), "entradas")).toBe(100);
  });
  it("venda sem a parte em convênio informada conta inteira, a baixa não soma de novo e a tela avisa", () => {
    const d = painel([venda(10)], [titulo({ status: "pago", dataPagamento: "2026-12-20" })]);
    expect([total(d, "entradas"), d.convenioNaoConferido]).toEqual([100, true]);
    expect(painel([venda(10, 80)], [titulo({})]).convenioNaoConferido).toBe(false);
    expect(painel([venda(10)], [titulo({ data: "2026-12-11" })]).convenioNaoConferido).toBe(true); // fechou depois da meia-noite
  });
  it("uma venda antiga sem a informação não duplica, mesmo com outras informadas", () => {
    const d = painel([venda(10), venda(11, 0)], [titulo({ status: "pago", dataPagamento: "2026-12-20" })]);
    expect(total(d, "entradas")).toBe(200);
  });
});

describe("categorias do Financeiro", () => {
  it("a mesma categoria escrita de outro jeito vira a da lista; a própria da loja fica", () => {
    expect(["insumo ", "Insumos.", "AGUA", "salario", "tarifa  bancaria", "Manutencao", "servico"].map(categoriaPadrao)).toEqual(["Insumos", "Insumos", "Água", "Salários", "Tarifas bancárias", "Manutenção", "Serviços"]);
    expect(["Gás", "Insumos/Bebidas", " Insumos da  festa ", "", null].map(categoriaPadrao)).toEqual(["Gás", "Insumos/Bebidas", "Insumos da festa", "", ""]);
  });
  it("nenhuma da lista muda de nome", () => { [...CATEGORIAS.receita, ...CATEGORIAS.despesa].forEach((c) => expect(categoriaPadrao(c)).toBe(c)); });
});

describe("as telas mostram o mesmo total", () => {
  it("Visão Financeira, Lançamentos e Dashboard somam o valor cobrado, sem cancelados", () => {
    const pedido = (id, extra) => ({ id, status: "delivered", paymentStatus: "paid", table: "Mesa 1", createdAtISO: new Date(2026, 11, 10, 12).toISOString(), items: [{ name: "X", price: 100, quantity: 1 }], ...extra });
    const orders = [pedido("A", { cobrado: { total: 95.5, taxa: 10 } }), pedido("B"), pedido("C", { status: "cancelled" }), pedido("D", { cobrado: { total: 112, taxa: 0, entrega: 12 } })];
    const d = montarDadosDoDashboard({ orders, products: [], periodo: "mes", agora: new Date(2026, 11, 26, 12) });
    expect(vendasDosPedidos(orders).receita).toBeCloseTo(317.5, 2);
    expect(d.faturamento).toBeCloseTo(317.5, 2);
  });
});
