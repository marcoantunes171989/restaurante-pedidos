import { ehTituloDeConvenio } from "./convenioControle.js";
import { chaveDia, porFormaPagamento, resumoVendas, totalPedido } from "./relatorios/analiseVendas.js";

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

/**
 * Dinheiro que entrou na hora da venda: o total cobrado, menos o que entra depois (convênio, quando o fechamento é pago; cartão e
 * outras formas com taxa ou prazo, no dia em que caem) e menos a parte paga com pontos, que não é dinheiro.
 */
export const recebidoNaVenda = (o) => {
  const c = o.cobrado;
  if (!c) return totalPedido(o);
  return Math.round((totalPedido(o) - (Number(c.convenio) || 0) - (c.pontos || 0) - (c.recebimentos || []).reduce((s, r) => s + r.valor, 0)) * 100) / 100;
};

/** O que cai em outro dia ou com taxa descontada, venda a venda: [{ forma, dia, valor, taxa, liquido }] (migration 398). */
export const recebimentosDasVendas = (pagos) => pagos.flatMap((o) => (o.cobrado?.recebimentos || []).map((r) => ({ ...r, liquido: Math.round((r.valor - r.taxa) * 100) / 100 })));

/** Quanto das vendas já feitas ainda vai cair depois de hoje, já sem a taxa. */
export function aCair(pagos, hoje, ateODia = null) {
  return recebimentosDasVendas(pagos).filter((r) => r.dia > hoje && (!ateODia || r.dia <= ateODia)).reduce((s, r) => s + r.liquido, 0);
}

/**
 * Há venda do período com título de convênio, mas sem a parte dele informada pelo banco: ela conta inteira, e a tela avisa.
 * O título pode ter o dia seguinte ao da venda, quando a conta fecha depois da meia-noite.
 */
export function haConvenioNaoConferido(pagosDoPeriodo, lancamentos, informadas) {
  const diaSeguinte = (iso) => { const d = new Date(iso); d.setDate(d.getDate() + 1); return d; };
  const dias = new Set(pagosDoPeriodo.filter((o) => o.createdAtISO && o.cobrado?.convenio == null).flatMap((o) => [chaveDia(o.createdAtISO), chaveDia(diaSeguinte(o.createdAtISO))]));
  return lancamentos.some((l) => l.empresaConvenioId && l.pagamentoId && !informadas.has(String(l.pagamentoId)) && l.data && dias.has(l.data));
}

/** Título de quebra de caixa (416): o recebimento repõe dinheiro de venda já contada. */
export const ehQuebraDeCaixa = (l) => l.tipo === "receita" && l.categoria === "Quebra de caixa";

/** Lançamento que repete uma venda já contada nos pedidos: o da nota fiscal, o título de convênio e a quebra de caixa. */
export const jaEhVenda = (l) => !!(l.documentoFiscalId || l.pagamentoId || l.empresaConvenioId || l.fechamentoConvenioId || ehQuebraDeCaixa(l));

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
  ["serie_vencimento_invalido", "Confira o vencimento: a data está vazia ou muito distante."],
  ["serie_parcelas_invalidas", "Informe de 2 a 60 parcelas."],
  ["serie_dados_invalidos", "Preencha a descrição e confira os dados da repetição."],
  ["serie_ja_criada", "Estas contas já foram criadas na tentativa anterior, com os dados de antes. Recarregue a página para ver."],
  ["serie_conta_nao_pendente", "Esta conta já foi paga ou cancelada. Recarregue a página."],
  ["serie_nao_encontrada", "Esta conta não faz parte de uma repetição. Recarregue a página."],
  ["lancamento_pagamento_futuro", "A data do pagamento não pode ser depois de hoje."],
  ["lancamento_pagamento_antigo", "A data do pagamento está muito antiga. Confira o ano."],
  ["fornecedor_nome_curto", "Escreva o nome, com pelo menos 2 letras."],
  ["fornecedor_documento_invalido", "CNPJ ou CPF inválido. Confira ou deixe vazio."],
  ["fornecedor_dados_invalidos", "Algum campo está longo demais. Confira e salve de novo."],
  ["fornecedor_repetido", 'Outro fornecedor já usa este nome ou documento: "{nome}". Nada foi alterado.'],
  ["fornecedor_alterado_por_outro", "Outra pessoa alterou este fornecedor. Nada foi salvo. Recarregue a página."],
  ["fornecedor_inativo", '"{nome}" está inativo. Reative em Fornecedores ou escolha outro.'],
  ["fornecedor_so_em_despesa", "Só despesa tem fornecedor. Confira a natureza da conta."],
  ["fornecedor_obrigatorio", "Escolha o fornecedor desta despesa. Se o campo não aparece, recarregue a página."],
  ["fornecedor_regra_invalida", "Não foi possível mudar a regra. Recarregue a página."],
  ["fornecedor_invalido", "Fornecedor não encontrado. Recarregue a página e escolha de novo."],
  ["fk_lancamento_", "Fornecedor não encontrado. Recarregue a página e escolha de novo."], // as travas da tabela (migration 407)
  ["serie_compra_vazia", "Informe a data da compra."],
  ["serie_compra_futura", "A data da compra não pode ser depois de hoje."],
  ["serie_compra_antiga", "A data da compra está muito antiga. Confira o ano."],
  ["serie_compra_so_parcelada", "Só despesa parcelada tem data da compra."],
  ["serie_motivo_da_data", `Escreva o motivo para trocar a data da compra (pelo menos ${MOTIVO_CANCELAMENTO_MINIMO} letras).`],
  ["não está liberado para a sua empresa", "Este módulo não está liberado para a sua empresa. Os registros continuam guardados."],
  ["Manutenção em andamento", "Manutenção em andamento. Tente de novo em alguns minutos."],
  ["data_pagamento", "Falta uma atualização do banco (391) para guardar a data do pagamento."],
  ["motivo_cancelamento", "Falta uma atualização do banco (390) para cancelar lançamentos."],
  ["row-level security", "Seu usuário não tem permissão para mexer no Financeiro."],
  ["forbidden", "Seu usuário não tem permissão para mexer no Financeiro."],
  ["permission denied", "Seu usuário não tem permissão para mexer no Financeiro."],
];

/** Por que o banco recusou, em português; sem motivo conhecido, `padrao`. */
export function motivoDaRecusa(erro, padrao) {
  // Nenhuma linha devolvida: o usuário não alcança o lançamento, ou ele não existe mais.
  if (erro?.code === "PGRST116") return "Lançamento não encontrado ou sem permissão. Recarregue a página.";
  const texto = String(erro?.message || "");
  const recusa = RECUSAS.find(([codigo]) => texto.includes(codigo))?.[1];
  return recusa ? recusa.replace("{nome}", () => erro.details || "Este fornecedor") : padrao; // o banco manda o nome em `details`
}
