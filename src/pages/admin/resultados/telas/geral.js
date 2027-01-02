// Visão geral: o fechamento do período, do que vendeu ao que sobrou.
import { abaixoDoMinimo, composicaoDoFaturamento, margemDosPedidos, mapaDeProdutos, pedidosNoIntervalo, porCanal, resumoVendas } from "../../../../lib/relatorios/analiseVendas.js";
import { compararGrupos } from "../../../../lib/relatorios/comparativoVendas.js";
import { porTurno } from "../../../../lib/turnosDoDia.js";
import { inteiro, reais } from "../../../../components/painel/valores.js";
import { blocosDoFechamento, dozeMeses, noPeriodo, pagosDoHistorico, parDe, pontosDosPedidos } from "../base.js";
import { plural } from "../../../../components/painel/formatos.js";
import { clientesSumidos } from "./clientes.js";

/** O que tem custo cadastrado separado do que não tem: assim produtos − custo = lucro. */
function doQueVendeuAoQueSobrou(r) {
  const comCusto = r.margem == null ? 0 : r.margem + r.custo;
  const semCusto = r.subtotal - comCusto;
  const taxas = composicaoDoFaturamento(r).filter((l) => l.rotulo.startsWith("Taxa"));
  return [
    { nome: "Produtos vendidos", valor: r.subtotal },
    ...(r.margem == null ? [] : [{ nome: "Custo dos produtos", valor: r.custo }, { nome: "Lucro dos produtos", valor: r.margem }]),
    ...(semCusto > 0.005 ? [{ nome: "Vendido sem custo cadastrado", valor: semCusto }] : []),
    ...taxas.filter((l) => l.valor > 0).map((l) => ({ nome: l.rotulo, valor: l.valor })),
    ...(r.ajustes ? [{ nome: r.ajustes < 0 ? "Descontos, já tirados" : "Acréscimos", valor: Math.abs(r.ajustes) }] : []),
  ];
}

function avisos(b) {
  const lista = [];
  const [agora, antes] = parDe(b, (r) => r.faturamento);
  if (antes > 0 && Math.abs(agora - antes) >= 0.01) lista.push({ bom: agora > antes, texto: agora > antes ? "Você vendeu mais que antes" : "Você vendeu menos que antes", detalhe: `${reais(Math.abs(agora - antes))} de diferença`, abrir: { aba: "vendas" } });
  if (b.resumoAntes) {
    const canais = compararGrupos(porCanal(b.pagos), porCanal(b.pagosAntes));
    const [melhor, pior] = [canais[0], canais.at(-1)];
    if (melhor?.diferenca >= 0.01) lista.push({ bom: true, texto: `${melhor.rotulo} foi quem mais cresceu`, detalhe: `${reais(melhor.diferenca)} a mais`, abrir: { aba: "canais" } });
    else if (pior?.diferenca <= -0.01) lista.push({ texto: `${pior.rotulo} foi quem mais caiu`, detalhe: `${reais(-pior.diferenca)} a menos`, abrir: { aba: "canais" } });
  }
  const repor = b.products.filter(abaixoDoMinimo);
  if (repor.length) lista.push({ texto: `${plural(repor.length, ["produto", "produtos"])} para repor`, detalhe: repor.slice(0, 2).map((p) => p.name).join(" e "), abrir: { aba: "estoque", filtro: { situacao: "Repor" } } });
  const sumidos = clientesSumidos(b).length;
  if (sumidos) lista.push({ texto: `${plural(sumidos, ["cliente parou", "clientes pararam"])} de comprar`, detalhe: "Não voltam há mais de 30 dias", abrir: { aba: "clientes", filtro: { situacao: "Sumiu" } } });
  return lista;
}

function fechamento(b) {
  const { nome, unidade, blocos } = blocosDoFechamento(b);
  const mapa = mapaDeProdutos(b.products);
  const linhas = blocos.map(({ rotulo, janela }) => {
    const r = resumoVendas(pedidosNoIntervalo(b.pedidos, janela), b.products);
    const m = margemDosPedidos(r.pagos, mapa);
    return { id: rotulo, rotulo, pedidos: r.qtdPagos, vendas: r.faturamento, ajustes: r.ajustes, custo: m.margem == null ? null : m.custo, lucro: m.margem, margem: m.margemPct };
  });
  const r = b.resumo;
  return {
    titulo: `Fechamento por ${nome}`, unidade, busca: `Buscar ${nome}`, linhas,
    colunas: [
      { id: "rotulo", titulo: nome[0].toUpperCase() + nome.slice(1), ordem: (l) => linhas.indexOf(l) }, { id: "pedidos", titulo: "Pedidos", tipo: "inteiro" }, { id: "vendas", titulo: "Vendas", tipo: "reais", forte: true },
      { id: "ajustes", titulo: "Descontos e acréscimos", tipo: "reais" }, { id: "custo", titulo: "Custo", tipo: "reais" }, { id: "lucro", titulo: "Lucro", tipo: "reais" }, { id: "margem", titulo: "Margem", tipo: "pct" },
    ],
    total: { pedidos: r.qtdPagos, vendas: r.faturamento, ajustes: r.ajustes, custo: r.margem == null ? null : r.custo, lucro: r.margem, margem: r.margemPct },
    noCelular: (l) => ({ detalhe: plural(l.pedidos, ["pedido", "pedidos"]) }),
  };
}

export function montarGeral(b) {
  const r = b.resumo;
  const { qtd, valor } = r.cancelados;
  return {
    titulo: "Resultados",
    topo: { rotulo: "Vendas", par: parDe(b, (x) => x.faturamento) },
    numeros: [
      { rotulo: "Lucro dos produtos", par: parDe(b, (x) => x.margem), vazio: "Cadastre o custo" },
      { rotulo: "Pedidos pagos", par: parDe(b, (x) => x.qtdPagos), texto: inteiro },
      { rotulo: "Valor por pedido", par: parDe(b, (x) => x.ticket) },
      { rotulo: "Cancelados", valor: reais(valor), detalhe: plural(qtd, ["pedido", "pedidos"]), ruim: qtd > 0 },
    ],
    grafico: { titulo: "Vendas", ...(dozeMeses(b, pontosDosPedidos(pagosDoHistorico(b)), undefined, "Melhor mês") || noPeriodo(b, pontosDosPedidos(b.pagos))) },
    avisos: avisos(b),
    quadros: [
      { titulo: "Do que vendeu ao que sobrou", itens: r.qtdPagos ? doQueVendeuAoQueSobrou(r) : [] },
      { titulo: "Turnos", itens: r.qtdPagos ? porTurno(b.pagos, b.turnos).map((t) => ({ nome: t.rotulo, valor: t.valor })) : [] },
    ],
    tabela: fechamento(b),
  };
}
