// Canais de venda: quanto cada um vende e cresce.
import { controlePorCanal } from "../../../../lib/relatorios/analiseCanais.js";
import { variacaoPct } from "../../../../lib/relatorios/analiseVendas.js";
import { inteiro, reais } from "../../../../components/painel/valores.js";
import { noPeriodo, parDe, pontosDosPedidos } from "../base.js";
import { plural } from "../../../../components/painel/formatos.js";

function avisos(b, linhas) {
  const lista = [];
  const comparados = b.resumoAntes ? linhas.filter((l) => l.pedidos || l.anteriorPedidos).map((l) => ({ ...l, diferenca: l.valor - (l.anteriorValor || 0) })).sort((x, y) => y.diferenca - x.diferenca) : [];
  const [melhor, pior] = [comparados[0], comparados.at(-1)];
  if (melhor?.diferenca >= 0.01) lista.push({ bom: true, texto: `${melhor.rotulo} foi o que mais cresceu`, detalhe: `${reais(melhor.diferenca)} a mais` });
  const porTicket = linhas.filter((l) => l.ticket != null).sort((x, y) => y.ticket - x.ticket);
  if (porTicket.length > 1) lista.push({ bom: true, texto: `${porTicket[0].rotulo} tem o maior valor por pedido`, detalhe: `${reais(porTicket[0].ticket)}, a média é ${reais(b.resumo.ticket)}` });
  if (pior?.diferenca <= -0.01) lista.push({ texto: `${pior.rotulo} vendeu menos`, detalhe: `${reais(-pior.diferenca)} a menos que antes` });
  if (porTicket.length > 1) lista.push({ texto: `${porTicket.at(-1).rotulo} tem o menor valor por pedido`, detalhe: `${reais(porTicket.at(-1).ticket)}. Ofereça bebida ou combo` });
  return lista;
}

export function montarCanais(b) {
  const { linhas } = controlePorCanal(b.pedidos, b.resumoAntes ? b.pedidosAntes : null);
  const maiores = linhas.filter((l) => l.valor > 0).sort((x, y) => y.valor - x.valor);
  const par = (l) => [l.valor, l.anteriorValor];
  const [lider, ...outros] = maiores;
  const cresceram = maiores.map((l) => ({ nome: l.rotulo, valor: l.valor - (l.anteriorValor || 0) })).filter((l) => l.valor > 0).sort((x, y) => y.valor - x.valor);
  return {
    titulo: "Canais de venda",
    topo: { rotulo: lider ? `Canal que mais vende: ${lider.rotulo}` : "Vendas", par: lider ? par(lider) : [0, null] },
    numeros: [...outros.slice(0, 3).map((l) => ({ rotulo: l.rotulo, par: par(l) })), { rotulo: "Todos os canais", par: parDe(b, (r) => r.faturamento) }],
    grafico: { titulo: "Vendas de todos os canais", ...noPeriodo(b, pontosDosPedidos(b.pagos)) },
    avisos: avisos(b, linhas),
    quadros: [
      b.resumoAntes ? { titulo: "Quanto cada um cresceu", itens: cresceram.slice(0, 5), vazio: "Nenhum canal vendeu mais que antes." } : { titulo: "Quanto cada um vendeu", itens: maiores.slice(0, 5).map((l) => ({ nome: l.rotulo, valor: l.valor })) },
      { titulo: "Valor por pedido", itens: maiores.map((l) => ({ nome: l.rotulo, valor: l.ticket })).sort((x, y) => y.valor - x.valor).slice(0, 5) },
    ],
    tabela: {
      titulo: "Comparação dos canais", unidade: ["canal", "canais"], busca: "Buscar canal", linhas: [...linhas].sort((x, y) => y.valor - x.valor),
      colunas: [
        { id: "rotulo", titulo: "Canal" }, { id: "pedidos", titulo: "Pedidos", tipo: "inteiro" }, { id: "valor", titulo: "Vendas", tipo: "reais", forte: true }, { id: "pctValor", titulo: "Parte do total", tipo: "pct" },
        { id: "ticket", titulo: "Valor por pedido", tipo: "reais" }, { id: "anteriorValor", titulo: "Período anterior", tipo: "reais" }, { id: "varValor", titulo: "Mudança", tipo: "mudanca" }, { id: "cancelados", titulo: "Cancelados", tipo: "inteiro" },
        { id: "abertos", titulo: "Em aberto", tipo: "inteiro", soExcel: true },
      ],
      total: {
        pedidos: b.resumo.qtdPagos, valor: b.resumo.faturamento, pctValor: b.resumo.qtdPagos ? 100 : null, ticket: b.resumo.ticket, anteriorValor: b.resumoAntes?.faturamento ?? null,
        varValor: b.resumoAntes ? variacaoPct(b.resumo.faturamento, b.resumoAntes.faturamento) : null, cancelados: b.cancelados.length, abertos: b.resumo.totalPedidos - b.resumo.qtdPagos,
      },
      noCelular: (l) => ({ detalhe: `${plural(l.pedidos, ["pedido", "pedidos"])}${l.cancelados ? `, ${inteiro(l.cancelados)} cancelados` : ""}` }),
    },
  };
}
