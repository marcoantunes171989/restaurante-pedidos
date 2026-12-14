import { describe, expect, it } from "vitest";
import { demonstrativoDaConta, itensDaDivisao, itensDaSelecao, parciaisDaConta, rotuloFracao, valorDaSelecao } from "./contaParcial";

const pedidos = [
  { id: "p1", items: [{ name: "Porção de fritas", price: 30, quantity: 1 }, { name: "Cerveja", price: 10, quantity: 4 }] },
  { id: "p2", items: [{ name: "Cerveja", price: 10, quantity: 2 }] },
];
const base = demonstrativoDaConta(pedidos, []);
const chave = (nome, pedidoId) => base.abertos.find((l) => l.nome === nome && l.pedidoId === pedidoId).key;
// Conta de R$ 90 em produtos + 10% de serviço = R$ 99.
const conta = { subtotal: 90, totalSemEntrega: 99 };

describe("pagamento parcial da conta", () => {
  it("cobra meia porção e 2 cervejas com a taxa de serviço", () => {
    const selecao = { [chave("Porção de fritas", "p1")]: 0.5, [chave("Cerveja", "p1")]: 2 };
    const valor = valorDaSelecao({ abertos: base.abertos, selecao, ...conta, restante: 99 });
    expect(valor).toBe(38.5);
    const itens = itensDaSelecao(base.abertos, selecao, valor);
    expect(itens.map((i) => i.valor)).toEqual([16.5, 22]);

    const d = demonstrativoDaConta(pedidos, [{ valor, itens }]);
    expect(d.totalPago).toBe(38.5);
    expect(d.pagos.map((p) => [p.nome, p.qtd])).toEqual([["Porção de fritas", 0.5], ["Cerveja", 2]]);
    expect(d.abertos.map((l) => [l.nome, l.pedidoId, l.qtdAberta])).toEqual([
      ["Porção de fritas", "p1", 0.5], ["Cerveja", "p1", 2], ["Cerveja", "p2", 2],
    ]);
  });

  it("marcando tudo o que sobrou cobra exatamente o restante", () => {
    const selecao = Object.fromEntries(base.abertos.map((l) => [l.key, l.qtdAberta]));
    expect(valorDaSelecao({ abertos: base.abertos, selecao, ...conta, restante: 60.5 })).toBe(60.5);
  });

  it("três terços fecham o item, sem sobra de arredondamento", () => {
    const terco = { pedidoId: "p1", nome: "Porção de fritas", preco: 30, qtd: 0.3333, valor: 11 };
    const d = demonstrativoDaConta(pedidos, [1, 2, 3].map(() => ({ valor: 11, itens: [terco] })));
    expect(d.abertos.some((l) => l.nome === "Porção de fritas")).toBe(false);
  });

  it("pagamento por valor não baixa produto, só o saldo", () => {
    const d = demonstrativoDaConta(pedidos, [{ valor: 20 }]);
    expect(d.pagoSemItem).toBe(20);
    expect(d.abertos).toHaveLength(3);
  });

  it("acha o parcial pelos pedidos da conta e escreve as frações", () => {
    expect(parciaisDaConta([{ id: 1, pedidoIds: ["p2"] }, { id: 2, pedidoIds: ["x"] }], ["p1", "p2"]).map((p) => p.id)).toEqual([1]);
    expect([0.5, 1.5, 0.3333, 2, 0.45].map(rotuloFracao)).toEqual(["½", "1½", "⅓", "2", "0,45"]);
  });

  it("divisão da conta: item inteiro e fração viram produtos pagos; três terços quitam o item", () => {
    const porcao = { pedidoId: "p1", nome: "Porção de fritas", preco: 30, qtd: 1 / 3 };
    const pagos = [];
    for (let i = 0; i < 3; i++) {
      const itens = itensDaDivisao(demonstrativoDaConta(pedidos, pagos).abertos, [porcao], 11);
      expect(itens.map((x) => [x.nome, rotuloFracao(x.qtd), x.valor])).toEqual([["Porção de fritas", "⅓", 11]]);
      pagos.push({ valor: 11, itens });
    }
    expect(demonstrativoDaConta(pedidos, pagos).abertos.map((l) => l.nome)).toEqual(["Cerveja", "Cerveja"]);
    expect(itensDaDivisao(demonstrativoDaConta(pedidos, pagos).abertos, [porcao], 11)).toEqual([]);
  });
});
