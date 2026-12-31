/** Contas a pagar e a receber: vencimento, filtro de período, totais e a planilha exportada. */
import { convenioRecebido, diaDoDinheiro, haConvenioNaoConferido, jaEhVenda, recebidoNaVenda, recebimentosDasVendas, vendasComConvenioInformado } from "./financeiro.js";
import { diasAte, hojeISO } from "./periodos.js";
import { textoDaSerie } from "./serieDeContas.js";

const soma = (lista) => lista.reduce((s, l) => s + (Number(l.valor) || 0), 0);
const dataBR = (dia) => (dia ? dia.split("-").reverse().join("/") : "");

/** Períodos das telas de contas: as contas vencem para a frente, então o mês vai até o fim e há o próximo mês. */
export const PERIODOS_DAS_CONTAS = Object.freeze([
  { id: "30", rotulo: "30 dias" },
  { id: "mes", rotulo: "Este mês" },
  { id: "proximo", rotulo: "Próximo mês" },
  { id: "periodo", rotulo: "Datas" },
]);

/** [de, até] em AAAA-MM-DD; `null` deixa o lado aberto. */
export function intervaloDasContas(periodo, ini = "", fim = "", agora = new Date()) {
  const mes = (n) => [hojeISO(new Date(agora.getFullYear(), agora.getMonth() + n, 1)), hojeISO(new Date(agora.getFullYear(), agora.getMonth() + n + 1, 0))];
  if (periodo === "mes") return mes(0);
  if (periodo === "proximo") return mes(1);
  if (periodo === "periodo") return [ini || null, fim || null];
  return [null, null];
}

export const noIntervalo = (dia, [de, ate]) => (!de && !ate) || (!!dia && (!de || dia >= de) && (!ate || dia <= ate));

/**
 * Filtro das telas de contas. "30 dias" é o que há para resolver agora, e é como elas abrem: a conta em
 * aberto já vencida, a sem vencimento e a que vence até daqui a 30 dias; a paga, pelos últimos 30 dias.
 */
export function contaNoPeriodo(l, periodo, ini = "", fim = "", agora = new Date()) {
  if (periodo === "30") {
    const dia = (n) => hojeISO(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + n));
    if (l.status === "pendente") return !l.vencimento || l.vencimento <= dia(30);
    return noIntervalo(diaNaLista(l, true), [dia(-29), dia(0)]);
  }
  return noIntervalo(diaNaLista(l, true), intervaloDasContas(periodo, ini, fim, agora));
}

/** Dias até o vencimento; `null` sem data de vencimento. Conta sem vencimento não fica vencida. */
export const diasParaVencer = (l, agora = new Date()) => (l.vencimento ? diasAte(l.vencimento, agora) : null);

/**
 * Venda em convênio já fechada vence na data do lote, que é a cobrada da empresa. `vencimentos`: Map de id do lote
 * para a data. Lote desconhecido ou sem data mantém o vencimento da própria venda.
 */
export const comVencimentoDoLote = (lancamentos, vencimentos) => lancamentos.map((l) => (
  l.status === "pendente" && vencimentos.get(l.fechamentoConvenioId) ? { ...l, vencimento: vencimentos.get(l.fechamentoConvenioId) } : l));

/** O que entra em Contas a Pagar ("despesa") e a Receber ("receita"): lançamento de nota fiscal repete a venda e fica fora. */
export const ehConta = (l, tipo) => !l.documentoFiscalId && l.tipo === tipo;

const FAIXAS = [
  ["vencidas", "Vencidas", (d) => d < 0],
  ["semana", "Vencem em até 7 dias", (d) => d <= 7],
  ["depois", "Vencem depois de 7 dias", () => true],
];
export const faixaDaConta = (l, agora = new Date()) => {
  const dias = diasParaVencer(l, agora);
  return dias == null ? "sem" : FAIXAS.find(([, , cabe]) => cabe(dias))[0];
};

/** Contas pendentes separadas por vencimento, cada grupo com o total e na ordem em que vencem. */
export function gruposPorVencimento(contas, agora = new Date()) {
  const emOrdem = [...contas].sort((a, b) => (a.vencimento || "9999").localeCompare(b.vencimento || "9999") || String(a.data).localeCompare(String(b.data)));
  return [...FAIXAS, ["sem", "Sem data de vencimento"]]
    .map(([id, rotulo]) => ({ id, rotulo, linhas: emOrdem.filter((l) => faixaDaConta(l, agora) === id) }))
    .filter((g) => g.linhas.length)
    .map((g) => ({ ...g, total: soma(g.linhas) }));
}

/** Os cartões de Contas a Pagar e a Receber. Não dependem do período escolhido na lista. */
export function resumoDasContas(contas, agora = new Date()) {
  const abertas = contas.filter((l) => l.status === "pendente");
  const daFaixa = (id) => { const lista = abertas.filter((l) => faixaDaConta(l, agora) === id); return { qtd: lista.length, valor: soma(lista) }; };
  const mes = hojeISO(agora).slice(0, 7);
  const pagasNoMes = contas.filter((l) => l.status === "pago" && String(diaDoDinheiro(l) || "").startsWith(mes));
  return {
    vencidas: daFaixa("vencidas"),
    semana: daFaixa("semana"),
    hoje: soma(abertas.filter((l) => diasParaVencer(l, agora) === 0)),
    abertas: { qtd: abertas.length, valor: soma(abertas) },
    pagasNoMes: { qtd: pagasNoMes.length, valor: soma(pagasNoMes) },
  };
}

/** "Venceu há 3 dias", "Vence hoje", "Vence em 5 dias". Vazio para conta paga, cancelada ou sem vencimento. */
export function textoDoVencimento(l, agora = new Date()) {
  const dias = l.status === "pendente" ? diasParaVencer(l, agora) : null;
  if (dias == null) return "";
  if (dias === 0) return "Vence hoje";
  if (dias === 1) return "Vence amanhã";
  if (dias === -1) return "Venceu ontem";
  return dias < 0 ? `Venceu há ${-dias} dias` : `Vence em ${dias} dias`;
}

/** O dia que vale no filtro: conta paga, o do pagamento; pendente, o vencimento (nas telas de contas) ou a data do lançamento. */
export const diaNaLista = (l, porVencimento = false) => (l.status === "pago" ? diaDoDinheiro(l) : porVencimento ? l.vencimento || null : l.data);

/**
 * Dinheiro que entrou e saiu no período, pela mesma conta do quadro "Entradas e saídas" do Dashboard:
 * venda em convênio entra só quando a empresa paga, e lançamento de nota fiscal não repete a venda.
 * Em "Tudo", o Dashboard começa na primeira venda; aqui entra também o que foi pago antes dela.
 */
export function movimentoDoPeriodo(pagos, lancamentos, [inicio, fim] = [null, null], agora = new Date()) {
  const dentro = (d) => (!inicio || d >= inicio) && (!fim || d <= fim);
  const pagosNoDia = lancamentos.filter((l) => l.status === "pago" && !l.documentoFiscalId && dentro(new Date(`${diaDoDinheiro(l)}T00:00:00`)));
  const informadas = vendasComConvenioInformado(pagos);
  const doPeriodo = pagos.filter((o) => (!inicio && !fim) || dentro(new Date(o.createdAtISO)));
  const vendas = doPeriodo.reduce((s, o) => s + recebidoNaVenda(o), 0);
  // Cartão conta no dia em que cai, já sem a taxa; o que cai depois de hoje ainda não entrou.
  const cartao = recebimentosDasVendas(pagos).filter((r) => r.dia <= hojeISO(agora) && dentro(new Date(`${r.dia}T00:00:00`))).reduce((s, r) => s + r.liquido, 0);
  const convenio = soma(pagosNoDia.filter((l) => convenioRecebido(l, informadas)));
  const outras = soma(pagosNoDia.filter((l) => l.tipo === "receita" && !jaEhVenda(l)));
  const despesas = soma(pagosNoDia.filter((l) => l.tipo === "despesa"));
  return { vendas, cartao, convenio, outras, despesas, sobra: vendas + cartao + convenio + outras - despesas, convenioNaoConferido: haConvenioNaoConferido(doPeriodo, lancamentos.filter((l) => l.status !== "cancelado"), informadas) };
}

const SITUACAO = { pendente: "Pendente", pago: "Pago", cancelado: "Cancelado" };
const CABECALHO = ["Data", "Descrição", "Tipo", "Categoria", "Valor", "Situação", "Forma", "Vencimento", "Pagamento", "Motivo do cancelamento", "Repetição"];

/**
 * Cabeçalho e linhas para `baixarCsv`, que cuida de vírgula decimal, aspas, ponto e vírgula e fórmulas.
 * `fornecedores`: { nomeDe(l), compras }, para as duas colunas da migration 407; sem ele, a planilha sai como antes.
 */
export function planilhaDosLancamentos(lista, fornecedores = null) {
  const daCompra = (l) => (!fornecedores ? [] : l.tipo !== "despesa" ? ["", ""] : [fornecedores.nomeDe(l) || "Sem fornecedor", dataBR(fornecedores.compras[l.serieId])]);
  return [fornecedores ? [...CABECALHO, "Fornecedor", "Data da compra"] : CABECALHO, lista.map((l) => [
    dataBR(l.data), l.descricao, l.tipo === "receita" ? "Receita" : "Despesa", l.categoria || "", Math.round((Number(l.valor) || 0) * 100) / 100,
    SITUACAO[l.status] || l.status, l.formaPagamento || "", dataBR(l.vencimento), dataBR(l.dataPagamento), l.motivoCancelamento || "", textoDaSerie(l), ...daCompra(l),
  ])];
}
