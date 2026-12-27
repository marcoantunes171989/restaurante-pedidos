import { describe, expect, it, vi } from "vitest";
import { blocosDoPeriodo, contasPorVencimento, janelaDoPeriodo, montarDadosDoDashboard, motivoDoCancelamento, pontosDeAtencao } from "./dadosDoDashboard.js";
import { duracao, marcasDoEixo, media, pct, reais, variacao } from "./formatos.js";
import { lerNotasDesde } from "../../../lib/fiscal/notasFiscais.js";
import { resumoVendas } from "../../../lib/relatorios/analiseVendas.js";
import { buscarNotas } from "./useDadosAoVivo.js";

const AGORA = new Date(2026, 11, 23, 22, 0); // quarta-feira
const em = (dia, hora = 12, mes = 11) => new Date(2026, mes, dia, hora).toISOString();
const pedido = (dia, extra = {}) => ({
  id: `${dia}-${Math.random()}`, createdAtISO: em(dia), paymentStatus: "paid", status: "delivered", table: "Mesa 1",
  items: [{ name: "X", price: 100, quantity: 1 }], cobrado: { total: 100, taxa: 0 }, ...extra,
});
const montar = (extra) => montarDadosDoDashboard({ agora: AGORA, periodo: "7", ...extra });
const nota = (id, extra = {}) => ({ id, modelo: 65, status: "autorizado", ambiente: "producao", criadoEm: em(22), valorTotal: 10, tpEmis: 1, ...extra });
const lanc = (extra) => ({ tipo: "despesa", status: "pago", categoria: "Aluguel", valor: 10, data: "2026-12-22", ...extra });
const soma = (lista, de) => lista.reduce((s, x) => s + de(x), 0);

describe("dados do Dashboard", () => {
  it("horas viram média por dia do período", () => {
    const d = montar({ orders: [pedido(22), pedido(23)] });
    expect(d.horas).toEqual([{ rotulo: "12h", valor: 200 / 7 }]);
  });

  it("o mapa de calor divide pelas vezes que o dia da semana ocorreu", () => {
    const d = montarDadosDoDashboard({ agora: AGORA, periodo: "15", orders: [pedido(23), pedido(16)] });
    const quarta = d.calor.linhas.find((l) => l.dia === "Qua");
    expect(quarta.valores).toEqual([2 / 3]); // 2 pedidos em 3 quartas (9, 16 e 23/12)
  });

  it("blocos: diário até 7 dias, de 3 em 3, de 5 em 5 e por mês, nunca mais de 12", () => {
    const blocos = (periodo, ini = "", fim = "") => blocosDoPeriodo(janelaDoPeriodo({ periodo, ini, fim, agora: AGORA }));
    expect(blocos("7")).toHaveLength(7);
    expect(blocos("15")).toHaveLength(5);
    expect(blocos("30")).toHaveLength(6);
    expect(blocos("periodo", "2026-10-01", "2026-12-23").map((b) => b.rotulo)).toEqual(["out/26", "nov/26", "dez/26"]);
    expect(blocos("periodo", "2023-01-01").length).toBeLessThanOrEqual(12);
  });

  it("cliente novo é o do primeiro pedido da vida; depois é recorrente", () => {
    const d = montar({ orders: [pedido(1, { customer: "Ana" }), pedido(22, { customer: "Ana" }), pedido(22, { customer: "Bia" }), pedido(23, { customer: "Bia" }), pedido(23, { customer: "Bia" })] });
    const [dia22, dia23] = d.clientes.slice(-2);
    expect([dia22.novos, dia22.recorrentes]).toEqual([1, 1]);
    expect([dia23.novos, dia23.recorrentes]).toEqual([0, 1]);
  });

  it("agrupa os motivos de cancelamento", () => {
    expect(motivoDoCancelamento("Erro no pedido — autorizado por Maria")).toBe("Erro no pedido");
    expect(motivoDoCancelamento("DESISTÊNCIA")).toBe("Desistência");
    expect(motivoDoCancelamento("cliente foi embora")).toBe("Outro");
    expect(motivoDoCancelamento(null)).toBe("Não informado");
  });

  it("separa as contas por faixa de vencimento e ignora o que passa de 30 dias", () => {
    const aberta = (vencimento, extra) => lanc({ status: "pendente", vencimento, ...extra });
    const faixas = contasPorVencimento([
      aberta("2026-12-22"), aberta("2026-12-23"), aberta("2026-12-30"), aberta("2026-12-31"),
      aberta("2027-01-08", { tipo: "receita" }), aberta("2027-03-01"), aberta("2026-12-23", { documentoFiscalId: 9 }),
    ], AGORA);
    expect(faixas.map((f) => [f.receber, f.pagar])).toEqual([[0, 10], [0, 10], [0, 10], [0, 10], [10, 0]]);
  });

  it("conta sem vencimento não aparece como vencida: tem linha própria", () => {
    const faixas = contasPorVencimento([lanc({ status: "pendente", data: "2026-12-01", vencimento: null })], AGORA);
    expect([faixas[0].pagar, faixas.at(-1)]).toEqual([0, { rotulo: "Sem vencimento", receber: 0, pagar: 10 }]);
  });

  it("o lucro não desconta os insumos duas vezes e o fluxo não soma venda repetida", () => {
    const lancamentos = [
      lanc({ categoria: "Insumos", valor: 30 }), lanc({ categoria: "Impostos", valor: 5 }), lanc({ valor: 20 }),
      lanc({ tipo: "receita", valor: 7 }), lanc({ tipo: "receita", valor: 999, pagamentoId: 1 }),
    ];
    const d = montar({ orders: [pedido(22)], products: [{ name: "X", cost: 40 }], financeiro: { situacao: "ok", lancamentos } });
    expect(d.resultado.atual).toEqual({ receita: 100, vendaComCusto: 100, produtos: 40, margem: 60, margemPct: 60, semCusto: 0, taxas: 0, tarifas: 0, impostos: 5, despesas: 20, resultado: 35 });
    expect(d.despesas).toEqual([{ rotulo: "Aluguel", valor: 20 }]); // soma igual à linha de despesas do resultado
    expect(d.indicadores.resultado[0]).toBe(35);
    const dia22 = d.fluxo[d.fluxo.length - 2];
    expect([dia22.entradas, dia22.saidas]).toEqual([107, 55]);
  });

  it("avisa quando a margem só tem custo de parte das vendas", () => {
    const d = montar({ orders: [pedido(22, { items: [{ name: "X", price: 60, quantity: 1 }, { name: "Y", price: 40, quantity: 1 }] })], products: [{ name: "X", cost: 10 }] });
    expect(d.cobertura).toBe(60);
    expect(d.alertas.map((a) => a.texto)).toContain("Custo cadastrado em 60% das vendas");
  });

  it("notas: só as do ambiente, sem as descartadas, com cada pendência contada uma vez", () => {
    const notas = [
      nota(1), nota(2, { status: "cancelado" }), nota(3, { status: "descartado" }), nota(4, { ambiente: "homologacao" }),
      nota(5, { status: "contingencia", tpEmis: 9 }), nota(6, { status: "erro" }), nota(7, { status: "rejeitado", modelo: 55 }),
    ];
    const d = montar({ orders: [pedido(22)], fiscal: { situacao: "ok", notas, ambiente: "producao" } });
    expect(d.notas).toEqual({ emitidas: 5, autorizadas: 1, canceladas: 1, contingencia: 1, rejeitadas: 1, aguardando: 1, outras: 0 });
    expect(d.notasDia[d.notasDia.length - 2]).toMatchObject({ nfce: 4, nfe: 1 });
    expect(d.comNota).toEqual({ nfce: 10, nfe: 0, total: 100 });
  });

  it("em Hoje, a nota emitida numa hora sem venda também ganha coluna", () => {
    const d = montarDadosDoDashboard({ agora: AGORA, periodo: "hoje", orders: [pedido(23)], fiscal: { situacao: "ok", ambiente: "producao", notas: [nota(1, { criadoEm: em(23, 15) })] } });
    expect(d.serie.map((p) => p.rotulo)).toEqual(["12h", "15h"]);
    expect(d.notasDia.map((x) => x.nfce)).toEqual([0, 1]);
  });

  it("lê mais de 200 notas até cobrir o período e diz quando não deu", async () => {
    const banco = Array.from({ length: 450 }, (_, i) => ({ id: i, criado_em: new Date(AGORA - i * 3600e3).toISOString() }));
    const supabase = { rpc: vi.fn(async (_n, p) => ({ data: { documentos: banco.filter((d) => !p.p_antes || d.criado_em < p.p_antes).slice(0, p.p_limite) } })) };
    const tudo = await lerNotasDesde(supabase, 1, null);
    expect([tudo.notas.length, tudo.coberto]).toEqual([450, true]);
    expect((await lerNotasDesde(supabase, 1, null, 200)).coberto).toBe(false);
    expect((await lerNotasDesde(supabase, 1, new Date(AGORA - 100 * 3600e3))).notas).toHaveLength(200);
  });

  it("tempo de preparo: média, metade e nove em cada dez, só dos pedidos com as duas horas", () => {
    const preparado = (dia, minutos, extra) => pedido(dia, { preparoEmISO: em(dia, 12), prontoEmISO: new Date(new Date(em(dia, 12)).getTime() + minutos * 60000).toISOString(), ...extra });
    const d = montar({ orders: [preparado(22, 10), preparado(22, 20), preparado(23, 60), preparado(23, 500, { status: "cancelled" }), pedido(23), preparado(12, 15), pedido(1)] });
    expect(d.preparo).toEqual({ media: 30, metade: 20, nove: 52, medidos: 3, pedidos: 4, anterior: 15 });
    expect([duracao(d.preparo.media), duracao(65), duracao(0.2)]).toEqual(["30 min", "1 h 05 min", "menos de 1 min"]);
    expect(montar({ orders: [pedido(22)] }).preparo).toBeNull();
  });

  it("data inicial e final: pega os dois dias inteiros e compara com os dias anteriores", () => {
    const orders = [5, 9, 10, 12, 13].map((dia) => pedido(dia, { createdAtISO: em(dia, dia === 12 ? 23 : 0) }));
    const d = montarDadosDoDashboard({ agora: AGORA, periodo: "periodo", ini: "2026-12-10", fim: "2026-12-12", orders });
    expect([d.intervalo, d.comparacao]).toEqual(["10/12 a 12/12/2026", "comparado com 07/12 a 09/12/2026"]);
    expect(d.indicadores.pedidos).toEqual([2, 1]);
  });

  it("em Hoje, a hora que ainda não chegou fica sem valor", () => {
    const d = montarDadosDoDashboard({ agora: new Date(2026, 11, 23, 15, 0), periodo: "hoje", orders: [pedido(23), pedido(22), { ...pedido(22), createdAtISO: em(22, 20) }] });
    expect(d.serie.map((p) => p.valor)).toEqual([100, 0, 0, 0, null, null, null, null, null]);
    expect(d.serie.at(-1).anterior).toBe(100);
    expect(d.comparacao).toBe("comparado com ontem até esta mesma hora");
    expect(d.indicadores.pedidos).toEqual([1, 1]); // a venda de ontem às 20h fica de fora às 15h
    expect(d.indicadores.faturamento).toEqual([100, 100]);
  });

  it("loja sem histórico no começo do período anterior não ganha comparação", () => {
    const d = montar({ orders: [pedido(12), pedido(22), pedido(23)] }); // anterior: 10 a 16/12
    expect(d.indicadores.faturamento).toEqual([200, null]);
    expect(d.serie.every((p) => p.anterior == null)).toBe(true);
    expect(d.comparacao).toBe("ainda não há histórico completo para comparar");
    expect(montar({ orders: [pedido(10), pedido(22)] }).indicadores.faturamento).toEqual([100, 100]);
  });

  it("em Hoje, o que sobrou não é comparado com a despesa de ontem inteira", () => {
    const d = montarDadosDoDashboard({ agora: new Date(2026, 11, 23, 15, 0), periodo: "hoje", orders: [pedido(23), pedido(22)], products: [{ name: "X", cost: 40 }], financeiro: { situacao: "ok", lancamentos: [lanc({ valor: 80 })] } });
    expect(d.indicadores.resultado).toEqual([60, null]);
    expect([d.resultado.anterior.despesas, d.resultado.anterior.receita]).toEqual([null, 100]);
  });

  it("insumos não contam como despesa lançada e falha de leitura aparece nos pontos de atenção", () => {
    expect(montar({ orders: [pedido(22)], financeiro: { situacao: "ok", lancamentos: [lanc({ categoria: "Insumos" })] } }).semDespesas).toBe(true);
    const d = montar({ orders: [pedido(22)], financeiro: { situacao: "erro" } });
    expect(d.alertas.map((x) => x.texto)).toContain("O financeiro não carregou");
  });

  it("avisa quando não há despesa lançada e quando os cancelamentos sobem", () => {
    expect(montar({ orders: [pedido(22)] }).semDespesas).toBe(true);
    expect(montar({ orders: [pedido(22)], financeiro: { situacao: "ok", lancamentos: [lanc({})] } }).semDespesas).toBe(false);
    expect(montar({ orders: [pedido(22)], financeiro: { situacao: "ok", lancamentos: [lanc({ categoria: "Impostos" })] } }).semDespesas).toBe(true);
    const d = montar({ orders: [pedido(10), pedido(22, { status: "cancelled" })] });
    expect(d.alertas.map((a) => a.texto)).toContain("1 pedido cancelado");
  });

  it("sem dados, nada vira NaN nem ganha comparação inventada", () => {
    for (const periodo of ["hoje", "30", "tudo"]) {
      const d = montarDadosDoDashboard({ agora: AGORA, periodo });
      expect(JSON.stringify(d)).not.toContain("NaN");
      for (const k of ["canais", "produtos", "horas", "calor", "clientes", "cancelamentos", "pagamentos", "despesas", "fluxo", "contas", "meta"]) expect(d[k]).toBeNull();
      expect(Object.values(d.indicadores).map((par) => par[1])).toEqual(Array(7).fill(null));
      expect(d.alertas).toEqual([]);
    }
  });

  it("a margem é a mesma de Relatórios: sem taxa de serviço e sem produto sem custo", () => {
    const orders = [pedido(22, { items: [{ name: "X", price: 60, quantity: 1 }, { name: "Y", price: 40, quantity: 1 }], cobrado: { total: 110, taxa: 10 } })];
    const products = [{ name: "X", cost: 24 }];
    const d = montar({ orders, products });
    expect(d.indicadores.margem[0]).toBe(resumoVendas(orders, products).margemPct);
    expect(d.resultado.atual).toMatchObject({ receita: 110, vendaComCusto: 60, produtos: 24, margem: 36, margemPct: 60, semCusto: 40, taxas: 10, resultado: 86 });
  });

  it("número que a SEFAZ confirmou não usado não conta como nota aguardando", () => {
    const notas = [nota(1), nota(2, { status: "erro" }), nota(3, { status: "erro", cStat: 217, contingenciaNumero: 9 })];
    const d = montar({ orders: [pedido(22)], fiscal: { situacao: "ok", notas, ambiente: "producao" } });
    expect(d.notas).toMatchObject({ emitidas: 2, autorizadas: 1, aguardando: 1 });
    expect(soma(d.notasDia, (x) => x.nfce + x.nfe)).toBe(2);
  });

  it("sem venda e com despesa paga, sobra a despesa negativa", () => {
    const d = montar({ orders: [], financeiro: { situacao: "ok", lancamentos: [lanc({ valor: 80 }), lanc({ categoria: "Impostos", valor: 5 })] } });
    expect([d.indicadores.resultado[0], d.indicadores.margem[0]]).toEqual([-85, null]);
  });

  it("sem custo cadastrado não há margem nem resultado", () => {
    const d = montar({ orders: [pedido(22)] });
    expect([d.indicadores.margem[0], d.indicadores.resultado[0], d.resultado.atual.produtos]).toEqual([null, null, null]);
  });
});

// Loja fictícia de 60 dias; cada número é refeito aqui somando os pedidos um a um, sem usar as funções da tela.
describe("todos os números conferem com a soma direta dos pedidos", () => {
  const products = [{ name: "A", cost: 12.35 }, { name: "B", cost: 4.1 }, { name: "C", cost: 20 }];
  const precos = { A: 29.9, B: 8.75, C: 44.4 };
  const formas = ["Pix", "Crédito", "Débito", "Dinheiro", "Vale", "Convênio", "Fiado", null];
  const orders = Array.from({ length: 900 }, (_, i) => {
    const items = [{ name: "ABC"[i % 3], price: precos["ABC"[i % 3]], quantity: 1 + (i % 2) }, { name: "B", price: 8.75, quantity: i % 4 }];
    const subtotal = soma(items, (x) => x.price * x.quantity), taxa = i % 4 === 0 ? Math.round(subtotal * 10) / 100 : 0;
    const quando = new Date(2026, 11, 23 - (i % 60), 11 + (i % 11), i % 60);
    return {
      id: i, createdAtISO: quando.toISOString(), items, cobrado: { total: Math.round((subtotal + taxa) * 100) / 100, taxa },
      status: i % 37 === 0 ? "cancelled" : "delivered", paymentStatus: i % 41 === 0 ? "pending" : "paid", cancelReason: "Erro no pedido",
      table: ["Mesa 1", "Balcão", "Mesa 2", ""][i % 4], origem: i % 4 === 3 ? "whatsapp" : null, pagamentoForma: formas[i % 8], clienteTelefone: `t${i % 90}`,
    };
  });
  const categorias = ["Pessoal", "Aluguel", "Energia", "Embalagens", "Marketing", "Limpeza", "Internet", "Contador", "Frete", "Impostos", "Insumos"];
  const lancamentos = categorias.flatMap((categoria, i) => [lanc({ categoria, valor: 101.37 + i, data: "2026-12-10" }), lanc({ categoria, valor: 90 + i, data: "2026-11-10" })]);
  const entre = (a, b) => orders.filter((o) => { const t = new Date(o.createdAtISO); return t >= a && t <= b; });
  const pagosDe = (lista) => lista.filter((o) => o.status !== "cancelled" && o.paymentStatus === "paid");
  const total = (lista) => soma(lista, (o) => o.cobrado.total);

  it.each([["7", 7], ["15", 15], ["30", 30]])("%s dias", (periodo, n) => {
    const d = montarDadosDoDashboard({ agora: AGORA, periodo, orders, products, financeiro: { situacao: "ok", lancamentos } });
    const agora = entre(new Date(2026, 11, 24 - n), AGORA), antes = entre(new Date(2026, 11, 24 - 2 * n), new Date(2026, 11, 24 - n, 0, 0, 0, -1));
    const pagos = pagosDe(agora), T = total(pagos);
    const i = d.indicadores;
    expect(i.faturamento[0]).toBeCloseTo(T, 6);
    expect(i.faturamento[1]).toBeCloseTo(total(pagosDe(antes)), 6);
    expect(i.pedidos).toEqual([pagos.length, pagosDe(antes).length]);
    expect(i.ticket[0]).toBeCloseTo(T / pagos.length, 6);
    expect(i.cancelados).toEqual([agora, antes].map((l) => l.filter((o) => o.status === "cancelled").length));
    const custo = soma(pagos, (o) => soma(o.items, (x) => products.find((p) => p.name === x.name).cost * x.quantity));
    const venda = soma(pagos, (o) => soma(o.items, (x) => x.price * x.quantity));
    expect(i.margem[0]).toBeCloseTo(((venda - custo) / venda) * 100, 6); // sem a taxa de serviço

    // Toda tabela fecha com o total mostrado no topo.
    for (const lista of [d.canais, d.pagamentos, d.serie]) expect(soma(lista, (x) => x.valor)).toBeCloseTo(T, 6);
    for (const lista of [d.canais, d.serie]) expect(soma(lista, (x) => x.qtd)).toBe(pagos.length);
    expect(soma(d.canais, (x) => x.anterior)).toBeCloseTo(i.faturamento[1], 6);
    expect(soma(d.horas, (x) => x.valor) * n).toBeCloseTo(T, 6);
    expect(soma(d.fluxo, (x) => x.entradas)).toBeCloseTo(T, 6);
    expect(soma(d.produtos, (x) => x.valor)).toBeCloseTo(soma(pagos, (o) => soma(o.items, (x) => x.price * x.quantity)), 6);
    expect(soma(d.produtos, (x) => x.participacao)).toBeCloseTo(100, 6);
    expect(soma(d.cancelamentos, (x) => x.qtd)).toBe(i.cancelados[0]);
    const r = d.resultado.atual;
    expect(soma(d.despesas || [], (x) => x.valor)).toBeCloseTo(r.despesas, 6);
    expect(r.taxas).toBeCloseTo(T - venda, 6);
    expect(r.vendaComCusto + r.semCusto + r.taxas).toBeCloseTo(T, 6);
    expect(r.resultado).toBeCloseTo(T - custo - r.impostos - r.despesas, 6);
    expect(i.resultado[0]).toBe(r.resultado);
  });

  it("lista longa junta o resto em uma linha, sem perder valor", () => {
    const d = montarDadosDoDashboard({ agora: AGORA, periodo: "30", orders, products, financeiro: { situacao: "ok", lancamentos } });
    expect([d.despesas.length, d.despesas.at(-1).rotulo]).toEqual([8, "Demais categorias"]);
    expect([d.pagamentos.length, d.pagamentos.at(-1).rotulo]).toEqual([6, "Demais formas"]);
  });
});

describe("pontos de atenção", () => {
  const canais = [{ rotulo: "Balcão", variacao: -3.1 }, { rotulo: "WhatsApp", variacao: 4 }];
  it("só fala do que existe e leva para a aba certa", () => {
    const lista = pontosDeAtencao({ contas: [{ rotulo: "Vencidas", pagar: 680 }, { rotulo: "Hoje", pagar: 1890 }], notas: { rejeitadas: 1, contingencia: 2, aguardando: 0 }, canais, produtos: null, cobertura: 100, compararCanais: true });
    expect(lista.map((a) => [a.aba, a.texto])).toEqual([["financeiro", "R$ 680,00 em contas a pagar vencidas"], ["fiscal", "1 nota rejeitada"], ["vendas", "Balcão caiu 3,1%"]]);
  });
  it("em Hoje não acusa queda de canal, porque o dia ainda está em andamento", () => {
    expect(pontosDeAtencao({ canais, compararCanais: false })).toEqual([]);
  });
});

describe("textos dos números", () => {
  it("reais, percentuais e variações", () => {
    expect([reais(1234.5), reais(-0.001), reais(-7), reais(null), pct(12.34), pct(-0.01), media(0.4), media(12.6), media(0)]).toEqual(["R$ 1.234,50", "R$ 0,00", "−R$ 7,00", "—", "12,3%", "0,0%", "0,4", "13", ""]);
    expect([variacao(5), variacao(5, { menorMelhor: true }), variacao(null)]).toEqual([{ texto: "▲ 5,0%", tom: "bom" }, { texto: "▲ 5,0%", tom: "ruim" }, { texto: "—", tom: "neutro" }]);
  });
  it("o eixo cobre o maior valor em passos redondos", () => {
    expect(marcasDoEixo(6100)).toEqual([0, 2000, 4000, 6000, 8000]);
    expect(marcasDoEixo(3, true)).toEqual([0, 1, 2, 3]);
    expect(marcasDoEixo(0)).toEqual([0, 1]);
  });
});

describe("meta do período", () => {
  const agora = new Date(2026, 11, 23, 15, 0, 0);
  const metas = { situacao: "ok", valores: [{ mes: "2026-12", valor: 31000 }] };
  const montar = (extra) => montarDadosDoDashboard({ periodo: "mes", agora, metas, ...extra });

  it("soma a meta só dos dias já decorridos do período", () => {
    expect(montar().meta).toBe(23000);
    expect(montar({ periodo: "hoje" }).meta).toBe(1000);
  });
  it("explica quando não há como comparar", () => {
    expect(montar({ periodo: "tudo" })).toMatchObject({ meta: null, avisos: { meta: "Escolha um período para comparar com a meta." } });
    expect(montar({ periodo: "30" })).toMatchObject({ meta: null, avisos: { meta: "Há mês sem meta neste período." } });
    expect(montar({ metas: { situacao: "erro" } }).avisos.meta).toBe("Não foi possível carregar a meta.");
  });
});

describe("atualização ao vivo", () => {
  const banco = (lista) => ({ rpc: vi.fn(async (_n, p) => ({ data: { documentos: lista.slice(0, p.p_limite) } })) });
  const linha = (id, status) => ({ id, status, modelo: 65, ambiente: "producao", criado_em: new Date(AGORA - id * 1000).toISOString() });

  it("relê só as notas recentes e troca a que mudou de situação", async () => {
    const antigas = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, status: "reservado", criadoEm: new Date(AGORA - (i + 1) * 1000).toISOString() }));
    const supabase = banco([linha(0, "autorizado"), ...antigas.map((n) => linha(n.id, n.id === 1 ? "autorizado" : "reservado"))]);
    const r = await buscarNotas(supabase, 1, null, { situacao: "ok", ambiente: "producao", notas: antigas });
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(r.notas).toHaveLength(81);
    expect(r.notas.slice(0, 2).map((n) => n.status)).toEqual(["autorizado", "autorizado"]);
  });

  it("mostra a hora da última atualização", () => {
    const d = montar({ atualizadoEm: new Date(2026, 11, 23, 19, 5).getTime() });
    expect(d.atualizado).toBe("Atualizado às 19:05");
  });
});

describe("T-023: dia incompleto não vira aviso de queda", () => {
  const venda = (agora, diasAtras, hora) => {
    const d = new Date(agora);
    d.setDate(d.getDate() - diasAtras);
    d.setHours(hora, 0, 0, 0);
    return { id: `${diasAtras}-${hora}`, createdAtISO: d.toISOString(), paymentStatus: "paid", status: "delivered", items: [{ name: "Burger", price: 30, quantity: 1 }] };
  };
  it.each([["7", new Date(2026, 10, 26, 11, 0)], ["30", new Date(2026, 10, 26, 11, 0)], ["mes", new Date(2026, 11, 1, 11, 0)]])("%s às 11h com vendas iguais todo dia", (periodo, agora) => {
    const orders = Array.from({ length: 90 }, (_, i) => [venda(agora, i, 9), venda(agora, i, 20)]).flat().filter((o) => new Date(o.createdAtISO) <= agora);
    const d = montarDadosDoDashboard({ orders, periodo, agora });
    expect(d.alertas.filter((a) => a.texto.includes("caiu"))).toEqual([]);
    expect(d.indicadores.faturamento[1]).toBeCloseTo(d.indicadores.faturamento[0]);
    if (periodo === "mes") {
      // Controle: às 23h59 o mesmo dia anterior tem o que comparar; às 11h, a despesa dele viria inteira.
      const lancamentos = [{ tipo: "despesa", status: "pago", valor: 40, data: "2026-11-30", pagoEm: "2026-11-30", categoria: "Aluguel" }];
      const produtos = [{ name: "Burger", price: 30, cost: 10 }];
      const comDespesa = (quando) => montarDadosDoDashboard({ orders, products: produtos, periodo, agora: quando, financeiro: { situacao: "ok", lancamentos } });
      expect(comDespesa(new Date(2026, 11, 1, 23, 59, 59, 999)).indicadores.resultado[1]).not.toBeNull();
      expect(comDespesa(agora).indicadores.resultado[1]).toBeNull();
    }
  });
});
