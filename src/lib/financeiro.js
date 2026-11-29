/**
 * Resumo dos lançamentos financeiros (tab_lancamentos, ver lib/supabase.js).
 * Mesma regra de "ativos" usada na tela de Lançamentos: ignora cancelados e
 * lançamentos gerados por nota fiscal (já contam como venda em outro lugar).
 */
export function resumoFinanceiro(lancamentos = [], { desde = null, ate = null } = {}) {
  const ativos = (lancamentos || []).filter((l) => l.status !== "cancelado" && !l.documentoFiscalId);
  const noPeriodo = (l) => {
    if (!desde && !ate) return true;
    if (!l.data) return false;
    const d = new Date(`${l.data}T00:00:00`);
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
