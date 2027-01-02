// ════════════════════════════════════════════════════════════
//  Nota em cada venda (Etapa E8, parte 1) — monta os dados do XML NO
//  SERVIDOR a partir da venda que o caixa reservou (rascunho.venda).
//
//  Confiável (vem do banco, não do navegador): emitente e CNPJ da loja,
//  número/série/ambiente da reserva, pedidos pagos e seus itens.
//  O servidor confere a venda contra os pedidos antes de montar:
//   - pedidos da reserva = pedidos da venda, todos da loja e PAGOS;
//   - soma dos itens dos pedidos = valor dos produtos da venda (gorjeta em item próprio à parte, até 10%);
//   - valor da nota = valor reservado.
//  Grava os dados uma vez (migration 184) — reenvios usam a mesma chave.
// ════════════════════════════════════════════════════════════

import { dadosNFeDaVenda } from "../../src/lib/fiscal/nfeDaVenda.js";
import { centavosDoItem } from "../../src/lib/valorDoItem.js";
import { tabelaIbpt } from "./ibptTabela.js";
import { tetoDaGorjeta } from "../../src/lib/fiscal/gorjeta.js";
import { resolverFiscalProduto, pendenciasFiscais } from "../../src/lib/fiscalService.js";

const CANCELADOS = new Set(["cancelado", "cancelled", "canceled"]);
const centavos = (v) => Math.round((Number(v) || 0) * 100);

/** Soma (centavos) dos itens válidos dos pedidos, como montarVendaFiscal calcula. */
export function somaItensPedidos(pedidos = []) {
  let total = 0;
  for (const p of pedidos) {
    if (CANCELADOS.has(String(p?.status ?? "").toLowerCase())) continue;
    for (const it of Array.isArray(p?.itens) ? p.itens : []) {
      const q = Number(it?.quantity ?? it?.quantidade ?? 0);
      if (!(q > 0)) continue;
      total += centavosDoItem(centavos(it?.price ?? it?.valorUnitario) / 100, q);
    }
  }
  return total;
}

/** Confere a venda do rascunho contra o documento reservado e os pedidos do banco. */
export function conferirVenda(doc, venda, pedidos, { permissivo = false } = {}) {
  if ((!venda?.apto && !permissivo) || !Array.isArray(venda.itens) || !venda.totais) return "VENDA_INVALIDA";
  const idsDoc = [...(doc.pedidos_ids || [])].map(String).sort();
  const idsVenda = [...(venda.pedidosIds || [])].map(String).sort();
  if (!idsDoc.length || idsDoc.join(",") !== idsVenda.join(",")) return "VENDA_DIVERGENTE";
  if (!Array.isArray(pedidos) || pedidos.length !== idsDoc.length) return "VENDA_DIVERGENTE";
  for (const p of pedidos) {
    if (Number(p.loja_id) !== Number(doc.loja_id)) return "VENDA_DIVERGENTE";
    if (CANCELADOS.has(String(p.status ?? "").toLowerCase())) continue;
    if (p.status_pagamento !== "pago") return "VENDA_NAO_PAGA";
  }
  const somar = (itens) => itens.reduce((s, it) => s + centavos(it.valorBruto), 0);
  const gorjetas = venda.itens.filter((it) => it.gorjeta);
  const somaProdutos = somar(venda.itens.filter((it) => !it.gorjeta));
  const somaGorjeta = somar(gorjetas);
  if (somaItensPedidos(pedidos) !== somaProdutos || centavos(venda.totais.vProd) !== somaProdutos + somaGorjeta) return "VENDA_DIVERGENTE";
  // A gorjeta não está nos pedidos: um item só e nunca acima de 10% dos produtos (o excedente é tributado em outras despesas).
  if (gorjetas.length > 1 || somaGorjeta > tetoDaGorjeta(somaProdutos, pedidos.length)) return "VENDA_DIVERGENTE";
  if (centavos(venda.totais.vNF) !== centavos(doc.valor_total)) return "VENDA_DIVERGENTE";
  return null;
}

/**
 * Troca o fiscal de cada item (NCM, CFOP, CEST, CST/CSOSN, alíquotas) pelo do cadastro lido do BANCO: o que veio do navegador pode
 * estar desatualizado ou adulterado. Valores, quantidades e pagamentos não mudam. Sem o cadastro (migration 385 não aplicada)
 * ou para produto já excluído, mantém o que veio na venda.
 */
export function vendaComFiscalDoBanco(venda, cadastro) {
  if (!cadastro || !Array.isArray(cadastro.produtos)) return venda;
  const porId = new Map(cadastro.produtos.map((p) => [String(p.id), p]));
  const itens = venda.itens.map((it) => {
    if (it.gorjeta) return it;
    const produto = porId.get(String(it.produtoId));
    if (!produto) return it;
    const fiscal = resolverFiscalProduto(produto, cadastro.ctx || {});
    return { ...it, fiscal, pendencias: pendenciasFiscais(fiscal) };
  });
  return { ...venda, itens, apto: venda.apto && itens.every((it) => !it.pendencias?.length) };
}

/**
 * Devolve os dados gravados da nota, montando-os na primeira vez.
 * @returns {Promise<{ dados?: object, code?: string, detalhe?: string }>}
 */
export async function dadosDaNota(doc, deps, agora = new Date(), { permissivo = false } = {}) {
  const gravados = doc.rascunho?.dados;
  if (gravados?.ide) return { dados: gravados };
  let venda = doc.rascunho?.venda;
  if (!venda) return { code: "SEM_DADOS_NOTA" };
  if (doc.status !== "reservado") return { code: "STATUS_NAO_PERMITE" };

  const pedidos = await deps.pedidosDaNota(doc.id);
  const divergencia = conferirVenda(doc, venda, pedidos, { permissivo });
  if (divergencia) return { code: divergencia };
  venda = vendaComFiscalDoBanco(venda, deps.cadastroFiscal ? await deps.cadastroFiscal(doc.id) : null);

  const emitente = await deps.emitente(doc.loja_id);
  if (!emitente?.cnpj) return { code: "SEM_EMITENTE" };
  // NFC-e de entrega a domicílio: marcada pelo caixa; vale só se a loja ligou (parâmetro lido do banco, migration 206).
  const entrega = doc.rascunho?.entrega === true;
  const r = dadosNFeDaVenda({
    venda, emitente: emitente.dados, documento: emitente.cnpj, modelo: Number(doc.modelo), serie: Number(doc.serie),
    numero: Number(doc.numero), ambiente: doc.ambiente, dhEmi: agora.toISOString(),
    cpfConsumidor: doc.rascunho?.cpf || "",
    // NF-e (55) e entrega: destinatário completo digitado no caixa (E8 parte 3).
    destinatario: doc.rascunho?.dest || null,
    entrega,
    entregaNfce: entrega && deps.entregaNfce ? await deps.entregaNfce(doc.loja_id) : null,
    entregaOpcoes: entrega ? doc.rascunho?.entregaOpcoes || null : null,
    // Convênio (migration 258): referência das vendas consolidadas nesta nota, preenchida pelo caixa ao emitir.
    infCpl: doc.rascunho?.infCpl || "",
    // Tributos aproximados (Lei 12.741): alíquotas da loja pela API do IBPT ou, na falta, a tabela do estado.
    ibpt: await (deps.tabelaIbpt || tabelaIbpt)(emitente.dados?.uf, { lojaId: doc.loja_id, ncms: venda.itens.filter((it) => !it.gorjeta).map((it) => it.fiscal?.ncm) }),
    // IBS/CBS do Simples: parâmetros da loja lidos do banco (migration 205); sem a função no banco, fica desligado.
    ibsCbsSn: deps.ibsCbsSn ? await deps.ibsCbsSn(doc.loja_id) : null,
    permissivo,
  });
  if (!r.ok) return { code: "XML_INVALIDO", detalhe: String(r.erro || "").slice(0, 200) };
  const g = await deps.salvarDados({ documentoId: doc.id, chave: r.chave, dados: r.dados });
  if (!g?.ok) return { code: g?.code || "DADOS_DIVERGENTES" };
  return { dados: g.dados };
}
