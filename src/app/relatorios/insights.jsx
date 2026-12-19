// Cartão de insight dos relatórios, com ícone e cor por tom semântico.
import { AlertTriangle, Star, TrendingUp } from "lucide-react";

// Ícone e cor de cada tom; vermelho fica reservado ao caso realmente crítico.
const TONS_DO_INSIGHT = {
  success: { Icone: TrendingUp, bg: "bg-[#2F9E52]/10 text-[#1F7A3D]" },
  warning: { Icone: AlertTriangle, bg: "bg-[#F38525]/10 text-[var(--pp-laranja)]" },
  info:    { Icone: Star, bg: "bg-[#012E46]/10 text-[#012E46]" },
  violet:  { Icone: Star, bg: "bg-[#012E46]/10 text-[#012E46]" },
  danger:  { Icone: AlertTriangle, bg: "bg-[#C81E4A]/10 text-[#C81E4A]" },
};

export function InsightCardVendas({ tom = "info", titulo, texto, acaoLabel, onAcao }) {
  const { Icone, bg } = TONS_DO_INSIGHT[tom] || TONS_DO_INSIGHT.info;
  return (
    <div className="flex h-full items-start gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(13,27,42,0.04)]">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${bg}`} aria-hidden="true"><Icone className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--pp-text)]">{texto}</p>
        {acaoLabel && onAcao && (
          <button onClick={onAcao} className="mt-1.5 text-[11px] font-semibold text-[#012E46] transition hover:text-[#012E46]">{acaoLabel} →</button>
        )}
      </div>
    </div>
  );
}
