import { describe, expect, it } from "vitest";
import { auditoriaDaVenda, dadosDaVendaConcluida, impedimentoDoFechamento, montarBaixa } from "./pdvFechamento";

const ok = { recebido: 72.38, totalCobrar: 72.38, desconto: 0, limiteDesconto: 10, acrescimo: 0, limiteAcrescimo: 10, motivo: "" };
const conta = { mesa: "Mesa 01", comandas: ["HAM-2"], cliente: "Ana", telefone: "189", aberturaISO: "2026-12-16T10:00:00Z" };
const pedidos = [{ id: "P1", items: [{ name: "Smash" }] }];
const valores = {
  subtotal: 65.8, taxaValor: 6.58, taxaRemovida: false, acrescimo: 0, descontoManual: 0,
  total: 72.38, descontoCupom: 0, taxaEntrega: 0, totalCobrar: 72.38,
};
const baixa = (extra = {}) => montarBaixa({
  conta, pedidos, pagamentos: [{ forma: "PIX", valor: 72.38 }], parciais: [], parcelasLocais: [{ forma: "PIX", valor: 72.38 }],
  valores, troco: 0, motivo: "", cupom: null, ...extra,
});

describe("antes de fechar", () => {
  it("deixa passar a conta coberta", () => {
    expect(impedimentoDoFechamento(ok)).toBeNull();
  });

  it.each([
    [{ recebido: 72 }, "cubram o total"],
    [{ desconto: 11, motivo: "cortesia" }, "Desconto acima do limite"],
    [{ acrescimo: 11, motivo: "cortesia" }, "Acréscimo acima do limite"],
    [{ totalCobrar: 0, recebido: 1 }, "não pode ficar zerada"],
  ])("recusa %o", (troca, mensagem) => {
    expect(impedimentoDoFechamento({ ...ok, ...troca }).erro).toContain(mensagem);
  });

  it("desconto sem motivo abre a janela para escrever", () => {
    expect(impedimentoDoFechamento({ ...ok, desconto: 5, motivo: "ab" })).toMatchObject({ abrirAjuste: "desconto" });
  });
});

describe("o que vai para o banco", () => {
  it("manda uma linha por pagamento e a conta para o servidor refazer", () => {
    const info = baixa();
    expect(info.detalhes).toEqual([{ forma: "PIX", valor: 72.38 }]);
    expect(info.fechamento).toEqual({ pedidoIds: ["P1"], desconto: 0, acrescimo: 0, taxaRemovida: false, motivo: null, cupomCodigo: null, canal: "interno" });
    expect(info).not.toHaveProperty("cupom");
    expect(info).not.toHaveProperty("taxaEntrega");
  });

  it("leva parciais gravados, parcelas novas e o cupom", () => {
    const info = baixa({ parciais: [{ id: 9 }], cupom: { id: 4, codigo: "X10" }, valores: { ...valores, descontoCupom: 5 } });
    expect(info.fechamento).toMatchObject({ parciais: [9], parcelasNovas: [{ forma: "PIX", valor: 72.38 }], cupomCodigo: "X10" });
    expect(info.cupomPendente).toMatchObject({ cupomId: 4, valorDesconto: 5, mesa: "Mesa 01" });
    expect(info).toMatchObject({ desconto: 5, cupom: "X10" });
  });

  it("registra na auditoria e monta a venda concluída", () => {
    const info = baixa();
    expect(auditoriaDaVenda({ conta, info, valores, motivo: "", cupom: null })).toMatchObject({ formas: ["PIX"], tipoVenda: "mesa", taxaValor: 6.58 });
    const venda = dadosDaVendaConcluida({ conta, pedidos, info, valores, pontosGanhos: 20, codigo: "PAG-1", baixa: undefined, notaFiscal: null, endereco: "" });
    expect(venda).toMatchObject({ codigo: "PAG-1", taxa: 6.58, cliente: "Ana", tipoEntrega: "retirada", alertasEstoque: [], itens: [{ name: "Smash" }] });
  });
});
