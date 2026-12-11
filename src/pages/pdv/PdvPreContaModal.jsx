import { Printer, X } from "lucide-react";
import { montarHtmlCupomTermico } from "./pdvCuponsTermicos";

/**
 * Pré-visualização da pré-conta antes de imprimir (pedido do usuário,
 * 04/12/2026): "Imprimir pré-conta" passa a abrir este modal com o cupom
 * térmico renderizado de verdade (mesmo HTML/CSS que vai pra impressora, só
 * dentro de um <iframe>) — só dispara a janela de impressão quando o
 * operador confirma, em vez de imprimir direto sem conferência.
 */
export default function PdvPreContaModal({ titulo, corpoHtml, onFechar, onImprimir }) {
  if (!corpoHtml) return null;
  const htmlCompleto = montarHtmlCupomTermico(titulo || "Pré-conta", corpoHtml);
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo || "Pré-conta"}
        data-testid="modal-pre-conta"
        className="flex max-h-[94dvh] w-full max-w-sm flex-col overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--pp-text)]">Pré-conta</h2>
            <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Confira antes de imprimir no cupom térmico</p>
          </div>
          <button
            type="button"
            onClick={onFechar}
            data-testid="pre-conta-fechar"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] text-[var(--pp-text-body)] active:bg-[var(--pp-bg)]"
            aria-label="Fechar"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--pp-bg)] p-3">
          <iframe
            title="Pré-visualização da pré-conta"
            data-testid="pre-conta-iframe"
            srcDoc={htmlCompleto}
            className="mx-auto block h-[70dvh] w-full max-w-[320px] rounded-lg border border-[var(--pp-border)] bg-white shadow-sm"
          />
        </div>
        <div className="flex gap-2 border-t border-[var(--pp-border)] p-3">
          <button
            type="button"
            onClick={onFechar}
            className="min-h-12 flex-1 rounded-xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={onImprimir}
            data-testid="pre-conta-imprimir"
            style={{ backgroundColor: "#F38525" }}
            className="flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#012E46]"
          >
            <Printer size={16} aria-hidden="true" /> Imprimir
          </button>
        </div>
      </div>
    </div>
  );
}
