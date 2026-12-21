import { useState } from "react";
import OrdersEmptyState from "./OrdersEmptyState.jsx";
import OrdersKanbanColumn from "./OrdersKanbanColumn.jsx";
import { STATUS_ACCENT } from "./orderStatusColors.js";

// Cozinha e Bar passam `colunasConfig` com a própria redação de título e de coluna vazia.
const definirColuna = (key, dataKey, titulo, vazio) => ({ key, dataKey, titulo, vazio });
const COLUNAS_INICIAIS = [
  definirColuna("novo", "novos", "Novos", "Nenhum pedido novo."),
  definirColuna("preparo", "preparo", "Em preparo", "Nenhum pedido em preparo."),
  definirColuna("pronto", "prontos", "Pronto", "Nenhum pedido pronto no momento."),
];

const CLASSE_ABA =
  "flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)]";

// Aba de uma coluna, usada só no celular.
function AbaDaColuna({ coluna, ativa, quantidade, aoSelecionar }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={ativa}
      onClick={aoSelecionar}
      className={`${CLASSE_ABA} ${ativa ? "bg-[var(--pp-surface)] text-[var(--pp-text)] shadow-[0_1px_3px_rgba(43,35,32,0.08)]" : "text-[var(--pp-text-muted)]"}`}>
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_ACCENT[coluna.key] }} />
        {coluna.titulo}
      </span>
      <span className="tabular-nums">{quantidade}</span>
    </button>
  );
}

// Kanban (tema claro): a partir de 768px, colunas lado a lado (quantas
// couberem); abaixo disso, abas com uma lista por vez.
// `renderCard(pedido, variante)` monta o card.
export default function OrdersKanban({ dataColunas, renderCard, colunasConfig = COLUNAS_INICIAIS }) {
  const [abaAtiva, setAbaAtiva] = useState("novo");
  const pedidosDaColuna = (coluna) => dataColunas[coluna.dataKey] || [];
  const colunaDaAba = colunasConfig.find((coluna) => coluna.key === abaAtiva);
  const pedidosDaAba = pedidosDaColuna(colunaDaAba);
  return (
    <div>
      {/* Abas: só aparecem no celular */}
      <div role="tablist" aria-label="Status dos pedidos" className="mb-3 flex gap-1.5 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-1.5 md:hidden">
        {colunasConfig.map((coluna) => (
          <AbaDaColuna
            key={coluna.key}
            coluna={coluna}
            ativa={abaAtiva === coluna.key}
            quantidade={pedidosDaColuna(coluna).length}
            aoSelecionar={() => setAbaAtiva(coluna.key)}
          />
        ))}
      </div>
      <div className="md:hidden" role="tabpanel">
        {pedidosDaAba.length === 0
          ? <OrdersEmptyState variante={colunaDaAba.key} titulo={colunaDaAba.vazio} />
          : <div className="flex flex-col gap-3">{pedidosDaAba.map((pedido) => renderCard(pedido, colunaDaAba.key))}</div>}
      </div>

      {/* Colunas lado a lado: telas de 768px para cima */}
      <div className="hidden gap-4 md:grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
        {colunasConfig.map((coluna) => (
          <OrdersKanbanColumn
            key={coluna.key}
            variante={coluna.key}
            titulo={coluna.titulo}
            vazio={coluna.vazio}
            pedidos={pedidosDaColuna(coluna)}
            renderCard={renderCard}
          />
        ))}
      </div>
    </div>
  );
}
