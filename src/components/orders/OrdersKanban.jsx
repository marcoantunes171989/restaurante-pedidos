import { useState } from "react";
import OrdersEmptyState from "./OrdersEmptyState";
import OrdersKanbanColumn from "./OrdersKanbanColumn";
import { STATUS_ACCENT } from "./orderStatusColors";

// Cozinha e Bar passam `colunasConfig` com a própria redação de título e de coluna vazia.
const coluna = (key, dataKey, titulo, vazio) => ({ key, dataKey, titulo, vazio });
const COLUNAS_PADRAO = [
  coluna("novo", "novos", "Novos", "Nenhum pedido novo."),
  coluna("preparo", "preparo", "Em preparo", "Nenhum pedido em preparo."),
  coluna("pronto", "prontos", "Pronto", "Nenhum pedido pronto no momento."),
];

/**
 * Kanban (tema claro): a partir de 768px, colunas lado a lado (quantas couberem); abaixo disso,
 * abas com uma lista por vez. `renderCard(o, variante)` monta o card.
 */
export default function OrdersKanban({ dataColunas, renderCard, colunasConfig = COLUNAS_PADRAO }) {
  const [aba, setAba] = useState("novo");
  const pedidosDe = (c) => dataColunas[c.dataKey] || [];
  const daAba = colunasConfig.find((c) => c.key === aba);

  return (
    <div>
      {/* Abas — só no celular */}
      <div role="tablist" aria-label="Status dos pedidos" className="mb-3 flex gap-1.5 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-1.5 md:hidden">
        {colunasConfig.map((c) => (
          <Aba key={c.key} coluna={c} ativa={aba === c.key} quantidade={pedidosDe(c).length} onClick={() => setAba(c.key)} />
        ))}
      </div>
      <div className="md:hidden" role="tabpanel">
        {pedidosDe(daAba).length === 0
          ? <OrdersEmptyState variante={daAba.key} titulo={daAba.vazio} />
          : <div className="flex flex-col gap-3">{pedidosDe(daAba).map((o) => renderCard(o, daAba.key))}</div>}
      </div>

      {/* Colunas — a partir de 768px */}
      <div className="hidden gap-4 md:grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
        {colunasConfig.map((c) => (
          <OrdersKanbanColumn key={c.key} variante={c.key} titulo={c.titulo} vazio={c.vazio} pedidos={pedidosDe(c)} renderCard={renderCard} />
        ))}
      </div>
    </div>
  );
}

const Aba = ({ coluna: c, ativa, quantidade, onClick }) => (
  <button
    type="button" role="tab" aria-selected={ativa}
    onClick={onClick}
    className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)] ${
      ativa ? "bg-[var(--pp-surface)] text-[var(--pp-text)] shadow-[0_1px_3px_rgba(43,35,32,0.08)]" : "text-[var(--pp-text-muted)]"
    }`}
  >
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_ACCENT[c.key] }} />
      {c.titulo}
    </span>
    <span className="tabular-nums">{quantidade}</span>
  </button>
);
