// Taxa de entrega cobrada no total (migration 291) — as contas do front precisam bater com app_fechar_conta:
// a taxa vem do pedido, entra depois do cupom, não é taxa de serviço, não gera pontos e não vira acréscimo.
import { describe, expect, it } from "vitest";
import { resumoDosPedidos, taxaEntregaDoPedido, taxaEntregaDosPedidos, totalDoPedido } from "./parametrosCaixa";
import { distribuirPagamentos } from "./valoresCobrados";
import { composicaoDaConta, montarVendaFiscal } from "./fiscal/vendaFiscal.js";
import { dadosNotaContaOperacional } from "./fiscal/emissaoPdv.js";
import { configVendaParaSelo } from "./fiscal/fiscalApi.js";
import { normalizarEntregaNfce } from "./fiscal/entregaNfce.js";
import { resumoConta } from "../components/orders/checkout/usePagamentoConta";

const pedido = (id, table, precos, extra = {}) => ({ id, table, lojaId: 7, status: "delivered", paymentStatus: "open",
  items: precos.map((p, i) => ({ productId: 10, name: "X-Burger", price: p, quantity: 1, i })), ...extra });
const TAXA_10 = { enabled: true, percent: 10, chargingRule: "opcional" };

describe("taxa de entrega nas contas do caixa", () => {
  it("lê a taxa do pedido; sem campo, inválida ou negativa = 0", () => {
    expect(taxaEntregaDoPedido({ taxaEntrega: 5.99 })).toBe(5.99);
    expect(taxaEntregaDoPedido({})).toBe(0);
    expect(taxaEntregaDoPedido({ taxaEntrega: "x" })).toBe(0);
    expect(taxaEntregaDoPedido({ taxaEntrega: -3 })).toBe(0);
    expect(taxaEntregaDosPedidos([{ taxaEntrega: 5.99 }, { taxaEntrega: 0.02 }, {}])).toBe(6.01);
  });

  it("pedido de entrega: total = itens + taxa de entrega (sem taxa de serviço)", () => {
    const p = pedido("A", "Externo · Entrega", [30], { taxaEntrega: 5.99 });
    expect(totalDoPedido(p, TAXA_10)).toBe(35.99);
    expect(resumoDosPedidos([p], 10)).toEqual({ subtotal: 30, taxa: 0, total: 35.99, entrega: 5.99 });
  });

  it("mesa continua igual (sem a chave entrega)", () => {
    expect(resumoDosPedidos([pedido("M", "Mesa 1", [30])], 10)).toEqual({ subtotal: 30, taxa: 3, total: 33 });
  });

  it("Central do Caixa: subtotal e taxa de serviço não absorvem a taxa de entrega", () => {
    expect(resumoConta(35.99 - 5.99, { percentual: 0 })).toEqual({ sub: 30, taxa: 0 });
  });
});

describe("taxa de entrega nos relatórios (valores cobrados)", () => {
  it("vai para o pedido de entrega, não vira acréscimo rateado", () => {
    const pedidos = [pedido("A", "Mesa 1", [20]), pedido("B", "Externo · Entrega", [30], { taxaEntrega: 6 })];
    const m = distribuirPagamentos([{ pedidos: ["A", "B"], taxaServico: 2, taxaEntrega: 6, total: 58 }], pedidos);
    expect(m.get("A")).toEqual({ total: 22, taxa: 2 });
    expect(m.get("B")).toEqual({ total: 36, taxa: 0, entrega: 6 });
  });

  it("pagamento antigo, sem taxaEntrega, segue igual", () => {
    const m = distribuirPagamentos([{ pedidos: ["A"], taxaServico: 0, total: 30 }], [pedido("A", "Externo · Retirada", [30])]);
    expect(m.get("A")).toEqual({ total: 30, taxa: 0 });
  });
});

describe("taxa de entrega na composição e na nota fiscal", () => {
  it("composição soma a taxa depois do cupom (como o servidor)", () => {
    const c = composicaoDaConta({ subtotal: 30, descontoCupom: 3, taxaEntrega: 5.99 });
    expect(c).toEqual({ subtotal: 30, taxaServico: 0, acrescimo: 0, descontoManual: 0, descontoCupom: 3, taxaEntrega: 5.99, total: 32.99 });
  });

  it("sem regra fiscal da taxa de entrega: vira pendência (não entra na nota por conta própria)", () => {
    const ajustes = composicaoDaConta({ subtotal: 30, taxaEntrega: 5 });
    const v = montarVendaFiscal({
      pedidos: [pedido("P1", "Externo · Entrega", [30], { taxaEntrega: 5 })],
      produtos: [{ id: 10, name: "X-Burger", lojaId: 7, lojaFiscalRegraId: 50 }],
      ctxFiscal: { lojaFiscalRegras: [{ id: 50, ncmCodigo: "21069090", cfopCodigo: "5102", csosn: "102" }] },
      formas: [{ id: 2, nome: "PIX", tipo: "pix" }], mapaMeios: { pix: "COD_PIX" },
      ajustes, pagamento: { total: 35, troco: 0, detalhes: [{ forma: "PIX", valor: 35 }] },
    });
    expect(v.apto).toBe(false);
    expect(v.pendencias).toEqual(["Taxa de entrega sem regra fiscal definida (entra na nota como outras despesas ou fica fora da nota? Defina em Parâmetros › Emissão › Pagamentos e nota, no campo \"Taxa de entrega na nota\")."]);
    expect(v.totais.vNF).toBe(30);
  });

  const vendaCom = (regras) => montarVendaFiscal({
    pedidos: [pedido("P1", "Externo · Entrega", [30], { taxaEntrega: 5 })],
    produtos: [{ id: 10, name: "X-Burger", lojaId: 7, lojaFiscalRegraId: 50 }],
    ctxFiscal: { lojaFiscalRegras: [{ id: 50, ncmCodigo: "21069090", cfopCodigo: "5102", csosn: "102" }] },
    formas: [{ id: 2, nome: "PIX", tipo: "pix" }], mapaMeios: { pix: "COD_PIX" }, regras,
    ajustes: composicaoDaConta({ subtotal: 30, taxaEntrega: 5 }), pagamento: { total: 35, troco: 0, detalhes: [{ forma: "PIX", valor: 35 }] },
  });

  it("regra 'outras despesas': a taxa entra na nota como vOutro e a venda fica apta", () => {
    const v = vendaCom({ taxaEntrega: "outras_despesas" });
    expect(v.pendencias).toEqual([]);
    expect(v.apto).toBe(true);
    expect(v.totais).toMatchObject({ vProd: 30, vOutro: 5, vNF: 35, vPag: 35 });
  });

  it("regra 'fora da nota': a nota fica só com os itens e o pagamento fiscal desconta a taxa", () => {
    const v = vendaCom({ taxaEntrega: "fora_da_nota" });
    expect(v.apto).toBe(true);
    expect(v.totais).toMatchObject({ vProd: 30, vOutro: 0, vNF: 30, vPag: 30, taxaEntregaForaDaNota: 5 });
  });

  it("a regra vem da configuração de entrega da loja; valor desconhecido é ignorado", () => {
    expect(normalizarEntregaNfce({ taxaTratamento: "outras_despesas" }).taxaTratamento).toBe("outras_despesas");
    expect(normalizarEntregaNfce({ taxaTratamento: "frete" }).taxaTratamento).toBe("");
    expect(configVendaParaSelo({ taxaServicoTratamento: "fora_da_nota", entregaNfce: { taxaTratamento: "outras_despesas" } }).regras)
      .toEqual({ taxaServico: "fora_da_nota", taxaEntrega: "outras_despesas" });
    expect(configVendaParaSelo({}).regras).toEqual({});
  });

  it("Central do Caixa: dados da nota separam taxa de entrega da taxa de serviço", () => {
    const d = dadosNotaContaOperacional({ pedido: { id: "A", taxaEntrega: 5.99 }, subtotal: 30, total: 35.99, detalhes: [{ forma: "PIX", valor: 35.99 }] });
    expect(d.composicao).toMatchObject({ subtotal: 30, taxaServico: 0, taxaEntrega: 5.99, total: 35.99 });
  });
});
