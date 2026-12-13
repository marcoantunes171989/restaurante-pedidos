import { PrimeButton } from "../../Prime";

// Janela padrão dos formulários fiscais do administrativo.
export default function FiscalModalShell({ titulo, sub, icone, erro, salvando, onFechar, onSalvar, podeSalvar, rotulo, children }) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <button aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div className="relative flex h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--pp-border)] bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--pp-border)] px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[rgba(1, 46, 70,0.1)] text-lg text-[#012E46]">{icone}</span>
            <div><h2 className="text-lg font-semibold text-[var(--pp-text)]">{titulo}</h2><p className="text-[13px] text-[var(--pp-text-muted)]">{sub}</p></div>
          </div>
          <button onClick={onFechar} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-lg text-[var(--pp-text-muted)] transition hover:bg-[rgba(1, 46, 70,0.04)]">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1, 46, 70,0.04)]">{children}</section>
        </div>
        <div className="shrink-0 space-y-2 border-t border-[var(--pp-border)] px-6 py-4">
          {erro && <p className="text-xs font-semibold text-[#C81E4A]">❌ {erro}</p>}
          <div className="flex gap-2">
            <button onClick={onFechar} className="rounded-xl border border-[var(--pp-border)] bg-white px-5 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1, 46, 70,0.04)]">Cancelar</button>
            <PrimeButton onClick={onSalvar} disabled={salvando || !podeSalvar} className="flex-1">{salvando ? "⏳ Salvando…" : `💾 ${rotulo}`}</PrimeButton>
          </div>
        </div>
      </div>
    </div>
  );
}
