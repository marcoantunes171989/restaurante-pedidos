import { describe as grupo, expect as esperar, it as caso } from "vitest";
import { clientesNoPeriodo as clientesDistintos, mesasAbertasAgora as mesasAbertas, prioridades as prioridadesDoDia } from "./analiseDashboard.js";
import { resumoVendas as resumir } from "../relatorios/analiseVendas.js";

/** Pedido entregue e pago de uma mesa; `alteracoes` sobrescreve os campos desejados. */
const montarPedido = (alteracoes) => ({
  status: "delivered", paymentStatus: "paid",
  table: "Mesa 01",
  command: "C1", items: [{ name: "Burger", price: 30, quantity: 1 }],
  ...alteracoes,
});

grupo("análises do dashboard", () => {
  caso("só as mesas de salão com conta aberta entram na contagem", () => {
    esperar(mesasAbertas([
      montarPedido({ paymentStatus: "open" }),
      montarPedido({ paymentStatus: "requested" }),
      montarPedido({ table: "Mesa 02" }),
      montarPedido({ table: "Externo · Entrega", command: "EXT-1", paymentStatus: "open" }),
      montarPedido({ table: "Balcão", command: "", paymentStatus: "open" }),
      montarPedido({ table: "Mesa 03", paymentStatus: "open", status: "cancelled" }),
    ])).toBe(1);
  });

  caso("clientes distintos por telefone ou nome, ignorando cancelados", () => {
    esperar(clientesDistintos([
      montarPedido({ clienteTelefone: "11900000001" }),
      montarPedido({ clienteTelefone: "11900000001" }),
      montarPedido({ customer: "Ana" }),
      montarPedido({ customer: "Bia", status: "cancelled" }),
      montarPedido({}),
    ])).toBe(2);
  });

  caso("sem pendências nenhuma ação é sugerida", () => {
    esperar(prioridadesDoDia({ atual: resumir([montarPedido({})]) })).toEqual([]);
  });

  caso("as ações saem ordenadas por urgência conforme os dados", () => {
    const periodoAtual = resumir([
      montarPedido({ paymentStatus: "open" }),
      montarPedido({ paymentStatus: "requested" }),
      montarPedido({ status: "cancelled" }),
      montarPedido({}),
    ]);
    const periodoAnterior = resumir([montarPedido({}), montarPedido({ items: [{ name: "Burger", price: 90, quantity: 1 }] })]);
    const acoes = prioridadesDoDia({ atual: periodoAtual, anterior: periodoAnterior, semEstoque: 2 });
    esperar(acoes.map((acao) => acao.id)).toEqual(["conta", "estoque", "abertos", "cancelados", "faturamento", "ticket"]);
  });
});
