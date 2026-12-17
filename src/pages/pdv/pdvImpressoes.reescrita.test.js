import { it, expect } from "vitest";
import * as N from "./pdvImpressoes.js";
const agora = new Date("2026-12-16T15:00:00Z");
const loja = { nome: "Loja", cnpj: "1" };
const variantes = ["completo", "simplificado", "entrega", undefined];
const dadosL = [
  { codigo: "PAG-12345678", mesa: "Mesa 01", comandas: ["HAM-1", "HAM-2"], itens: [{ name: "X", quantity: 2, price: 10, total: 20 }], detalhes: [{ forma: "Pix", valor: 20 }, { forma: "Dinheiro", valor: 5 }], subtotal: 20, desconto: 2, descontoManual: "1", cupom: "C1", acrescimo: "3", taxa: 2, taxaEntrega: 4, total: 25, troco: 1, cliente: "Ana", telefone: "119" },
  { codigo: "abc", externo: true, tipoEntrega: "entrega", endereco: "Rua", itens: [], detalhes: [], total: 0 },
  { codigo: null, mesa: "Balcão", externo: false, pagamentosCupom: [{ forma: "Pix" }] },
  {}, { codigo: "x", externo: true, tipoEntrega: "retirada", itens: null, detalhes: null },
];
it("comprovante", () => {
  for (const d of dadosL) for (const v of variantes) for (const cx of [undefined, 987654321]) {
    expect(N.comprovanteDaVenda({ dados: d, variante: v, lojaInfo: loja, operador: "Op", caixaId: cx, agora })).toMatchSnapshot();
  }
  const args = { lojaInfo: loja, conta: { mesa: "Mesa 2", key: "k" }, pedidos: [{ garcom: "G" }], products: [], categories: [], setores: [], currentUser: { name: "U" }, caixaAberto: { id: 3 }, mesas: [{ numero: 2, capacidade: 4 }], formasAtivas: [{ nome: "Pix" }, { nome: "" }], demonstrativo: { pagos: [] }, pagamentos: [], observacao: "o", documentoNaNota: "123", valores: { subtotal: 10, taxaValor: 1, taxaRemovida: false, acrescimo: 0, descontoManual: 1, descontoCupom: 2, taxaEntrega: 0, total: 9, totalCobrar: 0 }, cupom: { codigo: "C" }, taxaPct: 10 };
  expect(N.contextoDoCupom(args)).toMatchSnapshot();
  expect(N.contextoDoCupom({ ...args, extras: { financeiros: { total: 1 }, pessoas: 3 } })).toMatchSnapshot();
});
