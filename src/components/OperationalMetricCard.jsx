// Card de métrica reutilizável da Central Operacional (src/pages/OperationalCentral.jsx).
// Usa só os tokens --pp-* de src/index.css (docs/design-tokens.md), sem hex
// solto. Atenção à armadilha do Tailwind documentada lá: nunca
// `bg-[var(--pp-x)]/NN`; use var() sem modificador de opacidade ou a variante
// -soft pronta.
//
// As variantes seguem a semântica de status de pedido (info = recebido,
// warning = em preparo, success = pronto); contadores que não são etapa do
// pipeline ficam neutros, e as métricas financeiras usam "financial" (azul
// petróleo da paleta oficial = gestão/dados).
import { Loader2 as IconeCarregando } from "lucide-react";

const CLASSE_BASE_DO_CARD =
  "pp-cartao-valor group relative flex flex-col gap-2.5 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 text-left shadow-[0_1px_2px_rgba(43,35,32,0.04),0_2px_8px_rgba(43,35,32,0.05)] transition-all duration-200";
const CLASSE_DO_CARD_CLICAVEL =
  "cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_16px_rgba(43,35,32,0.09)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)] active:translate-y-0 active:shadow-[0_1px_2px_rgba(43,35,32,0.06)]";

// Financeiro: chip petróleo + linha superior petróleo + fundo levemente
// petróleo (~4,5%). O verde segue reservado a "confirmação/pronto".
const ESTILO_FINANCEIRO = {
  fundoIcone: "bg-[var(--op-nav-accent)]",
  corIcone: "text-white",
  borda: "border-t-2 border-t-[var(--op-nav-accent)]",
  fundoCard: "rgba(1, 46, 70, 0.045)",
};

// Cada variante define o fundo e a cor do ícone; "financial" também ganha borda e fundo próprios.
const ESTILO_DA_VARIANTE = {
  neutral: { fundoIcone: "bg-[var(--pp-bg)]", corIcone: "text-[var(--pp-text-muted)]", borda: "" },
  primary: { fundoIcone: "bg-[var(--pp-primary-soft)]", corIcone: "text-[var(--pp-primary-text)]", borda: "" },
  info: { fundoIcone: "bg-[var(--pp-info-soft)]", corIcone: "text-[var(--pp-info)]", borda: "" },
  success: { fundoIcone: "bg-[var(--pp-success-soft)]", corIcone: "text-[var(--pp-success-text)]", borda: "" },
  warning: { fundoIcone: "bg-[var(--pp-warning-soft)]", corIcone: "text-[var(--pp-warning-text)]", borda: "" },
  financial: ESTILO_FINANCEIRO,
};

function IndicadorDeClique() {
  return (
    <span
      aria-hidden="true"
      className="text-[var(--pp-text-muted)] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </span>
  );
}

function ChipDoIcone({ estilo, carregando, Icone }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${estilo.fundoIcone}`}>
      {carregando ? (
        <IconeCarregando aria-hidden="true" size={17} className="animate-spin text-[var(--pp-text-muted)]" />
      ) : (
        Icone && <Icone aria-hidden="true" size={17} className={estilo.corIcone} strokeWidth={2} />
      )}
    </span>
  );
}

function ValorDaMetrica({ carregando, valor }) {
  if (carregando) return <div className="h-7 w-16 animate-pulse rounded-md bg-[var(--pp-bg)]" aria-hidden="true" />;
  return <p className="font-display whitespace-nowrap text-[clamp(1rem,16cqi,1.75rem)] font-semibold leading-none tabular-nums text-[var(--pp-text)]">{valor}</p>;
}
export default function OperationalMetricCard({
  value,
  variant: variante = "neutral",
  title,
  icon: Icone,
  loading = false,
  description,
  onClick: aoClicar,
}) {
  const estilo = ESTILO_DA_VARIANTE[variante] || ESTILO_DA_VARIANTE.neutral;
  const temAcaoDeClique = typeof aoClicar === "function";
  const Tag = temAcaoDeClique ? "button" : "div";
  const classes = `${CLASSE_BASE_DO_CARD} ${estilo.borda} ${temAcaoDeClique ? CLASSE_DO_CARD_CLICAVEL : ""}`;
  const rotuloDaMetrica = <p className="text-[11px] font-semibold uppercase leading-tight tracking-wide text-[var(--pp-text-muted)] max-[359px]:tracking-tight">{title}</p>;
  return (
    <Tag
      type={temAcaoDeClique ? "button" : undefined}
      onClick={temAcaoDeClique ? aoClicar : undefined}
      aria-label={temAcaoDeClique ? title : undefined}
      className={classes}
      style={variante === "financial" ? { backgroundColor: estilo.fundoCard } : undefined}>
      <div className="flex items-center justify-between gap-2">
        <ChipDoIcone estilo={estilo} carregando={loading} Icone={Icone} />
        {temAcaoDeClique && <IndicadorDeClique />}
      </div>
      <ValorDaMetrica carregando={loading} valor={value} />
      <div>
        {rotuloDaMetrica}
        {description && !loading && (
          <p
            className="mt-0.5 text-xs leading-tight text-[var(--pp-text-body)]"
          >{description}</p>
        )}
      </div>
    </Tag>
  );
}
