// Duas pesagens de 0,642 kg a R$ 79,90 são 102,60 no caixa; as telas e o fechamento mostram o mesmo.
import { expect, it } from "vitest";
import { agruparPorComanda } from "../app/tabletLogica";
import { subtotalDoPedido } from "./fiscal/vendasSemNota";
import { montarRelatorioFechamento } from "./relatorioFechamentoCaixa";

const items = [{ name: "Prato", price: 79.9, quantity: 0.642 }, { name: "Prato", price: 79.9, quantity: 0.642 }];

it("comanda do tablet e venda sem nota somam como o caixa", () => {
  expect(agruparPorComanda([{ command: "C1", items }]).C1.subtotal).toBe(102.6);
  expect(subtotalDoPedido({ items })).toBe(102.6);
});

it("venda cancelada no relatório de fechamento soma como o caixa", () => {
  const relatorio = montarRelatorioFechamento({
    movimentos: [], valorAbertura: 0, formasPagamento: [], informados: {}, notasFiscais: [],
    auditoriaSessao: [{ acao: "cancelar", entidade: "pedido", dados: { pedido: "P1" } }], orders: [{ id: "P1", items }],
  });
  expect(JSON.stringify(relatorio)).toContain("102.6");
});
