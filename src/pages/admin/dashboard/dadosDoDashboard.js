// Monta, a partir dos pedidos, lançamentos e notas da loja, o objeto que o desenho do Dashboard lê.
// Funções puras: nada é buscado aqui. Bloco sem dado vai como null (o cartão mostra o aviso de vazio);
// comparação sem base vai como null (a tela mostra "—", nunca um percentual inventado).
import {
  abaixoDoMinimo, chaveDia, ehCancelado, ehPago, intervaloAnterior, intervaloPeriodo, mapaCalor, media, pedidosNoIntervalo, percentil, porCanal,
  porFormaPagamento, rankingProdutos, resumoVendas, serieTemporal, variacaoPct, vendasPorHoraDoDia,
} from "../../../lib/relatorios/analiseVendas.js";
import { filtrarPorAmbiente, naoUsada, resumoContingencia, resumoFiscalPeriodo } from "../../../lib/fiscal/notasFiscais.js";
import { chaveDoCliente } from "../../../lib/chaveDoCliente.js";
import { diasParaVencer } from "../../../lib/contas.js";
import { categoriaPadrao, convenioRecebido, diaDoDinheiro, haConvenioNaoConferido, jaEhVenda, recebidoNaVenda, recebimentosDasVendas, vendasComConvenioInformado } from "../../../lib/financeiro.js";
import { metaDoPeriodo } from "../../../lib/metaFaturamento.js";
import { MOTIVOS_DE_CANCELAMENTO } from "../../../lib/motivosCancelamento.js";
import { dataLocal, diasAte } from "../../../lib/periodos.js";
import { inteiro, pct, reais } from "./formatos.js";
import { graficosDoPainel } from "./graficosDoPainel.js";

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
const PONTO_VAZIO = { valor: 0, qtd: 0, anterior: null, anteriorQtd: null };
const chaveDe = { hora: (d) => String(d.getHours()), dia: chaveDia, mes: chaveMes };

function pontosDaSerie(serie, janela, datasExtras, metaDoDia, horaAtual) {
  const n = diasDaJanela(janela);
  const granularidade = serie.pontos.length ? serie.granularidade : n <= 1 ? "hora" : n <= 62 ? "dia" : "mes";
  const rotular = (chave) => {
    if (granularidade === "hora") return { rotulo: `${chave.padStart(2, "0")}h`, dica: `${chave.padStart(2, "0")}h` };
    const [ano, mes, dia = 1] = chave.split("-").map(Number);
    const d = new Date(ano, mes - 1, dia);
    return granularidade === "mes" ? { rotulo: rotuloMes(d), dica: rotuloMes(d) } : { rotulo: dd(d), dica: `${SEMANA[d.getDay()]} ${dd(d)}`, meta: metaDoDia(d) };
  };
  const mapa = new Map(serie.pontos.map((p) => [p.chave, { valor: p.valor, qtd: p.qtd, anterior: p.anterior, anteriorQtd: p.anteriorQtd ?? null }]));
  if (!mapa.size && granularidade === "dia") for (let i = 0; i < n; i += 1) mapa.set(chaveDia(mais(janela[0], i)), { ...PONTO_VAZIO });
  if (!mapa.size && granularidade === "mes") blocosDoPeriodo(janela).forEach((b) => mapa.set(chaveMes(b.inicio), { ...PONTO_VAZIO }));
  // "Hoje" e "Ontem": a nota emitida numa hora sem venda também precisa de coluna.
  if (granularidade === "hora") datasExtras.forEach((d) => { if (!mapa.has(String(d.getHours()))) mapa.set(String(d.getHours()), { ...PONTO_VAZIO }); });
  const chaves = [...mapa.keys()];
  if (granularidade === "hora") chaves.sort((a, b) => ORDEM_DAS_HORAS(Number(a)) - ORDEM_DAS_HORAS(Number(b)));
  // Em "Hoje", hora que ainda não chegou fica sem valor (a linha para na hora atual, em vez de cair para zero).
  const porVir = (c) => granularidade === "hora" && horaAtual != null && Number(c) > horaAtual;
  return { granularidade, chaves, pontos: chaves.map((c) => ({ ...rotular(c), ...mapa.get(c), ...(porVir(c) && { valor: null, qtd: null }) })) };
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
    linhas: mapa.dias.map((dia, i) => ({ dia, valores: mapa.celulas[i].map((c) => (vezes[i] ? c.qtd / vezes[i] : null)) })),
  };
}

/**
 * Minutos entre "em preparo" e "pronto" dos pedidos não cancelados que têm as duas horas gravadas. `medidos` de
 * `pedidos` diz de quantos saiu a conta. Metade e nove em cada dez mostram o ritmo sem o peso de um pedido esquecido.
 */
function tempoDePreparo(pedidos) {
  const validos = pedidos.filter((o) => !ehCancelado(o));
  const minutos = validos
    .filter((o) => o.preparoEmISO && o.prontoEmISO)
    .map((o) => (new Date(o.prontoEmISO) - new Date(o.preparoEmISO)) / 60000)
    .filter((m) => m >= 0);
  return minutos.length ? { media: media(minutos), metade: percentil(minutos, 50), nove: percentil(minutos, 90), medidos: minutos.length, pedidos: validos.length } : null;
}

/** Cada linha de agora com o faturamento da mesma linha no período anterior (null = não há com o que comparar). */
function canaisComparados(pagos, anteriores) {
  const agora = new Map(porCanal(pagos).map((c) => [c.rotulo, c]));
  const antes = new Map(porCanal(anteriores || []).map((c) => [c.rotulo, c]));
  const lista = [...new Set([...agora.keys(), ...antes.keys()])].map((rotulo) => {
    const c = agora.get(rotulo);
    const base = anteriores ? antes.get(rotulo)?.valor ?? 0 : null;
    return { rotulo, qtd: c?.qtd ?? 0, valor: c?.valor ?? 0, ticket: c?.ticket ?? null, anterior: base, variacao: variacaoPct(c?.valor ?? 0, base) };
  });
  return lista.length ? lista : null;
}

function produtosComparados(pagos, anteriores, products) {
  const antes = new Map(rankingProdutos(anteriores || [], products).map((p) => [p.nome, p.valor]));
  const lista = rankingProdutos(pagos, products).map((p) => {
    const base = anteriores ? antes.get(p.nome) ?? 0 : null;
    return {
      rotulo: p.nome, qtd: p.qtd, precoMedio: p.precoMedio, valor: p.valor, participacao: p.participacao,
      margem: p.margem, margemPct: p.margemPct, anterior: base, variacao: variacaoPct(p.valor, base),
    };
  });
  return lista.length ? lista : null;
}


/** As maiores linhas; o que passar de `limite` vira uma linha só, para o total da tabela continuar fechando. */
export function comDemais(lista, limite, campo, rotulo) {
  if (lista.length <= limite) return lista;
  return [...lista.slice(0, limite - 1), { rotulo, [campo]: soma(lista.slice(limite - 1), (x) => x[campo]) }];
}

/** Novo = o primeiro pedido da vida caiu neste bloco; cada cliente conta uma vez por bloco. */
function clientesPorBloco(orders, pagos, blocos) {
  const primeiro = new Map();
  orders.forEach((o) => {
    const id = chaveDoCliente(o);
    if (!id || ehCancelado(o) || !o.createdAtISO) return;
    const t = new Date(o.createdAtISO).getTime();
    if (!primeiro.has(id) || t < primeiro.get(id)) primeiro.set(id, t);
  });
  const lista = blocos.map((b) => {
    const ids = new Set(pagos.filter((o) => chaveDoCliente(o) && dentro(new Date(o.createdAtISO), [b.inicio, b.fim])).map(chaveDoCliente));
    const novos = [...ids].filter((id) => primeiro.get(id) >= b.inicio.getTime()).length;
    return { rotulo: b.rotulo, dica: b.dica, novos, recorrentes: ids.size - novos };
  });
  return lista.some((x) => x.novos + x.recorrentes > 0) ? lista : null;
}

export function motivoDoCancelamento(texto) {
  const motivo = String(texto || "").replace(/\s*—\s*autorizado por .*$/i, "").trim();
  if (!motivo) return "Não informado";
  const achado = MOTIVOS_DE_CANCELAMENTO.find((m) => m.toLowerCase() === motivo.toLowerCase()) || "Outro";
  return achado === achado.toUpperCase() ? achado[0] + achado.slice(1).toLowerCase() : achado;
}

const agrupado = (lista, chave, valor) => {
  const mapa = new Map();
  lista.forEach((x) => mapa.set(chave(x), (mapa.get(chave(x)) || 0) + num(valor(x))));
  return [...mapa.entries()].map(([rotulo, total]) => ({ rotulo, total })).sort((a, b) => b.total - a.total);
};

function cancelamentosPorMotivo(pedidos) {
  const lista = agrupado(pedidos.filter(ehCancelado), (o) => motivoDoCancelamento(o.cancelReason), () => 1);
  return lista.length ? comDemais(lista.map((x) => ({ rotulo: x.rotulo, qtd: x.total })), 6, "qtd", "Demais motivos") : null;
}

function formasDePagamento(pagos) {
  const lista = porFormaPagamento(pagos).map((f) => ({ rotulo: f.rotulo, valor: f.valor }));
  return lista.length ? comDemais(lista, 6, "valor", "Demais formas") : null;
}

// ── Financeiro ────────────────────────────────────────────────
const vale = (l) => l.status !== "cancelado";
const diaDe = (l) => { const dia = diaDoDinheiro(l); return dia ? dataLocal(dia) : null; }; // o dia em que foi pago
const pagasNoPeriodo = (lancamentos, janela) => lancamentos.filter((l) => l.status === "pago" && dentro(diaDe(l), janela));

/** Lançamento de despesa que entra no resultado: pago no período e que não veio de nota fiscal de venda. */
// A categoria é texto livre: a mesma escrita de outro jeito ("insumos ") vale como a da lista, para não descontar duas vezes.
const despesasPagas = (lancamentos, janela) => pagasNoPeriodo(lancamentos, janela).filter((l) => l.tipo === "despesa" && !l.documentoFiscalId)
  .map((l) => ({ ...l, categoria: categoriaPadrao(l.categoria) }));

/**
 * Da receita ao resultado. A margem segue a regra de Relatórios: só os produtos com custo cadastrado, sem a taxa de
 * serviço. O que fica de fora dela (`semCusto`, `taxas`) entra em linha própria, e receita = vendaComCusto + semCusto + taxas.
 * Insumos já está no custo dos produtos vendidos; Impostos tem linha própria.
 * Sem nenhum produto com custo cadastrado não há margem nem resultado: vão como null.
 * Sem venda e com despesa paga, o resultado é a despesa, negativa: o dinheiro saiu.
 */
export function resultadoDoPeriodo(resumo, lancamentos, janela) {
  const despesas = despesasPagas(lancamentos, janela);
  const valorDe = (teste) => soma(despesas.filter(teste), (l) => l.valor);
  const { faturamento: receita, subtotal, margem } = resumo;
  const produtos = margem == null ? null : resumo.custo;
  const vendaComCusto = margem == null ? null : margem + produtos;
  const semCusto = subtotal - (vendaComCusto ?? 0);
  const taxas = receita - subtotal;
  const impostos = valorDe((l) => l.categoria === "Impostos");
  const operacionais = valorDe((l) => l.categoria !== "Impostos" && l.categoria !== "Insumos");
  const tarifas = soma(recebimentosDasVendas(resumo.pagos || []), (r) => r.taxa); // taxa do cartão, no dia da venda (migration 398)
  const gastoSemVenda = receita === 0 && impostos + operacionais > 0 ? -(impostos + operacionais) : null;
  return {
    receita, vendaComCusto, produtos, margem, margemPct: resumo.margemPct, semCusto, taxas, tarifas, impostos, despesas: operacionais,
    resultado: margem == null ? gastoSemVenda : margem + semCusto + taxas - tarifas - impostos - operacionais,
  };
}

/** Só as despesas operacionais: a soma é igual à linha de despesas do resultado. */
function despesasPorCategoria(lancamentos, janela) {
  const lista = agrupado(
    despesasPagas(lancamentos, janela).filter((l) => l.categoria !== "Impostos" && l.categoria !== "Insumos"),
    (l) => l.categoria || "Sem categoria", (l) => l.valor,
  );
  return lista.length ? comDemais(lista.map((x) => ({ rotulo: x.rotulo, valor: x.total })), 8, "valor", "Demais categorias") : null;
}

/**
 * Dinheiro que entrou e saiu. Venda em convênio só entra quando a empresa conveniada paga o fechamento; cartão com taxa ou
 * prazo cadastrados, no dia em que cai (`todosPagos`: a venda pode ser de antes do período).
 */
function fluxoDeCaixa(pagos, todosPagos, lancamentos, blocos, informadas) {
  const recebimentos = recebimentosDasVendas(todosPagos);
  const entrou = (l) => l.tipo === "receita" && (!jaEhVenda(l) || convenioRecebido(l, informadas));
  const lista = blocos.map((b) => {
    const doBloco = pagasNoPeriodo(lancamentos, [b.inicio, b.fim]);
    return {
      rotulo: b.dica,
      entradas: soma(pagos.filter((o) => dentro(new Date(o.createdAtISO), [b.inicio, b.fim])), recebidoNaVenda)
        + soma(doBloco.filter(entrou), (l) => l.valor)
        + soma(recebimentos.filter((r) => dentro(dataLocal(r.dia), [b.inicio, b.fim])), (r) => r.liquido),
      saidas: soma(doBloco.filter((l) => l.tipo === "despesa"), (l) => l.valor),
    };
  });
  return lista.some((x) => x.entradas + x.saidas > 0) ? lista : null;
}

const FAIXAS = [["Vencidas", -Infinity, -1], ["Hoje", 0, 0], ["Em até 7 dias", 1, 7], ["De 8 a 15 dias", 8, 15], ["De 16 a 30 dias", 16, 30]];

/**
 * Contas pendentes por vencimento, contadas a partir de hoje (não dependem do período). Conta sem vencimento não está vencida:
 * tem linha própria. `recebimentos`: vendas no cartão que ainda vão cair entram como a receber, já sem a taxa.
 */
export function contasPorVencimento(lancamentos, agora = new Date(), recebimentos = []) {
  const abertas = lancamentos
    .filter((l) => vale(l) && l.status === "pendente" && !l.documentoFiscalId)
    .map((l) => ({ ...l, dias: diasParaVencer(l, agora) }));
  const aCair = recebimentos.map((r) => ({ dias: diasAte(r.dia, agora), valor: r.liquido })).filter((r) => r.dias > 0);
  const semVencimento = abertas.some((l) => l.dias == null) ? [["Sem vencimento", null, null]] : [];
  const lista = [...FAIXAS, ...semVencimento].map(([rotulo, de, ate]) => {
    const daFaixa = abertas.filter((l) => (de == null ? l.dias == null : l.dias != null && l.dias >= de && l.dias <= ate));
    return {
      rotulo,
      receber: soma(daFaixa.filter((l) => l.tipo === "receita"), (l) => l.valor) + (de == null ? 0 : soma(aCair.filter((r) => r.dias >= de && r.dias <= ate), (r) => r.valor)),
      pagar: soma(daFaixa.filter((l) => l.tipo === "despesa"), (l) => l.valor),
    };
  });
  return lista.some((x) => x.receber + x.pagar > 0) ? lista : null;
}

/** O caixa da próxima semana, das mesmas faixas de vencimento. O que já venceu entra no saldo: ainda precisa ser pago. */
export function contasDaSemana(contas, agora = new Date()) {
  if (!contas) return null;
  const somar = (rotulos, campo) => soma(contas.filter((c) => rotulos.includes(c.rotulo)), (c) => c[campo]);
  const semana = ["Hoje", "Em até 7 dias"];
  const [receber, pagar, vencidas] = [somar(semana, "receber"), somar(semana, "pagar"), somar(["Vencidas"], "pagar")];
  return { receber, pagar, vencidas, saldo: receber - pagar - vencidas, ate: dd(mais(agora, 7)) };
}

// ── Fiscal ────────────────────────────────────────────────────
const quandoDaNota = (n) => new Date(n.dhAutorizacao || n.criadoEm);

/** Cada nota emitida cai em uma situação só; a soma das situações é o total de emitidas. */
export function situacaoDasNotas(notas) {
  const contingencia = new Set(resumoContingencia(notas).ids);
  const fora = notas.filter((n) => !contingencia.has(n.id));
  const contar = (...situacoes) => fora.filter((n) => situacoes.includes(n.status)).length;
  const r = {
    emitidas: notas.length,
    autorizadas: contar("autorizado"),
    canceladas: contar("cancelado"),
    contingencia: contingencia.size,
    rejeitadas: contar("rejeitado"),
    aguardando: contar("reservado", "enviado", "erro"),
  };
  return { ...r, outras: r.emitidas - r.autorizadas - r.canceladas - r.contingencia - r.rejeitadas - r.aguardando };
}

// ── Pontos de atenção ─────────────────────────────────────────
const PAGAR = ["contas-pagar", "lancamentos"];
/** "Suco, Batata e mais 3". */
const listaCurta = (nomes) => (nomes.length <= 2 ? nomes.join(" e ") : `${nomes.slice(0, 2).join(", ")} e mais ${inteiro(nomes.length - 2)}`);
const plural = (n, um, varios) => `${inteiro(n)} ${n === 1 ? um : varios}`;

/**
 * Avisos tirados dos próprios números da tela. `acao` é o texto do botão e `destinos`, as telas que resolvem, na ordem de
 * preferência ("relatorios:canais" é uma tela de Relatórios); `urgente` vem primeiro na lista.
 */
export function pontosDeAtencao({ contas, notas, canais, produtos, cobertura, compararCanais, cancelados, repor, semDespesas }) {
  const lista = [];
  const faixa = (rotulo) => contas?.find((c) => c.rotulo === rotulo)?.pagar || 0;
  const vencidas = faixa("Vencidas"), hoje = faixa("Hoje");
  if (vencidas > 0) lista.push({ aba: "financeiro", texto: `${reais(vencidas)} em contas a pagar vencidas`, detalhe: hoje > 0 ? `Mais ${reais(hoje)} para pagar hoje` : "Nada mais vence hoje", urgente: true, acao: "Pagar", destinos: PAGAR });
  else if (hoje > 0) lista.push({ aba: "financeiro", texto: `${reais(hoje)} em contas a pagar hoje`, detalhe: "Nenhuma conta vencida", acao: "Pagar", destinos: PAGAR });

  if (notas?.rejeitadas > 0) lista.push({ aba: "fiscal", texto: plural(notas.rejeitadas, "nota rejeitada", "notas rejeitadas"), detalhe: `${inteiro(notas.contingencia)} em contingência e ${inteiro(notas.aguardando)} aguardando envio`, urgente: true, acao: "Corrigir", destinos: ["notas-fiscais"] });
  else if (notas?.contingencia > 0) lista.push({ aba: "fiscal", texto: plural(notas.contingencia, "nota em contingência", "notas em contingência"), detalhe: `${inteiro(notas.aguardando)} aguardando envio`, acao: "Ver", destinos: ["notas-fiscais"] });

  if (repor?.length) lista.push({ aba: "estoque", texto: plural(repor.length, "produto com estoque baixo", "produtos com estoque baixo"), detalhe: listaCurta(repor.map((p) => p.name)), acao: "Repor", destinos: ["products", "relatorios:estoque"] });

  const [agora, antes] = cancelados || [];
  if (antes != null && agora > antes) lista.push({ aba: "vendas", texto: plural(agora, "pedido cancelado", "pedidos cancelados"), detalhe: `No período anterior: ${inteiro(antes)}`, acao: "Ver", destinos: ["relatorios:cupom"] });

  const queda = compararCanais ? (canais || []).filter((c) => c.variacao <= -3).sort((a, b) => a.variacao - b.variacao)[0] : null;
  if (queda) lista.push({ aba: "vendas", texto: `${queda.rotulo} caiu ${pct(-queda.variacao)}`, detalhe: queda.anterior > 0 ? `${reais(queda.anterior - queda.valor)} a menos que antes` : "Maior queda entre os canais de venda", acao: "Ver", destinos: ["relatorios:canais"] });

  if (cobertura != null && cobertura < 99.95) lista.push({ id: "custo", aba: "vendas", texto: `Custo cadastrado em ${Math.floor(cobertura)}% das vendas`, detalhe: cobertura > 0 ? "O que falta deixa o lucro maior do que é" : "Sem o custo não há como saber quanto sobrou", acao: "Cadastrar", destinos: ["products"] });

  const comMargem = (produtos || []).slice(0, 5).filter((p) => p.margemPct != null).sort((a, b) => a.margemPct - b.margemPct);
  if (comMargem.length > 1 && comMargem[0].margemPct < 30) lista.push({ aba: "vendas", texto: `${comMargem[0].rotulo} com margem de ${pct(comMargem[0].margemPct)}`, detalhe: "A menor entre os produtos de maior faturamento", acao: "Ver", destinos: ["products"] });

  if (semDespesas) lista.push({ aba: "financeiro", texto: "Nenhuma despesa paga no período", detalhe: "Fora impostos e insumos. Pode ter sobrado menos", acao: "Lançar", destinos: ["lancamentos"] });
  return [...lista.filter((a) => a.urgente), ...lista.filter((a) => !a.urgente)];
}

const falhou = (x) => x.situacao === "erro" || x.situacao === "incompleto";
function falhasDeLeitura(financeiro, fiscal) {
  const lista = [];
  if (falhou(financeiro)) lista.push({ aba: "financeiro", texto: "O financeiro não carregou", detalhe: "Contas a pagar e quanto sobrou não foram conferidos", urgente: true });
  if (falhou(fiscal)) lista.push({ aba: "fiscal", texto: "As notas não carregaram por completo", detalhe: "Rejeições e contingência não foram conferidas", urgente: true });
  return lista;
}

// ── Comparação justa ──────────────────────────────────────────
/**
 * Com o que o período pode ser comparado. Loja que ainda não vendia no primeiro dia do período anterior não tem base
 * completa: comparar daria um crescimento que não existiu. Período em andamento vai só até o mesmo dia e hora.
 */
export function baseDeComparacao({ orders, periodo, ini, fim, agora = new Date() }) {
  const janela = intervaloAnterior(periodo, ini, fim, agora);
  if (!janela) return { pedidos: [], janela: null, semHistorico: false };
  const limite = ultimoInstante(janela[0]).getTime();
  if (!orders.some((o) => o.createdAtISO && new Date(o.createdAtISO).getTime() <= limite)) return { pedidos: [], janela, semHistorico: true };
  return { pedidos: pedidosNoIntervalo(orders, janela), janela, semHistorico: false };
}

/**
 * "Sobrou" do período anterior. Lançamento só tem data: com um dia só e cortado na hora, a despesa viria inteira contra
 * parte da venda; nesse caso não há o que comparar.
 */
export function resultadoAnterior(antes, lancamentos, janelaAnterior) {
  const resultado = resultadoDoPeriodo(antes, lancamentos, janelaAnterior);
  const [a, b] = janelaAnterior;
  const umDiaCortado = chaveDia(a) === chaveDia(b) && b.getTime() < ultimoInstante(b).getTime();
  return umDiaCortado ? { ...resultado, impostos: null, despesas: null, resultado: null } : resultado;
}

// ── Montagem ──────────────────────────────────────────────────
const CARTOES_DO_FINANCEIRO = ["resultado", "despesas", "fluxo", "contas"];
const CARTOES_DO_FISCAL = ["notasDia", "notas", "cobertura"];

/**
 * @param financeiro { situacao: "ok"|"carregando"|"erro", lancamentos }
 * @param fiscal { situacao: "ok"|"carregando"|"erro"|"incompleto", notas, ambiente }
 * @param metas { situacao: "ok"|"carregando"|"erro", valores: [{ mes: "AAAA-MM", valor }] }
 */
export function montarDadosDoDashboard({
  orders = [], products = [], periodo = "30", ini = "", fim = "",
  financeiro = { situacao: "ok", lancamentos: [] }, fiscal = { situacao: "ok", notas: [], ambiente: "producao" }, agora = new Date(),
  metas = { situacao: "ok", valores: [] }, atualizadoEm = 0,
}) {
  const janela = janelaDoPeriodo({ periodo, ini, fim, orders, agora });
  const pedidos = periodo === "tudo" ? orders : pedidosNoIntervalo(orders, intervaloPeriodo(periodo, ini, fim, agora));
  const { pedidos: anteriores, janela: janelaAnterior, semHistorico } = baseDeComparacao({ orders, periodo, ini, fim, agora });
  const atual = resumoVendas(pedidos, products);
  const antes = anteriores.length ? resumoVendas(anteriores, products) : null;
  const pagos = atual.pagos.filter((o) => o.createdAtISO);
  const blocos = blocosDoPeriodo(janela);
  const avisos = {};

  const notasDoAmbiente = fiscal.situacao === "ok" ? filtrarPorAmbiente(fiscal.notas, fiscal.ambiente || "producao") : [];
  const notas = notasDoAmbiente.filter((n) => dentro(quandoDaNota(n), janela));
  // Número que a SEFAZ confirmou não ter sido usado não é nota emitida nem está aguardando envio.
  const emitidas = notas.filter((n) => n.status !== "descartado" && !naoUsada(n));

  // "Tudo" não é um período com começo: não há meta para comparar.
  const metaEntre = (a, b) => (periodo !== "tudo" && metas.situacao === "ok" ? metaDoPeriodo(metas.valores, a, b) : null);
  const meta = metaEntre(janela[0], janela[1]);
  if (periodo === "tudo") avisos.meta = "Escolha um período para comparar com a meta.";
  else if (metas.situacao === "carregando") avisos.meta = "Carregando a meta…";
  else if (metas.situacao === "erro") avisos.meta = "Não foi possível carregar a meta.";
  else if (meta == null && metas.valores.length) avisos.meta = "Há mês sem meta neste período.";

  const bruta = serieTemporal({ orders, periodo, ini, fim, agora });
  // Sem histórico completo não há linha do período anterior no gráfico.
  const comparavel = semHistorico ? { ...bruta, temAnterior: false, pontos: bruta.pontos.map((p) => ({ ...p, anterior: null, anteriorQtd: null })) } : bruta;
  const serie = pontosDaSerie(comparavel, janela, emitidas.map(quandoDaNota), (d) => (meta == null ? null : metaEntre(d, d)), periodo === "hoje" ? agora.getHours() : null);
  const notasDia = serie.chaves.map((chave, i) => {
    const doPonto = emitidas.filter((n) => chaveDe[serie.granularidade](quandoDaNota(n)) === chave);
    const nfe = doPonto.filter((n) => Number(n.modelo) === 55).length;
    return { rotulo: serie.pontos[i].rotulo, dica: serie.pontos[i].dica, nfce: doPonto.length - nfe, nfe };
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
  const informadas = vendasComConvenioInformado(orders);
  // Venda do período com título de convênio, mas sem a parte dele informada: conta inteira, e a tela avisa.
  const convenioNaoConferido = haConvenioNaoConferido(pagos, lancamentos, informadas);
  const porDocumento = resumoFiscalPeriodo(notas, [], janela);

  // A mesma conta alimenta o indicador do topo e a tabela do Financeiro. A margem não depende dos lançamentos.
  const resultado = resultadoDoPeriodo(atual, lancamentos, janela);
  const resultadoAntes = antes ? resultadoAnterior(antes, lancamentos, janelaAnterior) : null;

  const preparo = tempoDePreparo(pedidos);
  const canais = canaisComparados(pagos, antes?.pagos ?? null);
  const produtos = produtosComparados(pagos, antes?.pagos ?? null, products);
  const todosPagos = orders.filter((o) => o.paymentStatus === "paid" && !ehCancelado(o));
  const recebimentos = recebimentosDasVendas(todosPagos);
  const contas = temFin ? contasPorVencimento(lancamentos, agora, recebimentos) : null;
  const situacaoNotas = temNotas ? situacaoDasNotas(emitidas) : null;
  const cortado = ([, b]) => b.getTime() < ultimoInstante(b).getTime();
  const intervaloEmTexto = ([a, b]) => (chaveDia(a) === chaveDia(b) ? `${dd(a)}/${a.getFullYear()}` : `${dd(a)}${a.getFullYear() === b.getFullYear() ? "" : `/${a.getFullYear()}`} a ${dd(b)}/${b.getFullYear()}`);

  const comparacao = antes ? `comparado com ${periodo === "hoje" ? "ontem até esta mesma hora" : `${intervaloEmTexto(janelaAnterior)}${cortado(janelaAnterior) ? " até esta mesma hora" : ""}`}`
    : periodo === "tudo" ? "todo o histórico" : periodo === "periodo" && !ini ? "escolha a data inicial para comparar" : periodo === "hoje" && !semHistorico && pedidosNoIntervalo(orders, intervaloAnterior(periodo, ini, fim, agora, { inteiro: true })).length ? "ontem até esta hora ainda não tinha vendas" : semHistorico ? "ainda não há histórico completo para comparar" : "sem vendas no período anterior para comparar";
  const dias = diasDaJanela(janela);
  const semDespesas = temFin && !despesasPagas(lancamentos, janela).some((l) => l.categoria !== "Insumos" && l.categoria !== "Impostos");
  const hoje = chaveDia(agora);
  const emAndamento = chaveDia(janela[1]) === hoje;

  return {
    // Os dois períodos da comparação, para o quadro do topo.
    periodos: {
      agora: intervaloEmTexto(janela), duracao: dias === 1 ? "1 dia" : `${inteiro(dias)} dias`,
      antes: antes ? intervaloEmTexto(janelaAnterior) : null,
      regra: antes && cortado(janelaAnterior) ? "até esta mesma hora" : dias === 1 ? "dia inteiro" : "dias inteiros",
      motivo: `${comparacao[0].toUpperCase()}${comparacao.slice(1)}`,
    },
    graficos: graficosDoPainel({
      serie: serie.pontos, chaves: serie.chaves, granularidade: serie.granularidade, emAndamento, agora, dias, janela, janelaAnterior,
      pagos, pagosAntes: antes ? anteriores.filter(ehPago) : null, produtos, canais, faturamento: atual.faturamento,
    }),
    // Em "Hoje" o próprio número grande já é o de hoje.
    vendidoHoje: periodo === "hoje" ? null : resumoVendas(orders.filter((o) => o.createdAtISO && chaveDia(o.createdAtISO) === hoje), products).faturamento,
    contasDaSemana: contasDaSemana(contas, agora),
    sobrouIncompleto: semDespesas || (atual.cobertura != null && atual.cobertura < 99.95),
    atualizado: atualizadoEm ? `Atualizado às ${new Date(atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "",
    intervalo: intervaloEmTexto(janela),
    comparacao,
    granularidade: serie.granularidade === "mes" ? "mês" : serie.granularidade,
    avisos,
    faturamento: atual.faturamento,
    qtdPagos: atual.qtdPagos,
    indicadores: {
      faturamento: [atual.faturamento, antes?.faturamento ?? null],
      pedidos: [atual.qtdPagos, antes?.qtdPagos ?? null],
      ticket: [atual.ticket, antes?.ticket ?? null],
      margem: [resultado.margemPct, resultadoAntes?.margemPct ?? null],
      resultado: temFin ? [resultado.resultado, resultadoAntes?.resultado ?? null] : null,
      cancelamentos: [atual.pctCancelados, antes?.pctCancelados ?? null],
      cancelados: [atual.cancelados.qtd, antes?.cancelados.qtd ?? null],
    },
    cobertura: atual.cobertura,
    // "Sobrou" sem nenhuma despesa lançada parece lucro: a tela avisa ao lado do número.
    semDespesas,
    emHoje: periodo === "hoje" && !!antes,
    // Sem o financeiro ou as notas lidos, a tela não pode afirmar que nada pede atenção.
    conferindo: financeiro.situacao === "carregando" || fiscal.situacao === "carregando",
    meta,
    serie: serie.pontos,
    preparo: preparo && { ...preparo, anterior: tempoDePreparo(anteriores)?.metade ?? null },
    horas: horasMedias(pagos, diasDaJanela(janela)),
    canais,
    produtos,
    calor: calorMedio(pagos, janela),
    clientes: clientesPorBloco(orders, pagos, blocos),
    cancelamentos: cancelamentosPorMotivo(pedidos),
    pagamentos: formasDePagamento(pagos),
    resultado: temFin ? { atual: resultado, anterior: resultadoAntes } : null,
    despesas: temFin ? despesasPorCategoria(lancamentos, janela) : null,
    fluxo: temFin ? fluxoDeCaixa(pagos, todosPagos, lancamentos, blocos, informadas) : null,
    convenioNaoConferido,
    temTaxas: recebimentos.length > 0,
    contas,
    notasDia: temNotas ? notasDia : null,
    notas: situacaoNotas,
    comNota: temNotas ? { nfce: porDocumento.nfce.valor, nfe: porDocumento.nfe.valor, total: atual.faturamento } : null,
    alertas: [...falhasDeLeitura(financeiro, fiscal), ...pontosDeAtencao({ contas, notas: situacaoNotas, canais, produtos, cobertura: atual.cobertura, compararCanais: !!antes && periodo !== "hoje", cancelados: [atual.cancelados.qtd, antes?.cancelados.qtd ?? null], repor: products.filter(abaixoDoMinimo), semDespesas: semDespesas && atual.faturamento > 0 })],
  };
}
