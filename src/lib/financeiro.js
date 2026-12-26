import { ehTituloDeConvenio } from "./convenioControle.js";
import { porFormaPagamento, resumoVendas, totalPedido } from "./relatorios/analiseVendas.js";

/** Categorias oferecidas no Financeiro. "Insumos" e "Impostos" têm conta própria no resultado (Dashboard e Análise Gerencial). */
export const CATEGORIAS = Object.freeze({
  receita: ["Vendas", "Serviços", "Gorjetas", "Outros"],
  despesa: ["Insumos", "Aluguel", "Salários", "Energia", "Água", "Internet", "Marketing", "Manutenção", "Tarifas bancárias", "Impostos", "Outros"],
});
const semVariacao = (texto) => String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}\s/&+-]/gu, "").replace(/\s+/g, " ").trim()
  .split(" ").map((p) => p.replace(/s$/, "")).join(" ");
const POR_GRAFIA = new Map([...CATEGORIAS.receita, ...CATEGORIAS.despesa].map((c) => [semVariacao(c), c]));
/** O nome da lista para a mesma categoria escrita de outro jeito ("insumo ", "AGUA"). Categoria própria da loja fica como está. */
export const categoriaPadrao = (texto) => POR_GRAFIA.get(semVariacao(texto)) || String(texto || "").replace(/\s+/g, " ").trim();

/** Dia em que o lançamento pago conta: o do pagamento. Conta paga antes da migration 391 não o tem e fica na data do lançamento. */
export const diaDoDinheiro = (l) => l.dataPagamento || l.data;

/**
 * Pagamentos cuja parte em convênio o banco informou (migration 391). Só o título de uma dessas vendas soma quando é
 * recebido: nas outras (banco antigo, leitura que falhou, venda de mais de 400 dias) a venda já contou inteira.
 */
export const vendasComConvenioInformado = (pedidos = []) => new Set(
  pedidos.filter((o) => o.cobrado?.convenio != null && o.cobrado.pagamentoId != null).map((o) => String(o.cobrado.pagamentoId)),
);

/** Dinheiro que entrou na hora da venda: o total cobrado, menos a parte em convênio, que entra quando o fechamento é pago. */
export const recebidoNaVenda = (o) => totalPedido(o) - (Number(o.cobrado?.convenio) || 0);

/** Título de convênio já pago pela empresa conveniada, de uma venda em que o convênio ficou fora do dinheiro do dia. */
export const convenioRecebido = (l, informadas) => l.tipo === "receita" && l.status === "pago" && !l.documentoFiscalId
  && ehTituloDeConvenio(l) && informadas.has(String(l.pagamentoId));

/** Dia aceito na baixa: até hoje e no máximo 5 anos atrás (a mesma regra do banco; pega ano digitado pela metade). */
export function diaDePagamentoValido(dia, hoje) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia || "")) return false;
  return dia <= hoje && dia >= `${Number(hoje.slice(0, 4)) - 5}${hoje.slice(4)}`;
}

/**
 * Resumo dos lançamentos financeiros (tab_lancamentos, ver lib/supabase.js).
 * Mesma regra de "ativos" usada na tela de Lançamentos: ignora cancelados e
 * lançamentos gerados por nota fiscal (já contam como venda em outro lugar).
 */
export function resumoFinanceiro(lancamentos = [], { desde = null, ate = null } = {}) {
  const ativos = (lancamentos || []).filter((l) => l.status !== "cancelado" && !l.documentoFiscalId);
  const noPeriodo = (l) => {
    if (!desde && !ate) return true;
    const dia = l.status === "pago" ? diaDoDinheiro(l) : l.data;
    if (!dia) return false;
    const d = new Date(`${dia}T00:00:00`);
    return (!desde || d >= desde) && (!ate || d <= ate);
  };
  const somaDe = (tipo, status, comPeriodo = false) => ativos
    .filter((l) => l.tipo === tipo && l.status === status && (!comPeriodo || noPeriodo(l)))
    .reduce((s, l) => s + (Number(l.valor) || 0), 0);
  return {
    aReceber: somaDe("receita", "pendente"),
    aPagar: somaDe("despesa", "pendente"),
    receitasPagasPeriodo: somaDe("receita", "pago", true),
    despesasPagasPeriodo: somaDe("despesa", "pago", true),
  };
}

/**
 * Vendas dos pedidos, pela mesma conta do Dashboard: só pedido pago e não cancelado, pelo valor cobrado
 * (com taxa de serviço, entrega e acréscimo, menos descontos). "Em aberto" é o que ainda falta receber.
 */
export function vendasDosPedidos(pedidos = []) {
  const { pagos, faturamento: receita, ticket, emAberto, aguardando } = resumoVendas(pedidos);
  return {
    pagos,
    receita,
    ticket: ticket ?? 0,
    qtdEmAberto: emAberto.qtd + aguardando.qtd,
    emAberto: emAberto.valor + aguardando.valor,
    emConvenio: pagos.reduce((s, o) => s + (Number(o.cobrado?.convenio) || 0), 0),
    formas: porFormaPagamento(pagos).map((f) => ({ nome: f.rotulo, valor: f.valor })),
  };
}

/** Menor motivo aceito para cancelar um lançamento ou mudar conta já paga (a mesma regra do banco, migration 390). */
export const MOTIVO_CANCELAMENTO_MINIMO = 5;
export const letrasDoTexto = (texto) => String(texto || "").replace(/[\s\u200b-\u200f\u2060]/g, "").length; // espaço não conta
export const motivoDeCancelamentoValido = (motivo) => letrasDoTexto(motivo) >= MOTIVO_CANCELAMENTO_MINIMO;

const RECUSAS = [
  ["lancamento_motivo_da_alteracao", `Conta já paga só muda com motivo (pelo menos ${MOTIVO_CANCELAMENTO_MINIMO} letras).`],
  ["motivo_alteracao", "Falta uma atualização do banco (390) para mudar conta já paga."],
  ["lancamento_motivo_obrigatorio", `Escreva o motivo do cancelamento (pelo menos ${MOTIVO_CANCELAMENTO_MINIMO} letras).`],
  ["lancamento_ja_cancelado", "Este lançamento já foi cancelado e não muda mais. Se precisar, faça um novo."],
  ["lancamento_novo_cancelado", "Um lançamento novo não pode nascer cancelado."],
  ["lancamento_da_nota_fiscal", "Este lançamento veio de uma nota fiscal. A mudança é feita na nota."],
  ["convenio_titulo_protegido", "Este título é de convênio. A mudança é feita na tela Convênio."],
  ["lancamento_vinculo_reservado", "A empresa e o vínculo com nota ou convênio não podem ser alterados."],
  ["lancamento_valor_invalido", "Informe um valor maior que zero."],
  ["lancamento_pagamento_futuro", "A data do pagamento não pode ser depois de hoje."],
  ["lancamento_pagamento_antigo", "A data do pagamento está muito antiga. Confira o ano."],
  ["data_pagamento", "Falta uma atualização do banco (391) para guardar a data do pagamento."],
  ["motivo_cancelamento", "Falta uma atualização do banco (390) para cancelar lançamentos."],
  ["row-level security", "Seu usuário não tem permissão para mexer no Financeiro."],
  ["permission denied", "Seu usuário não tem permissão para mexer no Financeiro."],
];

/** Por que o banco recusou, em português; sem motivo conhecido, `padrao`. */
export function motivoDaRecusa(erro, padrao) {
  // Nenhuma linha devolvida: o usuário não alcança o lançamento, ou ele não existe mais.
  if (erro?.code === "PGRST116") return "Lançamento não encontrado ou sem permissão. Recarregue a página.";
  const texto = String(erro?.message || "");
  return RECUSAS.find(([codigo]) => texto.includes(codigo))?.[1] || padrao;
}
