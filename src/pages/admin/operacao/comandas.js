// Pedidos das mesas e do balcão vistos como comandas: situação, valores com a taxa de serviço e tempos. Funções puras.
import { numeroDaComanda } from "../../../lib/comandaCadastro";
import { comandaVisivel, rotuloNumeroPedido } from "../../../lib/numeroPedido";
import { taxaDaMesa, valorDaTaxa } from "../../../lib/parametrosCaixa";
import { orderTotal } from "../../../app/pedidoUtil";

// [nome, etapa de 1 a 4, tom]
export const SITUACOES = {
  aberta: ["Recebida", 1, ""], em_preparo: ["Em preparo", 2, ""], pronta: ["Pronta", 3, "bom"],
  aguardando_pagamento: ["Esperando pagar", 4, "atencao"], finalizada: ["Paga", 4, ""], cancelada: ["Cancelada", 0, "ruim"],
};

export function situacaoDosPedidos(pedidos) {
  const ativos = pedidos.filter((o) => o.status !== "cancelled");
  if (!ativos.length) return pedidos.length ? "cancelada" : "aberta";
  if (ativos.some((o) => o.paymentStatus === "requested")) return "aguardando_pagamento";
  if (ativos.every((o) => o.paymentStatus === "paid")) return "finalizada";
  if (ativos.some((o) => o.status === "preparing")) return "em_preparo";
  return ativos.every((o) => o.status === "ready" || o.status === "delivered") ? "pronta" : "aberta";
}

const ehExterna = (o) => /^Externo\b/.test(o.table || "") || /^EXT-/.test(o.command || "");
const minutosEntre = (de, ate) => (de && ate ? Math.max(0, Math.round((new Date(ate) - new Date(de)) / 60000)) : null);

/** Um pedido pronto para a tela. Encerrado usa a taxa que foi cobrada de verdade; em aberto, a de agora. */
export function montarComanda(o, taxaServico, agora = new Date()) {
  const subtotal = orderTotal(o);
  const taxa = o.cobrado ? o.cobrado.taxa : valorDaTaxa(subtotal, taxaDaMesa(taxaServico, o.table));
  const sit = situacaoDosPedidos([o]);
  const ultima = o.updatedAtISO || o.prontoEmISO || o.preparoEmISO || o.createdAtISO;
  const encerrada = sit === "finalizada" || sit === "cancelada";
  const visivel = comandaVisivel(o.command);
  const numero = visivel && numeroDaComanda(visivel);
  return {
    id: String(o.id), pedido: o, sit, encerrada, subtotal, taxa, total: o.cobrado ? o.cobrado.total : subtotal + taxa,
    nome: numero ? `Comanda ${numero}` : rotuloNumeroPedido(o) || "Pedido", codigo: visivel || "", mesa: o.table || "", cliente: o.customer || "", externa: ehExterna(o),
    itens: (o.items || []).map((i) => ({ nome: i.name, qtd: i.quantity || 0, valor: (i.price || 0) * (i.quantity || 0), obs: i.observation || "" })),
    desde: o.createdAtISO, ultima, minutos: minutosEntre(o.createdAtISO, encerrada ? ultima : agora), forma: o.pagamentoForma || "",
  };
}

/** "21 min", "1h14" e, a partir de dois dias, "3 dias". */
export function tempo(min) {
  if (min == null) return "";
  if (min < 60) return `${min} min`;
  return min >= 2880 ? `${Math.floor(min / 1440)} dias` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}

/** Quanto levou cada etapa: [["Até começar o preparo", 4], …]. */
export function etapasDaComanda({ pedido: o, encerrada, ultima }) {
  return [["Até começar o preparo", minutosEntre(o.createdAtISO, o.preparoEmISO)], ["Preparo", minutosEntre(o.preparoEmISO, o.prontoEmISO)], ["De pronta até encerrar", encerrada ? minutosEntre(o.prontoEmISO, ultima) : null]].filter(([, v]) => v != null);
}

export const resumoDosItens = (itens) => itens.map((i) => `${i.qtd} ${i.nome}`).join(", ");
/** "Mesa 04" → "Mesa 4"; o que não é mesa fica como está, sem o prefixo de pedido externo. */
export const nomeDaMesa = (mesa) => String(mesa || "").replace(/^Mesa\s+0*(\d+)$/i, "Mesa $1").replace(/^Externo\s*·\s*/i, "");
