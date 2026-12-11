import { Search, X } from "lucide-react";

/**
 * Campo de busca das centrais de pedidos (Pedidos, Cozinha, Bar). A regra de busca é a mesma em todo o sistema:
 * lib/buscaPedido.js (número, tipo externo/interno/whatsapp, pagamento, cliente, telefone, itens, valor…).
 */
export default function OrdersBusca({ valor, onChange, className = "mb-4", placeholder = "Buscar por Pedido Nº, externo, interno, whatsapp, pix, cliente, item…" }) {
  return (
    <label className={`relative block ${className}`}>
      <span className="sr-only">Buscar pedido</span>
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
      <input
        type="search" value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label="Buscar pedido"
        className="min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-10 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]"
      />
      {valor && (
        <button type="button" onClick={() => onChange("")} aria-label="Limpar busca"
          className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}
