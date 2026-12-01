// ════════════════════════════════════════════════════════════
//  Número do pedido para exibir (migration 247).
//  Pedido novo: "#27" (número curto da loja, recomeça a cada dia).
//  Pedido antigo (sem número curto): o id de sempre (PED-…).
//  Aceita o pedido do app (numero) ou a linha do banco (numero).
// ════════════════════════════════════════════════════════════

export function numeroPedido(p) {
  const n = Number(p?.numero);
  if (Number.isInteger(n) && n > 0) return `#${n}`;
  return String(p?.id ?? "");
}

/** Texto de busca: acha o pedido por "#27", "27" ou pelo PED-. */
export function pedidoCombinaBusca(p, termo) {
  const t = String(termo ?? "").trim().toLowerCase().replace(/^#/, "");
  if (!t) return true;
  return String(p?.numero ?? "") === t || String(p?.id ?? "").toLowerCase().includes(t);
}

export const ORIGENS_PEDIDO = Object.freeze({
  whatsapp: { rotulo: "WhatsApp", icone: "💬" },
});

/** Pedido veio do WhatsApp? */
export function pedidoDoWhatsapp(p) {
  return p?.origem === "whatsapp";
}

/** Selo curto da origem (ou null quando é um canal de sempre). */
export function seloOrigem(p) {
  return ORIGENS_PEDIDO[p?.origem] || null;
}
