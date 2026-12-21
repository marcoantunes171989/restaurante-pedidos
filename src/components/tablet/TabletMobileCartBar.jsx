import { ShoppingCart, ChevronRight } from "lucide-react";
import { formatCurrency } from "../../App.jsx";

// Barra fixa inferior do carrinho. Aparece só em tablet em retrato e celular:
// desktop e tablet em paisagem já têm o painel permanente (ver TabletCartPanel).
// Com o carrinho vazio ela some; a ação segue no ícone do cabeçalho.
export default function TabletMobileCartBar({ totalCartItems, total, onAbrir }) {
  if (totalCartItems === 0) { return null; }
  const textoDosItens = `${totalCartItems} ${totalCartItems === 1 ? "item" : "itens"}`;
  return (
    <div
      className="shrink-0 border-t border-[var(--client-border)] bg-[var(--client-surface)] px-3 py-2.5 lg:hidden"
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 10px)" }}
    >
      <button
        type="button"
        onClick={onAbrir}
        className="flex h-[54px] w-full items-center justify-between gap-3 rounded-2xl btn-laranja bg-[var(--client-primary-hover)] px-4 text-[var(--client-info)] transition active:scale-[0.98] hover:bg-[var(--client-primary)]"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ShoppingCart aria-hidden="true" size={18} />
          {textoDosItens} · {formatCurrency(total)}
        </span>
        <span className="flex items-center gap-1 text-sm font-semibold">
          Ver carrinho <ChevronRight aria-hidden="true" size={16} />
        </span>
      </button>
    </div>
  );
}
