import {
  canalDoPedido,
  concentracao,
  intervaloAnterior,
  intervaloPeriodo,
  mapaDeProdutos,
  margemDosPedidos,
  media as mediaDe,
  pedidosNoIntervalo,
  resumoVendas,
  variacaoPct,
} from "../../lib/relatorios/analiseVendas.js";
import { chaveDoCliente, nomeDoCliente } from "../../lib/chaveDoCliente.js";
import { totalComTaxa } from "../pedidoUtil";
import { minutosEntreISO } from "./tempoEContato.js";

// Análise do relatório de clientes: tudo aqui é cálculo puro sobre os pedidos.
// A tela só decide o que mostrar; quem chama informa `agora` para o resultado
// ser previsível nos testes.

const MS_POR_DIA = 864e5;
const DIAS_PARA_RISCO = 15;
const DIAS_PARA_INATIVO = 30;

// Primeira, última e penúltima data de uma lista já ordenada (ou null quando não há).
function extremosDasDatas(datasOrdenadas) {
  const total = datasOrdenadas.length;
  return {
    primeira: datasOrdenadas[0] || null,
    ultima: datasOrdenadas[total - 1] || null,
    penultima: total >= 2 ? datasOrdenadas[total - 2] : null,
  };
}

// 25 pontos até 7 dias sem comprar, caindo linearmente até 0 aos 60 dias.
function pontosDeRecencia(diasSemComprar) {
  if (diasSemComprar <= 7) return 25;
  if (diasSemComprar >= 60) return 0;
  return Math.round(25 * (1 - (diasSemComprar - 7) / 53));
}

// Chave com maior contagem (primeira em caso de empate), ou null se vazio.
function maisFrequente(contagens) {
  return Object.entries(contagens).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// Pedidos não cancelados de cada cliente, em todo o histórico.
function agruparHistorico(pedidos) {
  const porCliente = {};
  for (const pedido of pedidos) {
    const chave = chaveDoCliente(pedido);
    if (pedido.status === "cancelled" || !chave) continue;
    if (!porCliente[chave]) porCliente[chave] = { telefone: null, pedidos: [] };
    porCliente[chave].pedidos.push(pedido);
    if (!porCliente[chave].telefone && pedido.clienteTelefone) porCliente[chave].telefone = pedido.clienteTelefone;
  }
  return porCliente;
}

// Totais por cliente dentro de uma lista de pedidos (período atual ou anterior).
function resumirPorCliente(pedidos) {
  const porCliente = {};
  for (const pedido of pedidos) {
    const chave = chaveDoCliente(pedido);
    if (pedido.status === "cancelled" || !chave) continue;
    if (!porCliente[chave]) porCliente[chave] = { pedidos: 0, pagos: 0, faturamento: 0, ultimo: null };
    const resumo = porCliente[chave];
    resumo.pedidos += 1;
    if (pedido.paymentStatus === "paid") {
      resumo.pagos += 1;
      resumo.faturamento += totalComTaxa(pedido);
    }
    const data = pedido.createdAtISO ? new Date(pedido.createdAtISO) : null;
    if (data && (!resumo.ultimo || data > resumo.ultimo)) resumo.ultimo = data;
  }
  return porCliente;
}

// Hábitos e valores de um cliente ao longo de toda a vida.
function perfilDoCliente(historicoDoCliente, mapaProd, agora) {
  const { telefone, pedidos } = historicoDoCliente;
  const pagos = pedidos.filter((o) => o.paymentStatus === "paid");
  const datas = pedidos
    .map((o) => (o.createdAtISO ? new Date(o.createdAtISO) : null))
    .filter(Boolean)
    .sort((a, b) => a - b);
  const { primeira, ultima, penultima } = extremosDasDatas(datas);
  const faturamentoTotal = pagos.reduce((soma, o) => soma + totalComTaxa(o), 0);

  const contagem = { produto: {}, categoria: {}, hora: {}, forma: {}, mesa: {}, canal: {}, pares: {} };
  const somar = (grupo, chave, qtd = 1) => { contagem[grupo][chave] = (contagem[grupo][chave] || 0) + qtd; };
  for (const pedido of pagos) {
    for (const item of pedido.items) {
      somar("produto", item.name, item.quantity);
      somar("categoria", mapaProd.get(item.name)?.categoria || "Outros", item.quantity);
    }
    if (pedido.createdAtISO) somar("hora", new Date(pedido.createdAtISO).getHours());
    somar("forma", pedido.pagamentoForma || "Não informado");
    if (pedido.table) somar("mesa", pedido.table);
    somar("canal", canalDoPedido(pedido));
    const nomes = Array.from(new Set(pedido.items.map((it) => it.name))).sort();
    for (let i = 0; i < nomes.length; i++) {
      for (let j = i + 1; j < nomes.length; j++) somar("pares", `${nomes[i]} + ${nomes[j]}`);
    }
  }

  const horaMaisComum = maisFrequente(contagem.hora);
  const permanencias = pagos.map((o) => minutosEntreISO(o.createdAtISO, o.updatedAtISO)).filter((v) => v != null);
  const diasDeVida = primeira ? Math.max(1, (agora - primeira.getTime()) / MS_POR_DIA) : null;
  const maisRecentesPrimeiro = [...pedidos].sort((x, y) => new Date(y.createdAtISO || 0) - new Date(x.createdAtISO || 0));

  return {
    telefone,
    totalPedidosVida: pedidos.length,
    primeira,
    ultima,
    penultima,
    diasSemComprar: ultima ? Math.floor((agora - ultima.getTime()) / MS_POR_DIA) : null,
    faturamentoTotal,
    ticketMedioVida: pagos.length ? faturamentoTotal / pagos.length : 0,
    maiorCompra: pagos.length ? Math.max(...pagos.map((o) => totalComTaxa(o))) : 0,
    lucroGerado: margemDosPedidos(pagos, mapaProd).margem ?? 0,
    frequenciaMensal: diasDeVida && pedidos.length > 1 ? pedidos.length / (diasDeVida / 30) : null,
    parFavorito: maisFrequente(contagem.pares),
    produtoFavorito: maisFrequente(contagem.produto),
    categoriaFavorita: maisFrequente(contagem.categoria),
    horarioPreferido: horaMaisComum != null ? `${String(horaMaisComum).padStart(2, "0")}h` : null,
    formaPagamentoFavorita: maisFrequente(contagem.forma),
    mesaFavorita: maisFrequente(contagem.mesa),
    canalPredominante: maisFrequente(contagem.canal) || "—",
    tempoMedioPermanencia: mediaDe(permanencias),
    ultimosPedidos: maisRecentesPrimeiro.slice(0, 50).map((o) => ({
      id: o.id,
      quando: o.createdAtISO ? new Date(o.createdAtISO) : null,
      valor: totalComTaxa(o),
      status: o.status,
      pago: o.paymentStatus === "paid",
      pedidoObj: o,
    })),
  };
}

// Faixa de valor do cliente no histórico: 10% mais valiosos são vip, 30% ouro, 60% prata.
function classesPorValor(clientes) {
  const porValor = [...clientes].sort((a, b) => b.faturamentoTotal - a.faturamentoTotal);
  const classes = Object.fromEntries(porValor.map((cliente, i) => {
    const posicao = (i + 1) / porValor.length;
    let classe = "bronze";
    if (posicao <= 0.1) classe = "vip";
    else if (posicao <= 0.3) classe = "ouro";
    else if (posicao <= 0.6) classe = "prata";
    return [cliente.chave, classe];
  }));
  return { classes, maiorHistorico: porValor[0]?.faturamentoTotal || 0 };
}

function classificarPorScore(score, status) {
  if (score == null) return null;
  if (status === "inativo" || score < 20) return "Inativo";
  if (score >= 80) return "VIP";
  if (score >= 60) return "Frequente";
  if (score >= 40) return "Em crescimento";
  return "Em risco";
}

// Reúne tudo o que a tela precisa a partir dos pedidos do período e do histórico.
export function analisarClientes({ orders, products, filtrados, periodo, ini, fim, agora }) {
  const mapaProd = mapaDeProdutos(products);
  const historico = agruparHistorico(orders);

  const noPeriodo = resumirPorCliente(filtrados);
  const antes = resumirPorCliente(pedidosNoIntervalo(orders, intervaloAnterior(periodo, ini, fim)));
  const [inicioPeriodo, fimPeriodo] = intervaloPeriodo(periodo, ini, fim);
  const estaNoPeriodo = (data) => data && inicioPeriodo.getTime() > 0 && data >= inicioPeriodo && data <= fimPeriodo;

  function situacaoDe(c) {
    if (estaNoPeriodo(c.primeira)) return "novo";
    if (c.diasSemComprar == null) return "semDados";
    if (c.totalPedidosVida >= 2 && c.penultima && estaNoPeriodo(c.ultima) && (c.ultima - c.penultima) / MS_POR_DIA > 30) return "recuperado";
    if (c.diasSemComprar > DIAS_PARA_INATIVO) return "inativo";
    if (c.diasSemComprar > DIAS_PARA_RISCO) return "risco";
    return c.totalPedidosVida > 1 ? "recorrente" : "ativo";
  }

  const base = Object.entries(noPeriodo).map(([chave, p]) => ({
    chave,
    cliente: nomeDoCliente(historico[chave].pedidos),
    pedidosPeriodo: p.pedidos,
    faturamentoPeriodo: p.faturamento,
    ticketPeriodo: p.pagos ? p.faturamento / p.pagos : 0,
    ultimaCompraPeriodo: p.ultimo,
    ...perfilDoCliente(historico[chave], mapaProd, agora),
  }));

  const { classes, maiorHistorico } = classesPorValor(base);
  const resumo = resumoVendas(filtrados, products);

  // Nota de 0 a 100: recência, frequência, ticket e valor pesam 25 cada.
  function pontuar(cliente) {
    if (!cliente.totalPedidosVida || cliente.diasSemComprar == null) return null;
    const recencia = pontosDeRecencia(cliente.diasSemComprar);
    const frequencia = Math.min(25, cliente.totalPedidosVida * 5);
    const ticket = resumo.ticket > 0 ? Math.min(25, Math.round((cliente.ticketMedioVida / resumo.ticket) * 12.5)) : 0;
    const valor = maiorHistorico > 0 ? Math.min(25, Math.round((cliente.faturamentoTotal / maiorHistorico) * 25)) : 0;
    return Math.max(0, Math.min(100, recencia + frequencia + ticket + valor));
  }

  const ranking = base.map((c) => {
    const anterior = antes[c.chave] || null;
    const status = situacaoDe(c);
    const score = pontuar(c);
    return {
      ...c,
      status,
      score,
      scoreClassificacao: classificarPorScore(score, status),
      classificacao: classes[c.chave],
      frequente: c.pedidosPeriodo >= 3,
      ticketAnterior: anterior?.pagos ? anterior.faturamento / anterior.pagos : null,
      variacaoFaturamento: anterior ? variacaoPct(c.faturamentoPeriodo, anterior.faturamento) : null,
      variacaoPedidos: anterior ? c.pedidosPeriodo - anterior.pedidos : null,
    };
  });

  // Pedidos de cada cliente para a busca achar por Pedido Nº, pix, externo…
  const pedidosPorCliente = {};
  for (const pedido of orders) {
    const chave = chaveDoCliente(pedido);
    if (chave) (pedidosPorCliente[chave] = pedidosPorCliente[chave] || []).push(pedido);
  }

  return { ranking, concentracaoTopo: concentracao(ranking.map((c) => c.faturamentoPeriodo)), pedidosPorCliente };
}
