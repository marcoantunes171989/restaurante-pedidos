import { describe, expect, it } from "vitest";
import {
  escolherConta, SEM_CONTA_EM_FOCO, filtrarMesas, formaEmUso, formaPadraoDe, mesasQuePodemJuntar, montarContaDeVarios, montarContasAbertas,
  montarMesas, pedidosDaContaEscolhida, pedidosPagosNoDia, pendenciasDoFechamento, somaDosPagamentos, valoresDaConta,
} from "./pdvContas";

const pedido = (id, extra = {}) => ({
  id, table: "Mesa 01", command: "HAM-000002", status: "ready", paymentStatus: "open",
  createdAtISO: "2026-12-16T12:00:00Z", items: [{ name: "Smash", price: 30, quantity: 1 }], ...extra,
});
const contasDe = (orders, extra = {}) => montarContasAbertas({ orders, taxaPct: 10, clientes: [], mesas: [], ...extra });

describe("contas abertas", () => {
  it("junta os pedidos da mesma conta e deixa de fora pago e cancelado", () => {
    const [conta, ...resto] = contasDe([
      pedido("1", { createdAtISO: "2026-12-16T13:00:00Z" }),
      pedido("2", { status: "preparing", paymentStatus: "requested", garcom: "Zeca" }),
      pedido("3", { paymentStatus: "paid" }),
      pedido("4", { status: "cancelled" }),
    ], { mesas: [{ numero: 1, capacidade: 4 }] });
    expect(resto).toEqual([]);
    expect(conta).toMatchObject({
      pedidosIds: ["1", "2"], subtotal: 60, total: 66, aberturaISO: "2026-12-16T12:00:00Z",
      pendentePreparo: true, solicitada: true, situacao: "solicitado", garcom: "Zeca", pessoas: 4,
    });
  });

  it("vem da mais antiga para a mais nova, e a sem valor não aparece", () => {
    const contas = contasDe([
      pedido("1", { table: "Mesa 02", command: "B", createdAtISO: "2026-12-16T14:00:00Z" }),
      pedido("2", { table: "Mesa 03", command: "C", items: [] }),
      pedido("3"),
    ]);
    expect(contas.map((c) => c.mesa)).toEqual(["Mesa 01", "Mesa 02"]);
  });

  it("escolhe sozinha quem pediu a conta, mas respeita a escolha, a mesa livre e o Pagar vários", () => {
    const contas = [{ key: "a" }, { key: "b", solicitada: true }];
    expect(escolherConta({ contas })).toBe("b");
    expect(escolherConta({ contas, escolhida: "a" })).toBe("a");
    expect(escolherConta({ contas, escolhida: "sumiu" })).toBe("b");
    expect(escolherConta({ contas, mesaLivreEmFoco: true })).toBeNull();
    expect(escolherConta({ contas, pagandoVarios: true })).toBeNull();
    expect(escolherConta({ contas: [] })).toBeNull();
    // "Sair": volta ao mapa de mesas sem reabrir a conta mais antiga; escolher outra conta substitui o marcador.
    expect(escolherConta({ contas, escolhida: SEM_CONTA_EM_FOCO })).toBeNull();
  });

  it("Pagar vários junta só entregas em aberto", () => {
    const orders = [
      pedido("1", { table: "Externo · Entrega", command: "EXT-2" }),
      pedido("2", { table: "Externo · Entrega", command: "EXT-1" }),
      pedido("3"),
    ];
    const conta = montarContaDeVarios({ ids: ["1", "2", "3"], orders, taxaPct: 10, clientes: [] });
    expect(conta).toMatchObject({ key: "multi:EXT-1+EXT-2", mesa: "Delivery · 2 pedidos", total: 60, multiPagamento: true });
    expect(pedidosDaContaEscolhida(conta, orders).map((o) => o.id)).toEqual(["1", "2"]);
    expect(montarContaDeVarios({ ids: [], orders, taxaPct: 10, clientes: [] })).toBeNull();
  });
});

describe("mesma comanda em dois lugares", () => {
  it("fechar o Balcão não leva o pedido da mesa junto", () => {
    const orders = [
      pedido("A", { items: [{ name: "Pizza", price: 50, quantity: 1 }] }),
      pedido("B", { table: "Balcão", items: [{ name: "Suco", price: 20, quantity: 1 }] }),
    ];
    const contas = contasDe(orders);
    expect(contas).toHaveLength(2);
    for (const conta of contas) {
      expect(pedidosDaContaEscolhida(conta, orders).map((o) => o.id)).toEqual(conta.pedidosIds);
      expect(conta.pedidosIds).toHaveLength(1);
    }
  });
});

describe("valores e pagamentos", () => {
  const conta = { mesa: "Mesa 01", subtotal: 65.8 };

  it("soma taxa e acréscimo, tira desconto e cupom, e a entrega entra por último", () => {
    const v = valoresDaConta({
      conta, ajuste: { acrescimo: 2, desconto: 4 }, cupom: { desconto: 5 }, pedidos: [{ taxaEntrega: 7 }], taxaPct: 10,
    });
    expect(v).toMatchObject({ taxaValor: 6.58, total: 70.38, descontoCupom: 5, taxaEntrega: 7, totalCobrar: 72.38 });
  });

  it("cupom não passa do total, e entrega externa não tem taxa de serviço", () => {
    const v = valoresDaConta({ conta: { mesa: "Externo · Entrega", subtotal: 20 }, ajuste: {}, cupom: { desconto: 99 }, pedidos: [], taxaPct: 10 });
    expect(v).toMatchObject({ taxaRemovida: true, total: 20, descontoCupom: 20, totalCobrar: 0 });
  });

  it("mostra o que falta ou o troco, separando os pontos", () => {
    expect(somaDosPagamentos([{ valor: 10, pontos: true }, { valor: "20" }], 50)).toEqual({ recebido: 30, pontosUsados: 10, restante: 20, troco: 0 });
    expect(somaDosPagamentos([{ valor: 60 }], 50)).toEqual({ recebido: 60, pontosUsados: 0, restante: 0, troco: 10 });
  });

  it("três parcelas de 10,05 quitam 30,15 sem troco nem falta residual", () => {
    const parcelas = [{ valor: 10.05 }, { valor: 10.05 }, { valor: 10.05 }];
    expect(somaDosPagamentos(parcelas, 30.15)).toEqual({ recebido: 30.15, pontosUsados: 0, restante: 0, troco: 0 });
  });

  it("usa Dinheiro como padrão e volta a ele se a forma escolhida sumir", () => {
    const formas = [{ id: 1, nome: "PIX" }, { id: 2, nome: "Dinheiro" }];
    const padrao = formaPadraoDe(formas);
    expect(padrao.id).toBe(2);
    expect(formaEmUso({ id: 1 }, formas, padrao)).toEqual({ id: 1 });
    expect(formaEmUso({ id: 9, nome: "Cheque" }, formas, padrao)).toBe(padrao);
    expect(formaEmUso({ pontos: true }, formas, padrao)).toEqual({ pontos: true });
  });
});

describe("mesas e movimento do dia", () => {
  const orders = [pedido("1")];
  const contas = contasDe(orders);

  it("monta o mapa pelo cadastro e acha a mesa pelo número", () => {
    const painel = montarMesas({ mesas: [{ numero: 2, nome: "Varanda" }, { numero: 1 }], orders, contas, chamados: [], pagamentosPorConta: {} });
    expect(painel.map((m) => [m.label, !!m.conta])).toEqual([["Mesa 01", true], ["Mesa 02", false]]);
    expect(painel[1].status).toBe("livre");
    expect(filtrarMesas(painel, "mesa 2").map((m) => m.numero)).toEqual([2]);
    expect(filtrarMesas(painel, "varanda").map((m) => m.numero)).toEqual([2]);
    expect(filtrarMesas(painel, "  ")).toBe(painel);
  });

  it("sem mesas cadastradas, usa as dos pedidos", () => {
    const painel = montarMesas({ mesas: [], orders, contas, chamados: [], pagamentosPorConta: {} });
    expect(painel.map((m) => m.numero)).toEqual([1]);
  });

  it("separa o que pode ser juntado e o que fica pendente no fechamento", () => {
    const duas = contasDe([pedido("1"), pedido("2", { table: "Mesa 02", command: "B" })]);
    const [outra] = mesasQuePodemJuntar(duas, duas[0].key, { [duas[1].key]: [{ valor: 5 }] });
    expect(outra).toMatchObject({ mesa: "Mesa 02", bloqueio: expect.stringContaining("já tem pagamento") });
    expect(pendenciasDoFechamento(duas)).toEqual({ mesasAbertas: 2, comandasAbertas: 0, balcaoAberto: 0, externoAberto: 0 });
  });

  it("conta os pagos de hoje", () => {
    const hoje = new Date("2026-12-16T15:00:00Z");
    const pagos = pedidosPagosNoDia([
      pedido("1", { paymentStatus: "paid", updatedAtISO: "2026-12-16T14:00:00Z" }),
      pedido("2", { paymentStatus: "paid", updatedAtISO: "2026-12-10T14:00:00Z" }),
      pedido("3"),
    ], hoje);
    expect(pagos.map((o) => o.id)).toEqual(["1"]);
  });
});
