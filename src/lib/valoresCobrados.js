// ════════════════════════════════════════════════════════════
//  Quanto cada pedido realmente custou ao cliente, para os relatórios.
//  O fechamento pelo servidor grava, em cada pagamento, os pedidos, a taxa e o total cobrado (migration 218);
//  a função app_valores_cobrados (migration 221) entrega isso ao painel. Aqui o valor de uma conta é repartido
//  entre os seus pedidos, em centavos, sem sobrar nem faltar.
// ════════════════════════════════════════════════════════════
import { emCentavos, funcaoAusente, resumoDosPedidos, taxaEntregaDoPedido } from "./parametrosCaixa";
import { cobraTaxaServico } from "./taxaServico";
import { orderTotal } from "../pages/pdv/pdvHelpers";

/** Reparte `valor` (centavos) conforme os pesos; a sobra do arredondamento fica no último com peso. */
function repartir(valor, pesos) {
  const total = pesos.reduce((s, p) => s + p, 0);
  const partes = pesos.map((p) => (total > 0 ? Math.trunc((valor * p) / total) : 0));
  let ultimo = pesos.length - 1;
  while (ultimo > 0 && !(pesos[ultimo] > 0)) ultimo -= 1;
  partes[ultimo] += valor - partes.reduce((s, p) => s + p, 0);
  return partes;
}

/**
 * Map(id do pedido → { total, taxa, entrega, convenio, pontos, recebimentos }) em reais. Conta com algum pedido não carregado fica de fora.
 * A taxa de entrega (migration 291) vai para o pedido que a tem — não entra como acréscimo nem é rateada pelos itens.
 */
export function distribuirPagamentos(composicoes, pedidos) {
  const porId = new Map((pedidos || []).map((o) => [String(o.id), o]));
  const mapa = new Map();
  for (const c of composicoes || []) {
    const doPagamento = (c?.pedidos || []).map((id) => porId.get(String(id)));
    if (!doPagamento.length || doPagamento.some((o) => !o) || !Number.isFinite(Number(c.total))) continue;
    const itens = doPagamento.map((o) => emCentavos(orderTotal(o)));
    const base = doPagamento.map((o, i) => (cobraTaxaServico(o.table) ? itens[i] : 0));
    const taxaTotal = emCentavos(c.taxaServico);
    const entregaTotal = emCentavos(c.taxaEntrega);
    const ajusteTotal = emCentavos(c.total) - itens.reduce((s, v) => s + v, 0) - taxaTotal - entregaTotal; // acréscimo − descontos
    const taxas = repartir(taxaTotal, base.some((v) => v > 0) ? base : itens);
    const pesoEntrega = doPagamento.map((o) => emCentavos(taxaEntregaDoPedido(o)));
    const entregas = entregaTotal > 0 ? repartir(entregaTotal, pesoEntrega.some((v) => v > 0) ? pesoEntrega : itens) : itens.map(() => 0);
    const ajustes = repartir(ajusteTotal, itens);
    const totais = itens.map((v, i) => v + taxas[i] + entregas[i] + ajustes[i]);
    // Parte vendida em convênio, ainda a receber (migration 391). Sem o campo, o banco ainda não informa.
    const convenios = c.convenio == null ? null : repartir(Math.min(emCentavos(c.convenio), emCentavos(c.total)), totais);
    // Pontos e formas com taxa ou prazo (migration 398): não entram no caixa no dia da venda pelo valor cheio.
    let livre = emCentavos(c.total) - (convenios || []).reduce((s, v) => s + v, 0);
    const parte = (valor) => { const v = Math.max(0, Math.min(emCentavos(valor), livre)); livre -= v; return repartir(v, totais); };
    const pontos = parte(c.pontos);
    const recebimentos = (c.recebimentos || []).map((r) => {
      const valores = parte(r.valor);
      return { forma: r.forma, dia: r.dia, valores, taxas: repartir(emCentavos(r.taxa), valores) };
    });
    doPagamento.forEach((o, i) => mapa.set(String(o.id), {
      total: totais[i] / 100, taxa: taxas[i] / 100,
      ...(entregas[i] > 0 ? { entrega: entregas[i] / 100 } : {}),
      ...(convenios ? { convenio: convenios[i] / 100, pagamentoId: c.id ?? null } : {}),
      ...(pontos[i] > 0 ? { pontos: pontos[i] / 100 } : {}),
      ...(recebimentos.some((r) => r.valores[i] > 0) ? {
        recebimentos: recebimentos.filter((r) => r.valores[i] > 0).map((r) => ({ forma: r.forma, dia: r.dia, valor: r.valores[i] / 100, taxa: r.taxas[i] / 100 })),
      } : {}),
    }));
  }
  return mapa;
}

/**
 * Anota `cobrado` nos pedidos: o valor gravado no pagamento; nos ainda não pagos, a conta com a taxa atual da empresa
 * (quando `percentualAberto` é conhecido). Venda antiga, sem valor gravado, fica como está.
 */
export function anotarCobranca(pedidos, mapa, percentualAberto = null) {
  return (pedidos || []).map((o) => {
    const gravado = mapa?.get(String(o.id));
    if (gravado) return { ...o, cobrado: gravado };
    if (o.paymentStatus === "paid" || percentualAberto === null) return o;
    const { total, taxa, entrega } = resumoDosPedidos([o], percentualAberto);
    return { ...o, cobrado: { total, taxa, ...(entrega ? { entrega } : {}) } };
  });
}

/** null = banco sem a migration 221. */
export async function buscarValoresCobrados(supabase, lojaId) {
  if (!supabase?.rpc) return null;
  const { data, error } = await supabase.rpc("app_valores_cobrados", { p_loja_id: lojaId ?? null });
  if (error) { if (funcaoAusente(error)) return null; throw error; }
  return Array.isArray(data) ? data : null;
}
