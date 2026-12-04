// Juntar pedidos (migration 253): o cliente já tem um pedido que ainda NÃO foi
// para o preparo e pede mais coisas (no chat ou num 2º pedido pelo cardápio).
// O robô PERGUNTA se inclui no pedido existente ou faz separado; só inclui com
// o "sim" do cliente e se o pedido continua aguardando (não pago, não em preparo).
import { rotuloPedido, statusNormalizado, totalItens } from "./robo.js";

export const JANELA_JUNTAR_MS = 6 * 3600_000;
export const MARCA_INCLUIDO = "➕ Incluído depois pelo WhatsApp";

/** Pedido pode receber itens? (aguardando, não pago, não cancelado). */
export function pedidoJuntavel(p) {
  if (!p) return { ok: false, motivo: "Pedido não encontrado." };
  const st = statusNormalizado(p.status);
  if (st === "cancelado") return { ok: false, motivo: `O pedido ${rotuloPedido(p)} foi cancelado.` };
  if (st !== "pendente") return { ok: false, motivo: `O pedido ${rotuloPedido(p)} já está "${st}" — a cozinha já começou, então não dá para incluir itens nele.` };
  if (p.status_pagamento === "pago") return { ok: false, motivo: `O pedido ${rotuloPedido(p)} já foi pago — itens novos precisam ir num pedido separado.` };
  return { ok: true };
}

/** Pedidos deste cliente que ainda aceitam itens (mais recente primeiro). */
export function pedidosEmAberto(lista, agora = new Date()) {
  return (Array.isArray(lista) ? lista : [])
    .filter((p) => p && pedidoJuntavel(p).ok)
    .filter((p) => !p.criado_em || agora.getTime() - new Date(p.criado_em).getTime() <= JANELA_JUNTAR_MS)
    .sort((a, b) => String(b.criado_em || "").localeCompare(String(a.criado_em || "")));
}

/** Acha o pedido citado pelo código (PED-…) ou pelo número curto (#N / N). */
export function acharPedido(lista, ref) {
  const r = String(ref || "").trim();
  if (!r) return null;
  const arr = Array.isArray(lista) ? lista : [];
  const porId = arr.find((p) => String(p.id).toUpperCase() === r.toUpperCase());
  if (porId) return porId;
  const n = r.replace(/^#/, "");
  if (/^\d{1,4}$/.test(n)) return arr.find((p) => String(p.numero) === n) || null;
  return null;
}

/** Itens novos marcados para a cozinha saber que entraram depois. */
export function marcarIncluidos(itens) {
  return (Array.isArray(itens) ? itens : []).map((i) => ({
    ...i,
    observation: [MARCA_INCLUIDO, String(i?.observation || "").trim()].filter(Boolean).join(" · "),
  }));
}

/** Resumo para a IA: pedidos em aberto que poderiam receber itens. */
export function contextoPedidosAbertos(abertos) {
  if (!abertos?.length) return "";
  const linhas = abertos.slice(0, 3).map((p) => {
    const itens = (p.itens || []).map((i) => `${i.quantity}x ${i.name}`).join(", ");
    return `• ${rotuloPedido(p)} (código ${p.id}) — aguardando preparo — ${itens} — R$ ${totalItens(p.itens).toFixed(2).replace(".", ",")}`;
  });
  return [
    "Pedido(s) deste cliente que AINDA NÃO foram para o preparo:",
    ...linhas,
    "Se o cliente quiser pedir mais coisas (ou mandar outro pedido pelo cardápio), PERGUNTE antes: \"Quer que eu inclua no seu pedido #N (chega tudo junto) ou prefere um pedido separado?\".",
    "Só chame incluir_no_pedido depois que ele escolher incluir e confirmar o resumo dos itens novos. Se escolher separado, siga com registrar_pedido normalmente.",
    "Se um 2º pedido do cardápio chegou e ele quiser juntar, use juntar_pedidos (o 2º é cancelado e os itens vão para o 1º).",
  ].join("\n");
}
