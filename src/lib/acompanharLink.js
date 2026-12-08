/** Situação do pedido na página do link de acompanhamento (migration 309). */
export const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");

/** Em que etapa o pedido está (índice de ETAPAS) e o título da tela. */
export function situacaoDoPedido(d) {
  if (!d) return { etapa: 0, titulo: "" };
  if (d.status === "cancelado") return { etapa: -1, titulo: "Pedido cancelado" };
  if (d.entregueEm || d.status === "entregue") return { etapa: 4, titulo: d.entregueEm ? `Entregue às ${hora(d.entregueEm)}` : "Pedido entregue" };
  if (d.saiuEm) return { etapa: 3, titulo: "Saiu para entrega" };
  if (d.status === "finalizado") return { etapa: 2, titulo: "Pronto, aguardando o entregador" };
  if (d.status === "preparando") return { etapa: 1, titulo: "Em preparo" };
  return { etapa: 0, titulo: "Pedido recebido" };
}

