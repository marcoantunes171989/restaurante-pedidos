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
import { itemCombinaBusca } from "../../lib/buscaPedido";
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
const POR_PAGINA_CLIENTES = 10;

// Chave de identificação: nome do cliente ou, na falta dele, o telefone.
const chaveDoCliente = (pedido) => pedido.customer || pedido.clienteTelefone;

const soDigitos = (valor) => String(valor || "").replace(/\D/g, "");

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
    return [cliente.cliente, classe];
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

  const base = Object.entries(noPeriodo).map(([cliente, p]) => ({
    cliente,
    pedidosPeriodo: p.pedidos,
    faturamentoPeriodo: p.faturamento,
    ticketPeriodo: p.pagos ? p.faturamento / p.pagos : 0,
    ultimaCompraPeriodo: p.ultimo,
    ...perfilDoCliente(historico[cliente], mapaProd, agora),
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
    const anterior = antes[c.cliente] || null;
    const status = situacaoDe(c);
    const score = pontuar(c);
    return {
      ...c,
      status,
      score,
      scoreClassificacao: classificarPorScore(score, status),
      classificacao: classes[c.cliente],
      frequente: c.pedidosPeriodo >= 3,
      ticketAnterior: anterior?.pagos ? anterior.faturamento / anterior.pagos : null,
      variacaoFaturamento: anterior ? variacaoPct(c.faturamentoPeriodo, anterior.faturamento) : null,
      variacaoPedidos: anterior ? c.pedidosPeriodo - anterior.pedidos : null,
    };
  });

  const pagosIdentificados = resumo.pagos.filter(chaveDoCliente);
  const recorrentes = ranking.filter((c) => c.totalPedidosVida > 1);
  const intervalosEntreCompras = recorrentes
    .filter((c) => c.primeira && c.ultima)
    .map((c) => (c.ultima - c.primeira) / MS_POR_DIA / (c.totalPedidosVida - 1));

  const acoes = [
    { id: "vip", titulo: "VIP sem comprar há 30+ dias", acao: "Contato pessoal e oferta de volta.", lista: ranking.filter((c) => c.classificacao === "vip" && c.diasSemComprar > 30) },
    { id: "inativo", titulo: "Sem retorno há 30+ dias", acao: "Enviar oferta de reativação.", lista: ranking.filter((c) => c.diasSemComprar > 30 && c.classificacao !== "vip") },
    { id: "risco", titulo: "Em risco (16 a 30 dias)", acao: "Lembrar antes que esfrie.", lista: ranking.filter((c) => c.status === "risco") },
    { id: "ticket", titulo: "Ticket caiu mais de 30%", acao: "Sugerir combo ou adicional.", lista: ranking.filter((c) => c.ticketAnterior != null && c.ticketPeriodo < c.ticketAnterior * 0.7) },
    { id: "uma", titulo: "Compraram uma única vez", acao: "Incentivar a segunda visita.", lista: ranking.filter((c) => c.totalPedidosVida === 1 && c.status !== "inativo") },
  ].filter((grupo) => grupo.lista.length);

  const valoresUnicos = (lista) => Array.from(new Set(lista)).sort((a, b) => a.localeCompare(b, "pt-BR"));

  // Pedidos de cada cliente (pelo telefone) para a busca achar por Pedido Nº, pix, externo…
  const pedidosPorTelefone = {};
  for (const pedido of orders) {
    const digitos = soDigitos(pedido.clienteTelefone);
    if (digitos) (pedidosPorTelefone[digitos] = pedidosPorTelefone[digitos] || []).push(pedido);
  }

  return {
    ranking,
    resumo,
    custoPorNome: Object.fromEntries(products.map((p) => [p.name, Number(p.cost) || 0])),
    pagosIdentificados,
    faturamentoIdentificado: pagosIdentificados.reduce((soma, o) => soma + totalComTaxa(o), 0),
    recorrentes,
    intervalosEntreCompras,
    concentracaoTopo: concentracao(ranking.map((c) => c.faturamentoPeriodo)),
    maisValiosos: [...ranking].sort((a, b) => b.faturamentoPeriodo - a.faturamentoPeriodo).filter((c) => c.faturamentoPeriodo > 0).slice(0, 8),
    acoes,
    canais: valoresUnicos(ranking.map((c) => c.canalPredominante)),
    formas: valoresUnicos(ranking.map((c) => c.formaPagamentoFavorita).filter(Boolean)),
    pedidosPorTelefone,
  };
}

const paraNumero = (valor) => Number(String(valor).replace(",", "."));

// `criterios`: busca de texto e os filtros avançados (todos como digitados na tela).
export function filtrarClientes(ranking, criterios, pedidosPorTelefone) {
  const { busca, status, classe, canal, forma, gastoMin, gastoMax, ticketMin, ticketMax, pedidosMin, diasMin } = criterios;
  const termo = busca.trim().toLowerCase();
  return ranking.filter((c) => {
    if (termo) {
      const camposDeTexto = [c.cliente, c.telefone, soDigitos(c.telefone), c.canalPredominante, c.formaPagamentoFavorita, c.status, c.classificacao];
      const pedidosDoCliente = c.pedidos || pedidosPorTelefone[soDigitos(c.telefone)] || [];
      if (!itemCombinaBusca(busca, camposDeTexto, pedidosDoCliente)) return false;
    }
    if (status !== "todos" && c.status !== status) return false;
    if (classe !== "todas" && c.classificacao !== classe) return false;
    if (canal !== "todos" && c.canalPredominante !== canal) return false;
    if (forma !== "todas" && c.formaPagamentoFavorita !== forma) return false;
    if (gastoMin && c.faturamentoTotal < paraNumero(gastoMin)) return false;
    if (gastoMax && c.faturamentoTotal > paraNumero(gastoMax)) return false;
    if (ticketMin && c.ticketPeriodo < paraNumero(ticketMin)) return false;
    if (ticketMax && c.ticketPeriodo > paraNumero(ticketMax)) return false;
    if (pedidosMin && c.pedidosPeriodo < Number(pedidosMin)) return false;
    if (diasMin && (c.diasSemComprar == null || c.diasSemComprar < Number(diasMin))) return false;
    return true;
  });
}

const CAMPOS_DE_TEXTO = ["cliente", "status", "classificacao"];

export function ordenarClientes(lista, { campo, dir }) {
  const sentido = dir === "asc" ? 1 : -1;
  return [...lista].sort((x, y) => {
    if (CAMPOS_DE_TEXTO.includes(campo)) return sentido * String(x[campo] ?? "").localeCompare(String(y[campo] ?? ""), "pt-BR");
    return sentido * ((x[campo] ?? 0) - (y[campo] ?? 0));
  });
}

export { POR_PAGINA_CLIENTES, CAMPOS_DE_TEXTO };
