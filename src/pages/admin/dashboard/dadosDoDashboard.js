// Monta, a partir dos pedidos, lançamentos e notas da loja, o objeto que o desenho do Dashboard lê.
// Funções puras: nada é buscado aqui. Bloco sem dado vai como null (o cartão mostra o aviso de vazio).
import {
  chaveDia, ehCancelado, intervaloAnterior, intervaloPeriodo, mapaCalor, pedidosNoIntervalo, porCanal,
  porFormaPagamento, rankingProdutos, resumoVendas, serieTemporal, totalPedido, vendasPorHoraDoDia,
} from "../../../lib/relatorios/analiseVendas.js";
import { filtrarPorAmbiente, resumoContingencia, resumoFiscalPeriodo } from "../../../lib/fiscal/notasFiscais.js";
import { metaDoPeriodo } from "../../../lib/metaFaturamento.js";
import { MOTIVOS_DE_CANCELAMENTO } from "../../../lib/motivosCancelamento.js";
import { dataLocal, diasAte } from "../../../lib/periodos.js";

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DIA_MS = 864e5;
const MAXIMO_DE_BLOCOS = 12;

const num = (v) => Number(v) || 0;
const soma = (lista, de) => lista.reduce((s, x) => s + num(de(x)), 0);
const zero = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const ultimoInstante = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
const mais = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dd = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
const chaveMes = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const rotuloMes = (d) => `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
const dentro = (quando, [a, b]) => !!quando && quando >= a && quando <= b;

/** Primeiro e último dia realmente cobertos ("Tudo" e datas abertas começam no primeiro registro). */
export function janelaDoPeriodo({ periodo, ini, fim, orders = [], agora = new Date() }) {
  const [a, b] = intervaloPeriodo(periodo, ini, fim, agora);
  const termino = b > ultimoInstante(agora) ? ultimoInstante(agora) : b;
  if (a.getTime() > 0) return [a, termino];
  const primeiro = orders.reduce((m, o) => (o.createdAtISO ? Math.min(m, new Date(o.createdAtISO).getTime()) : m), Infinity);
  return [zero(Number.isFinite(primeiro) && primeiro <= termino.getTime() ? primeiro : termino), termino];
}

const diasDaJanela = ([a, b]) => Math.max(1, Math.round((zero(b) - zero(a)) / DIA_MS) + 1);

/** Blocos de Clientes, Fluxo e Tributos: 1 dia até 7; de 3 em 3 até 15; de 5 em 5 até 31; depois, por mês (no máximo 12). */
export function blocosDoPeriodo(janela) {
  const [inicio, fim] = janela;
  const n = diasDaJanela(janela);
  if (n <= 31) {
    const passo = n <= 7 ? 1 : n <= 15 ? 3 : 5;
    return Array.from({ length: Math.ceil(n / passo) }, (_, i) => {
      const a = mais(zero(inicio), i * passo);
      const b = ultimoInstante(Math.min(mais(a, passo - 1), zero(fim)));
      return { inicio: a, fim: b, rotulo: dd(a), dica: passo > 1 && dd(a) !== dd(b) ? `${dd(a)} a ${dd(b)}` : dd(a) };
    });
  }
  const meses = [];
  for (let d = new Date(inicio.getFullYear(), inicio.getMonth(), 1); d <= fim; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) meses.push(d);
  const porBloco = Math.ceil(meses.length / MAXIMO_DE_BLOCOS);
  const blocos = [];
  for (let i = 0; i < meses.length; i += porBloco) {
    const grupo = meses.slice(i, i + porBloco);
    const ultimo = grupo[grupo.length - 1];
    blocos.push({
      inicio: i === 0 ? inicio : grupo[0],
      fim: ultimoInstante(Math.min(new Date(ultimo.getFullYear(), ultimo.getMonth() + 1, 0), fim)),
      rotulo: rotuloMes(grupo[0]),
      dica: grupo.length > 1 ? `${rotuloMes(grupo[0])} a ${rotuloMes(ultimo)}` : rotuloMes(grupo[0]),
    });
  }
  return blocos;
}

// ── Série do período (também é o eixo das notas) ──────────────
const ORDEM_DAS_HORAS = (h) => (h + 18) % 24; // o turno começa às 6h
const chaveDe = { hora: (d) => String(d.getHours()), dia: chaveDia, mes: chaveMes };

function pontosDaSerie(serie, janela, datasExtras) {
  const n = diasDaJanela(janela);
  const granularidade = serie.pontos.length ? serie.granularidade : n <= 1 ? "hora" : n <= 62 ? "dia" : "mes";
  const rotular = (chave) => {
    if (granularidade === "hora") return { rotulo: `${chave.padStart(2, "0")}h`, dica: `${chave.padStart(2, "0")}h` };
    const [ano, mes, dia = 1] = chave.split("-").map(Number);
    const d = new Date(ano, mes - 1, dia);
    return granularidade === "mes" ? { rotulo: rotuloMes(d), dica: rotuloMes(d) } : { rotulo: dd(d), dica: `${SEMANA[d.getDay()]} ${dd(d)}` };
  };
  const mapa = new Map(serie.pontos.map((p) => [p.chave, { valor: p.valor, anterior: p.anterior }]));
  if (!mapa.size && granularidade === "dia") for (let i = 0; i < n; i += 1) mapa.set(chaveDia(mais(janela[0], i)), { valor: 0, anterior: null });
  if (!mapa.size && granularidade === "mes") blocosDoPeriodo(janela).forEach((b) => mapa.set(chaveMes(b.inicio), { valor: 0, anterior: null }));
  // "Hoje" e "Ontem": a nota emitida numa hora sem venda também precisa de coluna.
  if (granularidade === "hora") datasExtras.forEach((d) => { if (!mapa.has(String(d.getHours()))) mapa.set(String(d.getHours()), { valor: 0, anterior: null }); });
  const chaves = [...mapa.keys()];
  if (granularidade === "hora") chaves.sort((a, b) => ORDEM_DAS_HORAS(Number(a)) - ORDEM_DAS_HORAS(Number(b)));
  return { granularidade, chaves, pontos: chaves.map((c) => ({ ...rotular(c), ...mapa.get(c) })) };
}

// ── Gerencial ─────────────────────────────────────────────────
function horasMedias(pagos, dias) {
  const lista = vendasPorHoraDoDia(pagos).map((h) => ({ rotulo: h.rotulo, valor: h.valor / dias }));
  return lista.length ? lista : null;
}

function calorMedio(pagos, janela) {
  const mapa = mapaCalor(pagos);
  if (!mapa.horas.length) return null;
  const vezes = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < diasDaJanela(janela); i += 1) vezes[(mais(janela[0], i).getDay() + 6) % 7] += 1;
  return {
    horas: mapa.horas,
    linhas: mapa.dias.map((dia, i) => ({ dia, valores: mapa.celulas[i].map((c) => (vezes[i] ? c.qtd / vezes[i] : 0)) })),
  };
}

function preparoMedio(pedidos) {
  const minutos = pedidos
    .filter((o) => !ehCancelado(o) && o.preparoEmISO && o.prontoEmISO)
    .map((o) => (new Date(o.prontoEmISO) - new Date(o.preparoEmISO)) / 60000)
    .filter((m) => m >= 0);
  return minutos.length ? [{ rotulo: "Todos os setores", min: soma(minutos, (m) => m) / minutos.length, meta: null }] : null;
}

function produtosEMatriz(pagos, products) {
  const top = rankingProdutos(pagos, products).sort((a, b) => b.qtd - a.qtd).slice(0, 6);
  const comMargem = top.filter((p) => p.margemPct != null).map((p) => ({ rotulo: p.nome, qtd: p.qtd, margem: p.margemPct }));
  const media = (k) => (comMargem.length ? soma(comMargem, (x) => x[k]) / comMargem.length : 0);
  return {
    produtos: top.length ? top.map((p) => ({ rotulo: p.nome, qtd: p.qtd })) : null,
    matriz: comMargem.length ? { corteQtd: media("qtd"), corteMargem: media("margem"), itens: comMargem } : null,
  };
}

const quemE = (o) => o.clienteTelefone || o.customer; // mesma identificação de clientesNoPeriodo

/** Novo = o primeiro pedido da vida caiu neste bloco; cada cliente conta uma vez por bloco. */
function clientesPorBloco(orders, pagos, blocos) {
  const primeiro = new Map();
  orders.forEach((o) => {
    const id = quemE(o);
    if (!id || ehCancelado(o) || !o.createdAtISO) return;
    const t = new Date(o.createdAtISO).getTime();
    if (!primeiro.has(id) || t < primeiro.get(id)) primeiro.set(id, t);
  });
  const lista = blocos.map((b) => {
    const ids = new Set(pagos.filter((o) => quemE(o) && dentro(new Date(o.createdAtISO), [b.inicio, b.fim])).map(quemE));
    const novos = [...ids].filter((id) => primeiro.get(id) >= b.inicio.getTime()).length;
    return { rotulo: b.rotulo, dica: b.dica, novos, recorrentes: ids.size - novos };
  });
  return lista.some((x) => x.novos + x.recorrentes > 0) ? lista : null;
}

export function motivoDoCancelamento(texto) {
  const motivo = String(texto || "").replace(/\s*—\s*autorizado por .*$/i, "").trim();
  if (!motivo) return "Não informado";
  return MOTIVOS_DE_CANCELAMENTO.find((m) => m.toLowerCase() === motivo.toLowerCase()) || "Outro";
}

const agrupado = (lista, chave, valor) => {
  const mapa = new Map();
  lista.forEach((x) => mapa.set(chave(x), (mapa.get(chave(x)) || 0) + num(valor(x))));
  return [...mapa.entries()].map(([rotulo, total]) => ({ rotulo, total })).sort((a, b) => b.total - a.total);
};

function cancelamentosPorMotivo(pedidos) {
  const lista = agrupado(pedidos.filter(ehCancelado), (o) => motivoDoCancelamento(o.cancelReason), () => 1);
  return lista.length ? lista.slice(0, 5).map((x) => ({ rotulo: x.rotulo, qtd: x.total })) : null;
}

function formasDePagamento(pagos) {
  const lista = porFormaPagamento(pagos).map((f) => ({ rotulo: f.rotulo, valor: f.valor }));
  if (!lista.length) return null;
  if (lista.length <= 5) return lista;
  return [...lista.slice(0, 4), { rotulo: "Outras", valor: soma(lista.slice(4), (x) => x.valor) }];
}

// ── Financeiro ────────────────────────────────────────────────
const vale = (l) => l.status !== "cancelado";
const jaEhVenda = (l) => !!(l.documentoFiscalId || l.pagamentoId || l.empresaConvenioId || l.fechamentoConvenioId);
const diaDe = (l) => (l.data ? dataLocal(l.data) : null);
const pagasNoPeriodo = (lancamentos, janela) => lancamentos.filter((l) => l.status === "pago" && dentro(diaDe(l), janela));

/** Cascata e lucro. Insumos já está no custo dos produtos vendidos; Impostos tem coluna própria. */
export function resultadoDoPeriodo(resumo, lancamentos, janela) {
  const despesas = pagasNoPeriodo(lancamentos, janela).filter((l) => l.tipo === "despesa" && !l.documentoFiscalId);
  return {
    receita: resumo.faturamento,
    produtos: resumo.custo,
    impostos: soma(despesas.filter((l) => l.categoria === "Impostos"), (l) => l.valor),
    taxas: null, // não há taxa de cartão cadastrada por forma de pagamento
    despesas: soma(despesas.filter((l) => l.categoria !== "Impostos" && l.categoria !== "Insumos"), (l) => l.valor),
  };
}

function despesasPorCategoria(lancamentos, janela) {
  const pagas = pagasNoPeriodo(lancamentos, janela).filter((l) => l.tipo === "despesa" && !l.documentoFiscalId);
  const lista = agrupado(pagas, (l) => l.categoria || "Sem categoria", (l) => l.valor);
  return lista.length ? lista.slice(0, 5).map((x) => ({ rotulo: x.rotulo, valor: x.total })) : null;
}

function fluxoDeCaixa(pagos, lancamentos, blocos) {
  const lista = blocos.map((b) => {
    const doBloco = pagasNoPeriodo(lancamentos, [b.inicio, b.fim]);
    return {
      rotulo: b.rotulo,
      entradas: soma(pagos.filter((o) => dentro(new Date(o.createdAtISO), [b.inicio, b.fim])), totalPedido)
        + soma(doBloco.filter((l) => l.tipo === "receita" && !jaEhVenda(l)), (l) => l.valor),
      saidas: soma(doBloco.filter((l) => l.tipo === "despesa"), (l) => l.valor),
    };
  });
  return lista.some((x) => x.entradas + x.saidas > 0) ? lista : null;
}

const FAIXAS = [["Vencidas", -Infinity, -1], ["Hoje", 0, 0], ["7 dias", 1, 7], ["15 dias", 8, 15], ["30 dias", 16, 30]];

/** Contas pendentes por vencimento, contadas a partir de hoje (não dependem do período). */
export function contasPorVencimento(lancamentos, agora = new Date()) {
  const abertas = lancamentos
    .filter((l) => vale(l) && l.status === "pendente" && !l.documentoFiscalId && (l.vencimento || l.data))
    .map((l) => ({ ...l, dias: diasAte(l.vencimento || l.data, agora) }));
  const lista = FAIXAS.map(([rotulo, de, ate]) => {
    const daFaixa = abertas.filter((l) => l.dias >= de && l.dias <= ate);
    return {
      rotulo,
      receber: soma(daFaixa.filter((l) => l.tipo === "receita"), (l) => l.valor),
      pagar: soma(daFaixa.filter((l) => l.tipo === "despesa"), (l) => l.valor),
    };
  });
  return lista.some((x) => x.receber + x.pagar > 0) ? lista : null;
}

// ── Fiscal ────────────────────────────────────────────────────
const quandoDaNota = (n) => new Date(n.dhAutorizacao || n.criadoEm);

export function pendenciasDasNotas(notas) {
  const contingencia = new Set(resumoContingencia(notas).ids);
  const fora = notas.filter((n) => !contingencia.has(n.id));
  const lista = [
    { rotulo: "Em contingência", qtd: contingencia.size },
    { rotulo: "Rejeitadas", qtd: fora.filter((n) => n.status === "rejeitado").length },
    { rotulo: "Aguardando envio", qtd: fora.filter((n) => ["reservado", "enviado", "erro"].includes(n.status)).length },
  ];
  return lista.some((x) => x.qtd > 0) ? lista : null;
}

// ── Montagem ──────────────────────────────────────────────────
const CARTOES_DO_FINANCEIRO = ["resultado", "despesas", "fluxo", "contas"];
const CARTOES_DO_FISCAL = ["notasDia", "notas", "cobertura", "pendencias"];

/**
 * @param financeiro { situacao: "ok"|"carregando"|"erro", lancamentos }
 * @param fiscal { situacao: "ok"|"carregando"|"erro"|"incompleto", notas, ambiente }
 * @param metas { situacao: "ok"|"carregando"|"erro", valores: [{ mes: "AAAA-MM", valor }] }
 */
export function montarDadosDoDashboard({
  orders = [], products = [], periodo = "30", ini = "", fim = "", lojaNome = "",
  financeiro = { situacao: "ok", lancamentos: [] }, fiscal = { situacao: "ok", notas: [], ambiente: "producao" }, agora = new Date(),
  metas = { situacao: "ok", valores: [] }, atualizadoEm = 0,
}) {
  const janela = janelaDoPeriodo({ periodo, ini, fim, orders, agora });
  const pedidos = periodo === "tudo" ? orders : pedidosNoIntervalo(orders, intervaloPeriodo(periodo, ini, fim, agora));
  const anteriores = pedidosNoIntervalo(orders, intervaloAnterior(periodo, ini, fim, agora));
  const atual = resumoVendas(pedidos, products);
  const pagos = atual.pagos.filter((o) => o.createdAtISO);
  const blocos = blocosDoPeriodo(janela);
  const avisos = { tributos: "Tributos ainda não disponíveis." };

  const notasDoAmbiente = fiscal.situacao === "ok" ? filtrarPorAmbiente(fiscal.notas, fiscal.ambiente || "producao") : [];
  const notas = notasDoAmbiente.filter((n) => dentro(quandoDaNota(n), janela));
  const emitidas = notas.filter((n) => n.status !== "descartado");

  const serie = pontosDaSerie(serieTemporal({ orders, periodo, ini, fim, agora }), janela, emitidas.map(quandoDaNota));
  const notasDia = serie.chaves.map((chave, i) => {
    const doPonto = emitidas.filter((n) => chaveDe[serie.granularidade](quandoDaNota(n)) === chave);
    const nfe = doPonto.filter((n) => Number(n.modelo) === 55).length;
    return { rotulo: serie.pontos[i].dica, nfce: doPonto.length - nfe, nfe };
  });

  if (financeiro.situacao !== "ok") {
    const texto = financeiro.situacao === "carregando" ? "Carregando o financeiro…" : "Não foi possível carregar o financeiro.";
    CARTOES_DO_FINANCEIRO.forEach((c) => { avisos[c] = texto; });
  }
  if (fiscal.situacao !== "ok") {
    const texto = { carregando: "Carregando as notas…", incompleto: "Há notas demais no período para somar aqui. Escolha um período menor." }[fiscal.situacao]
      || "Não foi possível carregar as notas.";
    CARTOES_DO_FISCAL.forEach((c) => { avisos[c] = texto; });
  }
  const temFin = financeiro.situacao === "ok";
  const temNotas = fiscal.situacao === "ok";
  const lancamentos = temFin ? financeiro.lancamentos.filter(vale) : [];
  const porDocumento = resumoFiscalPeriodo(notas, [], janela);

  // "Tudo" não é um período com começo: não há meta para comparar.
  const meta = periodo !== "tudo" && metas.situacao === "ok" ? metaDoPeriodo(metas.valores, janela[0], janela[1]) : null;
  if (periodo === "tudo") avisos.meta = "Escolha um período para comparar com a meta.";
  else if (metas.situacao === "carregando") avisos.meta = "Carregando a meta…";
  else if (metas.situacao === "erro") avisos.meta = "Não foi possível carregar a meta.";
  else if (meta == null && metas.valores.length) avisos.meta = "Há mês sem meta neste período.";

  const cobertura = atual.cobertura;
  const notaDoLucro = temFin && cobertura != null && cobertura < 99.95 ? ` Lucro calculado com custo de ${Math.floor(cobertura)}% das vendas.` : "";
  const canais = porCanal(pagos).map((c) => ({ rotulo: c.rotulo, valor: c.valor }));

  return {
    loja: lojaNome || "Loja selecionada",
    atualizado: atualizadoEm ? `atualizado às ${new Date(atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "",
    intervalo: chaveDia(janela[0]) === chaveDia(janela[1]) ? `${dd(janela[0])}/${janela[0].getFullYear()}` : `${dd(janela[0])} a ${dd(janela[1])}/${janela[1].getFullYear()}`,
    rodape: `Faturamento conta somente pedidos pagos.${notaDoLucro}`,
    granularidade: serie.granularidade === "mes" ? "mês" : serie.granularidade,
    avisos,
    faturamento: atual.faturamento,
    faturamentoAnterior: anteriores.length ? resumoVendas(anteriores, products).faturamento : null,
    qtdPagos: atual.qtdPagos,
    meta,
    serie: serie.pontos,
    horas: horasMedias(pagos, diasDaJanela(janela)),
    canais: canais.length ? canais : null,
    preparo: preparoMedio(pedidos),
    calor: calorMedio(pagos, janela),
    ...produtosEMatriz(pagos, products),
    clientes: clientesPorBloco(orders, pagos, blocos),
    cancelamentos: cancelamentosPorMotivo(pedidos),
    resultado: temFin ? resultadoDoPeriodo(atual, lancamentos, janela) : null,
    despesas: temFin ? despesasPorCategoria(lancamentos, janela) : null,
    fluxo: temFin ? fluxoDeCaixa(pagos, lancamentos, blocos) : null,
    contas: temFin ? contasPorVencimento(lancamentos, agora) : null,
    pagamentos: formasDePagamento(pagos),
    notasDia: temNotas ? notasDia : null,
    notas: temNotas ? { emitidas: emitidas.length, autorizadas: emitidas.filter((n) => ["autorizado", "cancelado"].includes(n.status)).length } : null,
    pendencias: temNotas ? pendenciasDasNotas(notas) : null,
    cobertura: temNotas ? { nfce: porDocumento.nfce.valor, nfe: porDocumento.nfe.valor, total: atual.faturamento } : null,
    tributos: null, // a lista de notas não devolve o vTotTrib separado por esfera
  };
}
