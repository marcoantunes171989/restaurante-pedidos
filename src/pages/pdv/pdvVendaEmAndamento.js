// O caixa tem algo que se perderia num recarregamento? Usado para só atualizar a versão do sistema
// sozinho quando for seguro (ver lib/atualizacaoAutomatica.js). Na dúvida, responde "tem" (true).
//
// Itens lançados numa conta já estão salvos no banco; o que vive só nesta tela é: pagamentos parciais
// recebidos, cupom/desconto/acréscimo da conta, o passo de pagamento, o que está digitado e as janelas
// abertas (incluir produto/pesagem, sangria, fechamento, autorização, emissão da nota…).

const temAlgo = (v) => {
  if (v == null || v === false || v === "") return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "string") return v.trim() !== "";
  if (typeof v === "object") return Object.values(v).some(temAlgo);
  return !!v;
};

/** Lista os motivos que impedem atualizar agora (vazia = pode atualizar). */
export function motivosVendaEmAndamento(e = {}) {
  const m = [];
  if (e.processando || e.acaoProcessando || e.cupomProcessando || e.autorizacaoProcessando) m.push("processando");
  if (e.emissaoFiscalModal) m.push("emissao_nota");
  if (e.sucesso) m.push("venda_concluida_na_tela");
  if (temAlgo(e.pagamentosPorConta)) m.push("pagamento_parcial");
  if (temAlgo(e.cupomPorConta)) m.push("cupom");
  if (temAlgo(e.ajustePorConta)) m.push("ajuste");
  if ((e.passo || 0) > 0) m.push("passo_pagamento");
  if (e.formaSelecionada || temAlgo(e.bufferEntrada)) m.push("valor_digitado");
  if (temAlgo(e.busca) || temAlgo(e.comandaNovaVenda)) m.push("texto_digitado");
  if (e.modal || e.ajusteModal || e.excluirPendente || e.autorizacaoPendente || e.sangriaModal || e.fechamentoModal
    || e.fitaFechamentoModal || e.paletaAberta || e.configPdvAberta || e.ajudaAberta) m.push("janela_aberta");
  if (e.deliveryMultiAtivo || temAlgo(e.deliveryIdsSel)) m.push("delivery_multiplo");
  if (e.campoComTexto) m.push("campo_com_texto");
  if (e.janelaNaTela) m.push("janela_na_tela");
  if (e.notaEmitindo) m.push("emissao_nota");
  return m;
}

export const vendaEmAndamento = (e) => motivosVendaEmAndamento(e).length > 0;

/** Algum campo de digitação desta página está focado e com texto? (rede de segurança para janelas não listadas) */
export function campoFocadoComTexto(doc = typeof document !== "undefined" ? document : null) {
  const el = doc?.activeElement;
  if (!el || typeof el.matches !== "function") return false;
  if (el.matches("textarea, input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio])")) return String(el.value || "").trim() !== "";
  return !!el.isContentEditable;
}

/** Há alguma janela (modal) aberta na tela? Rede de segurança: pagamento, confirmação, pesagem… */
export function janelaAbertaNaTela(doc = typeof document !== "undefined" ? document : null) {
  try { return !!doc?.querySelector?.('[role="dialog"], [aria-modal="true"], dialog[open]'); } catch { return false; }
}
