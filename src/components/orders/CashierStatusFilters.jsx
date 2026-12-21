import { CATEGORIA_ACCENT } from "./accountStatusColors.js";

// Filtros do Caixa. O selecionado é petróleo com texto branco; o ponto
// colorido é só uma pista extra, e o rótulo continua obrigatório.
const FILTROS_DO_CAIXA = [
  ["todas", "Todas"],
  ["aguardando", "Aguardando"],
  ["em_aberto", "Em aberto"],
  ["pago", "Pagas"],
];

function BotaoDeFiltro({ rotulo, cor, ativo, quantidade, aoClicar }) {
  const estilo = !ativo
    ? "border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"
    : "border-transparent btn-petroleo text-white";
  const estiloContador = ativo ? "bg-white/20 text-white" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]";
  return (
    <button
      role="tab"
      aria-selected={ativo}
      type="button"
      onClick={aoClicar}
      className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-2xl border px-3.5 text-sm font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary-hover)] ${estilo}`}
    >
      {cor && (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: ativo ? "#FFFFFF" : cor }}
        />
      )}
      <span>{rotulo}</span>
      <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${estiloContador}`}>{quantidade}</span>
    </button>
  );
}

export default function CashierStatusFilters({ counts, filtro, onFiltro }) {
  return (
    <div
      role="tablist"
      aria-label="Filtro de contas"
      className="flex flex-wrap items-center gap-2"
    >
      {FILTROS_DO_CAIXA.map(([chave, rotulo]) => (
        <BotaoDeFiltro
          key={chave}
          rotulo={rotulo}
          cor={CATEGORIA_ACCENT[chave]}
          ativo={filtro === chave}
          quantidade={counts[chave] ?? 0}
          aoClicar={() => onFiltro(chave)}
        />
      ))}
    </div>
  );
}
