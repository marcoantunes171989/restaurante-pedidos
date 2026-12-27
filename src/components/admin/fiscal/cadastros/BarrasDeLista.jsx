import { Search } from "lucide-react";
import { FilterChip, PrimeButton } from "../../../Prime";

// Barra de seleção em lote (comum às listas fiscais): ativar/inativar/excluir.
export function BulkBar({ n, onAtivar, onInativar, onExcluir = null, onLimpar }) {
  if (n === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[rgba(1,46,70,0.2)] bg-[rgba(1,46,70,0.06)] px-4 py-2.5">
      <span className="text-xs font-semibold text-[#012E46]">{n} selecionado{n === 1 ? "" : "s"}</span>
      <div className="ml-auto flex gap-2">
        <PrimeButton onClick={onAtivar} variante="ghost" compacto>Ativar</PrimeButton>
        <PrimeButton onClick={onInativar} variante="ghost" compacto>Inativar</PrimeButton>
        {onExcluir && <PrimeButton onClick={onExcluir} variante="danger" compacto>Excluir</PrimeButton>}
        <PrimeButton onClick={onLimpar} variante="ghost" compacto>Limpar</PrimeButton>
      </div>
    </div>
  );
}

export function FiltroSituacaoBusca({ f, placeholder }) {
  return (
    <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Situação">
        {[["todos", "Todos"], ["ativos", "Ativos"], ["inativos", "Inativos"]].map(([id, rot]) => (
          <FilterChip key={id} size="sm" selected={f.situacao === id} label={rot} onClick={() => f.setSituacao(id)} />
        ))}
      </div>
      <div className="relative flex-1">
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
        <input value={f.busca} onChange={(e) => f.setBusca(e.target.value)} placeholder={placeholder} aria-label="Buscar"
          className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
      </div>
    </div>
  );
}
