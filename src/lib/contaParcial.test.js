import { describe as grupo, expect as esperar, it as caso } from "vitest";
import { demonstrativoDaConta as demonstrativo, itensDaDivisao as itensDivisao, itensDaSelecao as itensSelecao, parciaisDaConta as parciais, rotuloFracao as fracao, valorDaSelecao as valorSelecao } from "./contaParcial";

const PEDIDOS_DA_MESA = [
  { id: "p1", items: [{ name: "Porção de fritas", price: 30, quantity: 1 }, { name: "Cerveja", price: 10, quantity: 4 }] },
  { id: "p2", items: [{ name: "Cerveja", price: 10, quantity: 2 }] },
];
const SEM_PAGAMENTOS = demonstrativo(PEDIDOS_DA_MESA, []);

/** Chave interna da linha em aberto (produto + pedido). */
const chaveDaLinha = (nome, pedidoId) => SEM_PAGAMENTOS.abertos.find((linha) => linha.nome === nome && linha.pedidoId === pedidoId).key;

// R$ 90 em produtos + 10% de serviço = R$ 99.
const TOTAIS_DA_CONTA = { subtotal: 90, totalSemEntrega: 99 };

grupo("pagamento parcial da conta", () => {
  caso("meia porção mais 2 cervejas saem com a taxa de serviço proporcional", () => {
    const selecionado = { [chaveDaLinha("Porção de fritas", "p1")]: 0.5, [chaveDaLinha("Cerveja", "p1")]: 2 };
    const valorCobrado = valorSelecao({ abertos: SEM_PAGAMENTOS.abertos, selecao: selecionado, ...TOTAIS_DA_CONTA, restante: 99 });
    esperar(valorCobrado).toBe(38.5);
    const itensPagos = itensSelecao(SEM_PAGAMENTOS.abertos, selecionado, valorCobrado);
    esperar(itensPagos.map((item) => item.valor)).toEqual([16.5, 22]);

    const apos = demonstrativo(PEDIDOS_DA_MESA, [{ valor: valorCobrado, itens: itensPagos }]);
    esperar(apos.totalPago).toBe(38.5);
    esperar(apos.pagos.map((p) => [p.nome, p.qtd])).toEqual([["Porção de fritas", 0.5], ["Cerveja", 2]]);
    esperar(apos.abertos.map((l) => [l.nome, l.pedidoId, l.qtdAberta])).toEqual([
      ["Porção de fritas", "p1", 0.5], ["Cerveja", "p1", 2], ["Cerveja", "p2", 2],
    ]);
  });

  caso("selecionar todo o saldo cobra exatamente o que falta", () => {
    const tudo = Object.fromEntries(SEM_PAGAMENTOS.abertos.map((linha) => [linha.key, linha.qtdAberta]));
    esperar(valorSelecao({ abertos: SEM_PAGAMENTOS.abertos, selecao: tudo, ...TOTAIS_DA_CONTA, restante: 60.5 })).toBe(60.5);
  });

  caso("três terços quitam o item sem resíduo de arredondamento", () => {
    const umTerco = { pedidoId: "p1", nome: "Porção de fritas", preco: 30, qtd: 0.3333, valor: 11 };
    const apos = demonstrativo(PEDIDOS_DA_MESA, [1, 2, 3].map(() => ({ valor: 11, itens: [umTerco] })));
    esperar(apos.abertos.some((linha) => linha.nome === "Porção de fritas")).toBe(false);
  });

  caso("pagamento só por valor reduz o saldo e não baixa nenhum produto", () => {
    const apos = demonstrativo(PEDIDOS_DA_MESA, [{ valor: 20 }]);
    esperar(apos.pagoSemItem).toBe(20);
    esperar(apos.abertos).toHaveLength(3);
  });

  caso("localiza os parciais pelos pedidos da conta e escreve as frações", () => {
    esperar(parciais([{ id: 1, pedidoIds: ["p2"] }, { id: 2, pedidoIds: ["x"] }], ["p1", "p2"]).map((p) => p.id)).toEqual([1]);
    esperar([0.5, 1.5, 0.3333, 2, 0.45].map(fracao)).toEqual(["½", "1½", "⅓", "2", "0,45"]);
  });

  caso("na divisão da conta, item inteiro e fração viram produtos pagos; três terços quitam o item", () => {
    const porcaoDividida = { pedidoId: "p1", nome: "Porção de fritas", preco: 30, qtd: 1 / 3 };
    const pagamentos = [];
    for (let rodada = 0; rodada < 3; rodada++) {
      const itens = itensDivisao(demonstrativo(PEDIDOS_DA_MESA, pagamentos).abertos, [porcaoDividida], 11);
      esperar(itens.map((x) => [x.nome, fracao(x.qtd), x.valor])).toEqual([["Porção de fritas", "⅓", 11]]);
      pagamentos.push({ valor: 11, itens });
    }
    esperar(demonstrativo(PEDIDOS_DA_MESA, pagamentos).abertos.map((l) => l.nome)).toEqual(["Cerveja", "Cerveja"]);
    esperar(itensDivisao(demonstrativo(PEDIDOS_DA_MESA, pagamentos).abertos, [porcaoDividida], 11)).toEqual([]);
  });
});
