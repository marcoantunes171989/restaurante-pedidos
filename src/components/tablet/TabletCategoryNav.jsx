import { createElement } from "react";

// Navegação de categorias: menu lateral claro em desktop/tablet em paisagem
// (>= lg) e tira horizontal fixa em tablet em retrato/celular (< lg). As duas
// só indicam a seção visível (scroll-spy do TabletView); não disparam nova
// busca nem recarregam a lista.

// A categoria "Todos" aparece como "Destaques".
const rotuloDaCategoria = (categoria) => (categoria === "Todos" ? "Destaques" : categoria);

const CLASSE_ITEM_LATERAL_ATIVO = "border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] text-[var(--client-primary-active)]";
const CLASSE_ITEM_LATERAL_INATIVO = "border-transparent text-[var(--client-text-secondary)] hover:bg-[var(--client-background-soft)]";
const CLASSE_ITEM_TIRA_ATIVO = "btn-petroleo border-transparent text-white";
const CLASSE_ITEM_TIRA_INATIVO = "border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-secondary)]";

export function TabletCategorySidebar({ categoriaAtiva, categorias, iconeCategoria, onSelecionar }) {
  return (
    <aside className="hidden w-[220px] shrink-0 flex-col border-r border-[var(--client-border)] bg-[var(--client-surface)] lg:flex xl:w-[248px]">
      <nav aria-label="Categorias do cardápio" className="scrollbar-none flex-1 space-y-1 overflow-y-auto p-3">
        {categorias.map((categoria) => {
          const selecionada = categoriaAtiva === categoria;
          return (
            <button
              key={categoria}
              type="button"
              onClick={() => onSelecionar(categoria)}
              aria-pressed={selecionada}
              className={`relative flex w-full items-center gap-3 rounded-xl border px-3.5 py-3.5 text-left text-sm font-semibold transition ${selecionada ? CLASSE_ITEM_LATERAL_ATIVO : CLASSE_ITEM_LATERAL_INATIVO}`}
            >
              {selecionada && <span aria-hidden="true" className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-full bg-[var(--pp-destaque)]" />}
              {createElement(iconeCategoria(categoria), { "aria-hidden": true, size: 18, className: "shrink-0" })}
              <span className="min-w-0 pp-cabe">{rotuloDaCategoria(categoria)}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

export function TabletCategoryStrip({ categoriaAtiva, categorias, iconeCategoria, onSelecionar }) {
  return (
    <nav
      aria-label="Categorias do cardápio"
      className="sticky top-0 z-10 flex shrink-0 items-center gap-2 overflow-x-auto border-b border-[var(--client-border)] bg-[var(--client-surface)] px-4 py-2.5 lg:hidden"
    >
      {categorias.map((categoria) => {
        const selecionada = categoriaAtiva === categoria;
        return (
          <button
            key={categoria}
            type="button"
            onClick={() => onSelecionar(categoria)}
            aria-pressed={selecionada}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition ${selecionada ? CLASSE_ITEM_TIRA_ATIVO : CLASSE_ITEM_TIRA_INATIVO}`}
          >
            {createElement(iconeCategoria(categoria), { "aria-hidden": true, size: 16, className: "shrink-0" })} {rotuloDaCategoria(categoria)}
          </button>
        );
      })}
    </nav>
  );
}
