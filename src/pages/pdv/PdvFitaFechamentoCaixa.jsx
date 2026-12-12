import { Printer, X } from "lucide-react";
import { montarHtmlRelatorioFechamento } from "./pdvCuponsTermicos";

/**
 * Prévia do Relatório de Fechamento de Caixa (F12) antes de imprimir — mesmo padrão do
 * PdvPreContaModal (04/12/2026): mostra o HTML de verdade (o mesmo que vai pra impressora)
 * dentro de um <iframe>, só dispara a impressão quando o operador confirma. A diferença de
 * valores (informado × esperado) só aparece aqui, nunca na tela de conferência cega — é por
 * isso que esta prévia só existe DEPOIS de encerrar o caixa (ver CashierPdv.jsx).
 */
export default function PdvFitaFechamentoCaixa({ relatorio, meta, onFechar, onImprimir }) {
  if (!relatorio) return null;
  const htmlCompleto = montarHtmlRelatorioFechamento(relatorio, meta);
  return (
    <div className="fixed inset-0 z-[140] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Relatório de Fechamento de Caixa"
        data-testid="modal-fita-fechamento"
        className="flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--pp-text)]">Fechamento de caixa</h2>
            <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">Caixa fechado. Confira a fita antes de imprimir.</p>
          </div>
          <button
            type="button"
            onClick={onFechar}
            data-testid="fita-fechamento-fechar"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)] transition hover:bg-[var(--pp-bg)] active:bg-[var(--pp-bg)]"
            aria-label="Fechar"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--pp-bg)] p-3">
          <iframe
            title="Prévia do Relatório de Fechamento de Caixa"
            data-testid="fita-fechamento-iframe"
            srcDoc={htmlCompleto}
            className="mx-auto block h-[75dvh] w-full max-w-[340px] rounded-lg border border-[var(--pp-border)] bg-white shadow-sm"
          />
        </div>
        <div className="flex gap-2 border-t border-[var(--pp-border)] p-3">
          <button
            type="button"
            onClick={onFechar}
            className="min-h-11 flex-1 rounded-lg border border-[var(--pp-border)] text-[13px] font-semibold text-[var(--pp-text-body)] transition hover:bg-[var(--pp-bg)]"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={onImprimir}
            data-testid="fita-fechamento-imprimir"
            style={{ backgroundColor: "#F38525" }}
            className="flex min-h-11 flex-[2] items-center justify-center gap-2 rounded-lg text-[13px] font-semibold text-[#012E46]"
          >
            <Printer size={16} aria-hidden="true" /> Imprimir
          </button>
        </div>
      </div>
    </div>
  );
}
