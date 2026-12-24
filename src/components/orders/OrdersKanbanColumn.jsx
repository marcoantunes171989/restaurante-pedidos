import OrdersEmptyState from "./OrdersEmptyState.jsx";
import { STATUS_ACCENT } from "./orderStatusColors.js";

// Coluna do Kanban (tema claro), usada em desktop/tablet (>= 768px; ver
// OrdersKanban.jsx). O cabeçalho fica fixo na coluna enquanto a lista rola por
// dentro (altura máxima fixa), sem depender da altura da janela.
// `renderCard(pedido, variante)` monta o OrderCard com as props de cada pedido.
export default function OrdersKanbanColumn({ pedidos = [], renderCard, titulo, variante, vazio }) {
  return (
    <div className="flex min-h-[220px] flex-col rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3.5">
      <div className="sticky top-0 z-[1] mb-3 flex items-center gap-2.5 rounded-xl bg-[var(--pp-bg)] px-1 py-1">
        <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STATUS_ACCENT[variante] }} />
        <h3 className="pp-titulo-item flex-1 text-sm font-semibold text-[var(--pp-text)]">{titulo}</h3>
        <span className="rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--pp-text-body)]">{pedidos.length}</span>
      </div>

      {pedidos.length === 0 ? (
        <OrdersEmptyState titulo={vazio} variante={variante} />
      ) : (
        <div className="flex max-h-[65dvh] flex-col gap-3 overflow-y-auto pr-0.5">
          {pedidos.map((pedido) => renderCard(pedido, variante))}
        </div>
      )}
    </div>
  );
}
