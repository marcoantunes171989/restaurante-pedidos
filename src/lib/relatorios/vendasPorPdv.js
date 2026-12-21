/**
 * Relatório "Vendas por PDV" (migration 361: cada pedido guarda o PDV da venda em `pdvId`).
 *
 * Função pura sobre os pedidos já filtrados pelo período — sem consulta, sem estado.
 * Vendas = pedidos pagos e não cancelados (mesma regra `ehPago` dos outros relatórios); valor = total cobrado.
 * Pedido sem PDV (anterior à migration 361 ou de loja que ainda não definiu o controle do caixa) entra em "Sem PDV".
 * Um PDV cadastrado sem nenhuma venda no período continua na lista, com zeros (dá para ver quem não vendeu).
 */
import { ehCancelado, ehPago, totalPedido } from "./analiseVendas.js";

export const SEM_PDV = "sem-pdv";

const centavos = (v) => Math.round(v * 100) / 100;
const semPdv = (o) => o?.pdvId == null;

function linhaVazia(id, rotulo, extras = {}) {
  return { id, rotulo, pedidos: 0, valor: 0, ticket: null, pctValor: 0, pctPedidos: 0, cancelados: 0, abertos: 0, formas: [], ...extras };
}

/** Formas de pagamento de um conjunto de pedidos pagos, da maior para a menor. */
function formasDe(pagos) {
  const mapa = new Map();
  pagos.forEach((o) => {
    const forma = o.pagamentoForma || "Não informado";
    const cur = mapa.get(forma) || { forma, pedidos: 0, valor: 0 };
    cur.pedidos += 1;
    cur.valor = centavos(cur.valor + totalPedido(o));
    mapa.set(forma, cur);
  });
  return [...mapa.values()].sort((a, b) => b.valor - a.valor);
}

/**
 * @param {object[]} pedidos pedidos do período (todos os status)
 * @param {object[]} pdvs PDVs cadastrados da loja ({ id, codigo, nome, ativo })
 */
export function vendasPorPdv(pedidos = [], pdvs = []) {
  const lista = pedidos || [];
  const rotuloDe = (p) => `${p.codigo} · ${p.nome}${p.ativo === false ? " (inativo)" : ""}`;

  const linhas = (pdvs || []).map((p) => linhaVazia(p.id, rotuloDe(p), { codigo: p.codigo, ativo: p.ativo !== false }));
  const porId = new Map(linhas.map((l) => [String(l.id), l]));

  // PDV que aparece nos pedidos mas não está mais na lista (ex.: excluído): não perde a venda.
  const grupos = new Map();
  lista.forEach((o) => {
    const chave = semPdv(o) ? SEM_PDV : String(o.pdvId);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(o);
    if (chave !== SEM_PDV && !porId.has(chave)) {
      const l = linhaVazia(o.pdvId, `PDV ${o.pdvId}`);
      porId.set(chave, l);
      linhas.push(l);
    }
  });
  const sem = linhaVazia(SEM_PDV, "Sem PDV");

  const todosPagos = lista.filter(ehPago);
  const totalValor = centavos(todosPagos.reduce((s, o) => s + totalPedido(o), 0));
  const totalPedidos = todosPagos.length;

  const preencher = (linha, doGrupo) => {
    const pagos = doGrupo.filter(ehPago);
    linha.pedidos = pagos.length;
    linha.valor = centavos(pagos.reduce((s, o) => s + totalPedido(o), 0));
    linha.ticket = pagos.length ? centavos(linha.valor / pagos.length) : null;
    linha.pctValor = totalValor > 0 ? (linha.valor / totalValor) * 100 : 0;
    linha.pctPedidos = totalPedidos > 0 ? (pagos.length / totalPedidos) * 100 : 0;
    linha.cancelados = doGrupo.filter(ehCancelado).length;
    linha.abertos = doGrupo.length - pagos.length - linha.cancelados;
    linha.formas = formasDe(pagos);
    return linha;
  };

  linhas.forEach((l) => preencher(l, grupos.get(String(l.id)) || []));
  preencher(sem, grupos.get(SEM_PDV) || []);

  // Maior faturamento primeiro; empate por código. "Sem PDV" só aparece se houver pedido nele.
  linhas.sort((a, b) => b.valor - a.valor || String(a.rotulo).localeCompare(String(b.rotulo), "pt-BR", { numeric: true }));
  const temSemPdv = (grupos.get(SEM_PDV) || []).length > 0;
  const todas = temSemPdv ? [...linhas, sem] : linhas;

  const comVenda = linhas.filter((l) => l.pedidos > 0);
  return {
    linhas: todas,
    totalPedidos,
    totalValor,
    ticket: totalPedidos ? centavos(totalValor / totalPedidos) : null,
    cancelados: lista.filter(ehCancelado).length,
    pdvsComVenda: comVenda.length,
    maior: comVenda[0] || null,
    semPdvPedidos: sem.pedidos,
    semPdvValor: sem.valor,
  };
}
