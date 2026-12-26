import { X } from "lucide-react";
import { ABAS_INICIAIS, filtroDaAbaInicial } from "./pdvConfigEstabelecimento";

/**
 * Configurações por estabelecimento (seção 10 da V3): aba inicial da central de
 * atendimento e modo balcão. `config` e `onSalvar` vêm de pdvConfigEstabelecimento.js.
 */
export default function PdvConfiguracoes({ config, onSalvar, onFechar }) {
  return (
    <div className="fixed inset-0 z-[128] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <div role="dialog" aria-modal="true" aria-labelledby="config-pdv-titulo" data-testid="modal-config-pdv" className="w-full max-w-sm rounded-t-2xl border border-[var(--pp-border)] bg-white p-4 shadow-2xl sm:rounded-2xl" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <div className="flex items-start justify-between gap-3">
          <h2 id="config-pdv-titulo" className="text-base font-semibold text-[var(--pp-text)]">Configurações do PDV</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]">
            <X size={16} />
          </button>
        </div>

        <label className="mt-3 block">
          <span className="mb-1 block text-[12px] font-semibold text-[var(--pp-text-body)]">Aba inicial da lista de contas</span>
          <select
            value={filtroDaAbaInicial(config.abaInicial) === "todos" ? "aberto" : config.abaInicial}
            onChange={(e) => onSalvar?.({ abaInicial: e.target.value })}
            aria-label="Aba inicial da central de atendimento"
            className="h-10 w-full rounded-lg border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46]"
          >
            {ABAS_INICIAIS.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => onSalvar?.({ modoBalcao: !config.modoBalcao })}
          aria-pressed={config.modoBalcao}
          data-testid="config-modo-balcao"
          className={`mt-3 flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition ${
            config.modoBalcao ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : "border-[var(--pp-border)] bg-[var(--pp-bg)]"
          }`}
        >
          <span>
            <span className="block text-[13px] font-semibold text-[var(--pp-text)]">Modo balcão</span>
            <span className="block text-[10px] font-semibold text-[var(--pp-text-muted)]">Esconde a central e amplia a grade de itens.</span>
          </span>
          <span className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${config.modoBalcao ? "justify-end bg-[var(--pp-primary)]" : "justify-start bg-[var(--pp-border)]"}`}>
            <span className="h-5 w-5 rounded-full bg-white shadow" />
          </span>
        </button>

        <p className="mt-3 text-[11px] text-[var(--pp-text-muted)]">
          Guardado neste aparelho. Outros PDVs da loja definem a própria configuração.
        </p>
      </div>
    </div>
  );
}
