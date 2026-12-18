import { formatCurrency } from "./formatCurrency.js";

// Número do WhatsApp só com dígitos e com o 55 do Brasil na frente (máximo de
// 13 dígitos). Sem nenhum dígito, devolve texto vazio.
export function normalizarNumeroWhatsApp(numero) {
  const digitos = String(numero || "").replace(/\D/g, "");
  if (!digitos) return "";
  const comPais = digitos.startsWith("55") ? digitos : `55${digitos}`;
  return comPais.slice(0, 13);
}

export function numeroWhatsAppValido(numero) {
  return /^55\d{10,11}$/.test(normalizarNumeroWhatsApp(numero));
}

// Linhas de detalhe de um item: remoções, adicionais, opções e observação.
function detalhesDoItem(item) {
  const linhas = [];
  if (item.removedIngredients?.length) linhas.push(`Sem: ${item.removedIngredients.join(", ")}`);
  if (item.extraIngredients?.length) linhas.push(`Adicionais: ${item.extraIngredients.join(", ")}`);
  if (item.selectedOptions?.length) {
    const nomes = item.selectedOptions.map((opcao) => opcao.nome || opcao.name || opcao.label || opcao);
    linhas.push(`Opções: ${nomes.join(", ")}`);
  }
  if (item.observation) linhas.push(`Obs.: ${item.observation}`);
  return linhas;
}

export function montarMensagemPedidoWhatsApp({
  pedido,
  pedidoId,
  total,
  taxaEntrega = 0,
  formaPagamento,
  momentoPagamento,
  introducao,
}) {
  const saudacao = introducao?.trim()
    || `Olá! Fiz um pedido pelo cardápio digital da ${pedido.lojaNome || "loja"}.`;
  const modalidade = String(pedido.table || "Pedido externo").replace(/^Externo\s*·\s*/i, "");

  const mensagem = [
    saudacao,
    "",
    `*PEDIDO ${pedidoId || pedido.id || ""}*`,
    `Cliente: ${pedido.customer || "Cliente"}`,
    `WhatsApp do cliente: ${pedido.clienteTelefone || "Não informado"}`,
    `Modalidade: ${modalidade}`,
  ];
  if (pedido.enderecoEntrega) mensagem.push(`Endereço de entrega: ${pedido.enderecoEntrega}`);
  mensagem.push("", "*ITENS*");

  for (const item of pedido.items || []) {
    const subtotal = (Number(item.price) || 0) * (Number(item.quantity) || 0);
    mensagem.push(`${item.quantity}x ${item.name} — ${formatCurrency(subtotal)}`);
    for (const detalhe of detalhesDoItem(item)) mensagem.push(`  ${detalhe}`);
  }

  const observacao = String(
    pedido.observation || pedido.items?.find((item) => item.orderObservation)?.orderObservation || "",
  ).trim();
  if (observacao) mensagem.push("", "*OBSERVAÇÃO DO PEDIDO*", observacao);

  // A taxa de entrega (migration 291) já está no total; a linha só mostra de
  // onde veio a diferença.
  mensagem.push("");
  if (Number(taxaEntrega) > 0) mensagem.push(`Taxa de entrega: ${formatCurrency(Number(taxaEntrega))}`);
  mensagem.push(`*Total: ${formatCurrency(Number(total) || 0)}*`);
  if (formaPagamento) {
    mensagem.push(`Pagamento: ${formaPagamento}${momentoPagamento ? ` — ${momentoPagamento}` : ""}`);
  }
  mensagem.push("", "Aguardo a confirmação e as orientações para dar continuidade ao atendimento.");
  return mensagem.join("\n");
}

export function criarUrlPedidoWhatsApp(numero, dados) {
  const destino = normalizarNumeroWhatsApp(numero);
  if (!numeroWhatsAppValido(destino)) return "";
  return `https://wa.me/${destino}?text=${encodeURIComponent(montarMensagemPedidoWhatsApp(dados))}`;
}
