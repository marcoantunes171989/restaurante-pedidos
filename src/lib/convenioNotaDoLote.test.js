import { describe, expect, it } from "vitest";
import { composicaoDasVendas } from "./convenioControle";
import { montarVendaFiscal } from "./fiscal/vendaFiscal";

// Mesma conferência da emissão: a NF-e do lote junta várias vendas, e o total tem de fechar com o que foi cobrado.
const produtos = [{ id: 10, name: "X-Burger", lojaId: 7, lojaFiscalRegraId: 50 }];
const ctxFiscal = { lojaFiscalRegras: [{ id: 50, ncmCodigo: "21069090", cfopCodigo: "5102", csosn: "102" }] };
const pedido = (id, preco, quantity) => ({ id, lojaId: 7, status: "delivered", items: [{ productId: 10, name: "X-Burger", price: preco, quantity }] });
const pedidos = [pedido("A", 30, 2), pedido("B", 19.9, 1)];
const pagamentos = [
  { id: 1, total: 62, composicao: { subtotal: 60, taxaServico: 6, descontoManual: 4 } },
  { id: 2, total: 22.9, composicao: { subtotal: 19.9, descontoCupom: 2, taxaEntrega: 5 } },
];
const titulos = [{ pagamentoId: 1, valor: 62 }, { pagamentoId: 2, valor: 22.9 }];

const nota = (regras) => montarVendaFiscal({
  pedidos, produtos, ctxFiscal, regras,
  ajustes: composicaoDasVendas(titulos, pagamentos),
  formas: [{ id: 1, nome: "Convênio", tipo: "convenio", lojaId: 7 }], mapaMeios: { convenio: "COD_CONV" },
  pagamento: { total: 84.9, troco: 0, detalhes: [{ forma: "Convênio", valor: 84.9 }] },
});

describe("NF-e consolidada do convênio com desconto, cupom e taxas", () => {
  it("fecha com o cobrado quando as taxas entram na nota", () => {
    const v = nota({ taxaServico: "outras_despesas" });
    expect(v.pendencias).toEqual([]);
    expect(v.totais).toMatchObject({ vProd: 79.9, vDesc: 6, vOutro: 11, vNF: 84.9 });
  });

  it("acréscimo com o motivo Taxa de entrega vai em frete; com outro motivo, em outras despesas", () => {
    const comMotivo = (motivoAjuste) => composicaoDasVendas([{ pagamentoId: 1 }, { pagamentoId: 2 }], [
      { id: 1, composicao: { subtotal: 60, acrescimo: 7, motivoAjuste } },
      { id: 2, composicao: { subtotal: 20, acrescimo: 1, taxaEntrega: 5, motivoAjuste: "Embalagem" } },
    ]);
    expect(comMotivo("Taxa de entrega")).toMatchObject({ acrescimo: 1, taxaEntrega: 12 });
    expect(comMotivo("Couvert artístico")).toMatchObject({ acrescimo: 8, taxaEntrega: 5 });
    expect(comMotivo(null)).toMatchObject({ acrescimo: 8, taxaEntrega: 5 });
  });

  it("fecha com o cobrado quando a loja deixa as taxas fora da nota", () => {
    const v = nota({ taxaServico: "fora_da_nota", taxaEntrega: "fora_da_nota" });
    expect(v.pendencias).toEqual([]);
    expect(v.totais).toMatchObject({ vDesc: 6, vNF: 73.9 });
  });
});
