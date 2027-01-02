// Classes compartilhadas do caixa (os componentes ficam em ui.jsx).

export const FOCO = "outline-none focus-visible:ring-2 focus-visible:ring-[#012E46]/40 focus-visible:ring-offset-1";

const BOTAO_BASE = `inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${FOCO}`;
const VARIANTES = {
  primario: "border border-[#012E46] bg-[#012E46] text-white hover:bg-[#0B4561]",
  // Laranja com letra petróleo: a ação que move dinheiro (confirmar, receber, informar).
  destaque: "bg-[#F38525] text-[#012E46]",
  secundario: "border border-[var(--pp-border)] bg-white text-[#012E46] hover:border-[#012E46]/40 hover:bg-[#F7F9FA]",
  perigo: "border border-[var(--pp-danger-border)] bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)] hover:border-[var(--pp-danger)]",
};
const TAMANHOS = {
  // 44 px no toque; 36 px só dentro de linha/lista no computador.
  medio: "min-h-11 px-4 text-[13px]",
  grande: "min-h-12 px-5 text-sm",
  compacto: "min-h-11 px-3 text-xs lg:min-h-9",
  icone: "h-11 w-11 shrink-0 lg:h-9 lg:w-9",
};

/** Classes de botão, para quando o elemento precisa continuar sendo um `<button>` escrito no lugar. */
export const botao = (variante = "secundario", tamanho = "medio", extra = "") => `${BOTAO_BASE} ${VARIANTES[variante]} ${TAMANHOS[tamanho]} ${extra}`.trim();

export const CAMPO = "min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[#012E46]/20 sm:text-sm";
export const CARTAO = "rounded-xl border border-[var(--pp-border)] bg-white p-3 sm:p-4";
export const ROTULO = "mb-1 block text-[13px] font-medium text-[var(--pp-text-muted)]";

/** Chip de escolha (forma, motivo, categoria, tipo de prato). */
export const chip = (marcado, extra = "") => `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition ${FOCO} ${marcado ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:border-[#012E46]/40"} ${extra}`.trim();

/** Botão da barra petróleo das telas cheias. */
export const BOTAO_BARRA = `inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-semibold text-white transition hover:bg-white/20 ${FOCO}`;
