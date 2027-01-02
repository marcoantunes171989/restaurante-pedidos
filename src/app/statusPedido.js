// Aparência de cada status do pedido (paleta oficial 2026: --pp-info, warning,
// success e danger). "delivered" fica neutro (cinza), sem cor semântica própria.
import { FUNDO_LARANJA, PONTO_STATUS_INFO, SELO_STATUS_AVISO, SELO_STATUS_INFO } from "../lib/estilosAdmin.js";

export const statusMap = {
  received: { label: "Recebido", title: "Pedido recebido", order: 1, progress: 25, dot: PONTO_STATUS_INFO, chip: SELO_STATUS_INFO },
  preparing: { label: "Em preparação", title: "Em preparação", order: 2, progress: 65, dot: FUNDO_LARANJA, chip: SELO_STATUS_AVISO },
  ready: {
    label: "Finalizado",
    title: "Pedido finalizado",
    order: 3,
    progress: 100,
    dot: "bg-[var(--pp-success)]",
    chip: "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)] border-[#15803D]/20",
  },
  delivered: {
    label: "Entregue",
    title: "Pedido entregue",
    order: 4,
    progress: 100,
    dot: "bg-slate-500",
    chip: "bg-slate-100 text-slate-600 border-slate-200",
  },
  cancelled: {
    label: "Cancelado",
    title: "Pedido cancelado",
    order: 5,
    progress: 0,
    dot: "bg-[var(--pp-danger)]",
    chip: "bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)] border-[#DC2626]/20",
  },
};
