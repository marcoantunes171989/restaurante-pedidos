// Cartão de indicador do painel admin.
// `compact` — versão mais enxuta (Dashboard Gerencial: fonte e altura menores).
// `cor` (classe Tailwind) sobrepõe a cor do valor em qualquer tema (ex.: status
// da assinatura no Meu Plano). `escuro` troca o cartão inteiro para o tema
// escuro/dourado do Caixa (fora do .pp-admin-module). Sem nenhum dos dois, o
// cartão segue o padrão claro do admin.

const COR_VARIACAO = {
  claro: { alta: "#1F7A3D", queda: "#C81E4A" },
  escuro: { alta: "#34D399", queda: "#F87171" },
};

export function CardMetrica({ titulo, valor, sub, icon, variacao = null, compact = false, cor = null, escuro = false }) {
  const tema = escuro ? COR_VARIACAO.escuro : COR_VARIACAO.claro;
  const moldura = escuro ? "border-white/10 bg-white/[0.04]" : "border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.05)]";
  const folga = compact ? "p-3 sm:p-4" : "p-4 sm:p-5";
  const corDoValor = cor || (escuro ? "text-white" : "text-[#012E46]");

  return (
    <div className={`flex h-full min-w-0 flex-col rounded-2xl border ${moldura} ${folga}`}>
      <div className="flex items-start justify-between gap-2">
        <p className={`min-w-0 text-[10.5px] font-semibold uppercase leading-snug tracking-wider ${escuro ? "text-slate-400" : "text-[#667085]"}`}>{titulo}</p>
        {icon && (
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm [&>svg]:h-4 [&>svg]:w-4 ${escuro ? "bg-white/10 text-white" : "bg-[#012E46]/[0.07] text-[#012E46]"}`} aria-hidden="true">{icon}</span>
        )}
      </div>
      <p className={`mt-1 text-xl font-semibold leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere] ${corDoValor}`}>{valor}</p>
      {variacao != null && (
        <p className="mt-1 text-[11px] font-semibold" style={{ color: variacao >= 0 ? tema.alta : tema.queda }}>
          {variacao >= 0 ? "▲ +" : "▼ "}{variacao.toFixed(0)}% em relação ao período anterior
        </p>
      )}
      {sub && <p className={`mt-1 text-[11px] leading-snug ${escuro ? "text-slate-500" : "text-[#667085]"}`}>{sub}</p>}
    </div>
  );
}
