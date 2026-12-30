// ════════════════════════════════════════════════════════════
//  O custo que o produto tinha no dia da venda, para margem e lucro.
//  O banco grava o custo de cada item no fechamento (migration 225). A função app_custos_das_vendas (migration 397)
//  entrega ao painel só os itens cujo custo gravado é diferente do cadastro de hoje; nos outros, o cadastro já é o certo.
// ════════════════════════════════════════════════════════════
import { funcaoAusente } from "./parametrosCaixa";

/**
 * Custo unitário do item: o do dia da venda; `null` = não se sabe. Item vendido sem custo (`custoNaVenda` nulo) continua sem,
 * mesmo que o produto ganhe custo depois. Só a venda sem registro nenhum usa o do cadastro (`custoAtual`).
 */
export function custoDoItem(it, custoAtual) {
  if (it?.custoNaVenda !== undefined) return it.custoNaVenda > 0 ? it.custoNaVenda : null;
  return Number(custoAtual) > 0 ? Number(custoAtual) : null;
}

/** Há custo para mostrar? No cadastro de hoje ou gravado em alguma venda da lista. */
export const haCusto = (produtos, pedidos) => (produtos || []).some((p) => Number(p.cost) > 0)
  || (pedidos || []).some((o) => (o.items || []).some((it) => it.custoNaVenda > 0));

/** Anota `custoNaVenda` nos itens dos pedidos pagos. `custos`: [{ pedido, produto, custo }]. */
export function anotarCustos(pedidos, custos) {
  if (!custos?.length) return pedidos || [];
  const porPedido = new Map();
  for (const { pedido, produto, custo } of custos) {
    const id = String(pedido);
    if (!porPedido.has(id)) porPedido.set(id, new Map());
    porPedido.get(id).set(produto, custo == null ? null : Number(custo));
  }
  return (pedidos || []).map((o) => {
    const doPedido = o.paymentStatus === "paid" ? porPedido.get(String(o.id)) : null;
    if (!doPedido) return o;
    return { ...o, items: (o.items || []).map((it) => (doPedido.has(it.name) ? { ...it, custoNaVenda: doPedido.get(it.name) } : it)) };
  });
}

/** null = banco sem a migration 397. */
export async function buscarCustosDasVendas(supabase, lojaId) {
  if (!supabase?.rpc) return null;
  const { data, error } = await supabase.rpc("app_custos_das_vendas", { p_loja_id: lojaId ?? null });
  if (error) { if (funcaoAusente(error)) return null; throw error; }
  return Array.isArray(data) ? data : null;
}
