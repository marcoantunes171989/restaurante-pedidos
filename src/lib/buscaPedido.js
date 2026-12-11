// ════════════════════════════════════════════════════════════
//  Busca de pedidos — UMA regra para todas as telas que têm campo de pesquisa.
//
//  O índice de cada pedido junta tudo que a equipe pode querer digitar:
//    número (Pedido Nº, #N, senha R3), tipo/canal (externo, interno, whatsapp, delivery, retirada, mesa,
//    balcão, no local), forma e momento de pagamento (pix, cartão, dinheiro, convênio…), situação do pedido
//    (novo, preparo, pronto, entregue, cancelado) e do pagamento (pago, em aberto), cliente, telefone, mesa,
//    comanda real, itens, observações, entregador, valor, horário e dia.
//  Vários termos = todos precisam casar (em qualquer ordem). Sem acento e sem diferença de maiúsculas.
//  Número do pedido no formato "Pedido Nº 4", "#4", "4" (até 4 dígitos) ou "R5" casa só pelo número
//  (não pelos dígitos soltos de telefone/id).
// ════════════════════════════════════════════════════════════
import { comandaVisivel, numeroPedido, numeroPedidoDia, numeroComCanal, rotuloNumeroPedido, pedidoCombinaBusca, numeroPedidoDigitos, diaDoPedido } from "./numeroPedido.js";
import { canalDoPedido, totalPedido, subtotalPedido } from "./relatorios/analiseVendas.js";
import { ehPedidoExterno } from "../pages/pdv/pdvHelpers.js";

/** Minúsculas, sem acento, espaços simples. */
export function normalizarBusca(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const STATUS_PALAVRAS = {
  received: "novo recebido na fila aguardando",
  preparing: "em preparo preparando producao",
  ready: "pronto pronta para retirar",
  delivered: "entregue retirado finalizado concluido",
  cancelled: "cancelado cancelada",
};

function moeda(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "";
  const fixo = n.toFixed(2);
  return `${fixo.replace(".", ",")} ${fixo} r$ ${fixo.replace(".", ",")}`;
}

/** Palavras do tipo do pedido: externo/interno + entrega/retirada/mesa/balcão/no local + whatsapp. */
export function palavrasDoTipo(o) {
  const externo = ehPedidoExterno(o);
  const whats = o?.origem === "whatsapp";
  const mesa = String(o?.table || "");
  const partes = [externo ? "externo" : "interno salao", canalDoPedido(o)];
  if (whats) partes.push("whatsapp zap");
  if (/entrega|delivery/i.test(mesa)) partes.push("entrega delivery");
  if (/retirada/i.test(mesa)) partes.push("retirada");
  if (/consumo|no local/i.test(mesa)) partes.push("no local consumo");
  if (/^mesa/i.test(mesa)) partes.push("mesa qr");
  if (/balc/i.test(mesa)) partes.push("balcao");
  if (!externo) partes.push("comanda");
  return partes.join(" ");
}

/** Palavras da situação da entrega (despachado, em rota, confirmada com código). */
export function palavrasDaEntrega(o) {
  if (o?.entregueClienteEmISO) return "entrega confirmada codigo entregue ao cliente";
  if (o?.saiuEntregaEmISO) return "despachado em rota na rua saiu para entrega";
  if (o?.entregadorNome) return "despachado";
  return "";
}

/** Palavras da situação do pagamento. */
export function palavrasDoPagamento(o) {
  const pago = o?.paymentStatus === "paid";
  const partes = [o?.pagamentoForma, o?.pagamentoMomento];
  if (pago) partes.push("pago pagamento confirmado quitado");
  else if (o?.paymentStatus === "requested") partes.push("conta solicitada aguardando pagamento");
  else partes.push("em aberto pendente a receber");
  if (Number(o?.pagamentoTrocoPara) > 0) partes.push("troco");
  return partes.filter(Boolean).join(" ");
}

/** Texto completo pesquisável do pedido (já normalizado). */
export function indicePedido(o) {
  if (!o) return "";
  const itens = (o.items || []).flatMap((it) => [it.name, it.observation, ...(it.removedIngredients || []), ...(it.extraIngredients || [])]);
  const tel = String(o.clienteTelefone || "").replace(/\D/g, "");
  const iso = o.createdAtISO;
  const partes = [
    numeroPedido(o), rotuloNumeroPedido(o), numeroPedidoDia(o), numeroComCanal(o), `pedido numero ${numeroPedidoDigitos(o)}`,
    palavrasDoTipo(o),
    palavrasDoPagamento(o),
    STATUS_PALAVRAS[o.status] || o.status,
    o.cancelReason,
    o.customer,
    tel, tel.slice(-4), o.clienteTelefone,
    o.table, comandaVisivel(o.command),
    o.garcom, o.entregadorNome, palavrasDaEntrega(o),
    ...itens,
    o.observation, o.observacao,
    moeda(subtotalPedido(o)), moeda(totalPedido(o)),
    o.createdAt, diaDoPedido(o),
    iso ? new Date(iso).toLocaleDateString("pt-BR") : "",
  ];
  return normalizarBusca(partes.filter((p) => p !== null && p !== undefined && p !== "").join(" "));
}

const FORMATO_NUMERO = /^(?:pedido\s*)?(?:n[º°o]\.?\s*)?#?([mdrlb])?\s*(\d+)$/i;

/** O termo digitado é um número de pedido (Pedido Nº 4, #4, 4, R5)? Só dígitos: até 4 (mais que isso é telefone/id). */
export function ehBuscaPorNumero(termo) {
  const m = FORMATO_NUMERO.exec(String(termo ?? "").trim());
  if (!m) return false;
  const soDigitos = /^\d+$/.test(String(termo).trim());
  return !soDigitos || m[2].length <= 4;
}

/**
 * Pedido combina com o que foi digitado? Vazio = todos.
 * Número do pedido → só pelo número; qualquer outro texto → todas as palavras no índice completo.
 */
export function pedidoCombinaBuscaCompleta(o, termo) {
  const bruto = String(termo ?? "").trim();
  if (!bruto) return true;
  if (ehBuscaPorNumero(bruto)) {
    // "4" e "#4" também podem ser parte de um valor/horário; mas na prática é o número do pedido.
    return pedidoCombinaBusca(o, bruto);
  }
  const indice = indicePedido(o);
  const palavras = normalizarBusca(bruto.replace(/r\$/gi, " ")).split(" ").filter(Boolean);
  const id = String(o?.id ?? "").toLowerCase();
  // Trecho do id (PED-…) só quando digitam "ped" ou 5+ dígitos — assim "4" não casa dígitos soltos do id.
  const pareceId = (p) => p.includes("ped") || /^\d{5,}$/.test(p);
  return palavras.every((p) => indice.includes(p) || (pareceId(p) && id.includes(p)));
}

/**
 * Busca em telas de CLIENTE / PESQUISA / PERMANÊNCIA: o item tem textos próprios (nome, telefone, comentário…) e uma lista de pedidos.
 * Número de pedido (Pedido Nº 4, #4, R5) → só pelo número em algum pedido do item.
 * Outro texto → cada palavra precisa estar nos textos do item OU em algum pedido dele (nome da pessoa + pix, por exemplo).
 */
export function itemCombinaBusca(termo, textos = [], pedidos = []) {
  const bruto = String(termo ?? "").trim();
  if (!bruto) return true;
  const lista = (pedidos || []).filter(Boolean);
  if (ehBuscaPorNumero(bruto)) return lista.some((o) => pedidoCombinaBusca(o, bruto));
  const proprio = normalizarBusca((textos || []).filter((t) => t !== null && t !== undefined && t !== "").join(" "));
  const indices = lista.map((o) => ({ idx: indicePedido(o), id: String(o?.id ?? "").toLowerCase() }));
  const palavras = normalizarBusca(bruto.replace(/r\$/gi, " ")).split(" ").filter(Boolean);
  const pareceId = (p) => p.includes("ped") || /^\d{5,}$/.test(p);
  return palavras.every((p) => proprio.includes(p) || indices.some((x) => x.idx.includes(p) || (pareceId(p) && x.id.includes(p))));
}
