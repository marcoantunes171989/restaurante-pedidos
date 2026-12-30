import { Janela } from "../../components/caixa/ui.jsx";
import { CAMPO, FOCO, ROTULO } from "../../components/caixa/estilos.js";
import { ABAS_INICIAIS, filtroDaAbaInicial } from "./pdvConfigEstabelecimento";

/**
 * Configurações por estabelecimento (seção 10 da V3): aba inicial da central de
 * atendimento e modo balcão. `config` e `onSalvar` vêm de pdvConfigEstabelecimento.js.
 */
export default function PdvConfiguracoes({ config, onSalvar, onFechar }) {
  return (
    <div className="contents" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <Janela titulo="Configurações do PDV" testid="modal-config-pdv" camada="z-[128]" rodape={null} onFechar={onFechar}
        subtitulo="Guardado neste aparelho. Outros PDVs da loja definem a própria configuração.">
        <label className="block">
          <span className={ROTULO}>Aba inicial da lista de contas</span>
          <select value={filtroDaAbaInicial(config.abaInicial) === "todos" ? "aberto" : config.abaInicial} onChange={(e) => onSalvar?.({ abaInicial: e.target.value })}
            aria-label="Aba inicial da central de atendimento" className={CAMPO}>
            {ABAS_INICIAIS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>

        <button type="button" onClick={() => onSalvar?.({ modoBalcao: !config.modoBalcao })} aria-pressed={config.modoBalcao} data-testid="config-modo-balcao"
          className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${FOCO} ${config.modoBalcao ? "border-[#012E46] bg-[var(--pp-primary-soft)]" : "border-[var(--pp-border)] bg-white"}`}>
          <span>
            <span className="block text-sm font-semibold text-[var(--pp-text)]">Modo balcão</span>
            <span className="block text-xs text-[var(--pp-text-muted)]">Esconde a central e amplia a grade de itens.</span>
          </span>
          <span className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${config.modoBalcao ? "justify-end bg-[#012E46]" : "justify-start bg-[#D0D5DD]"}`}>
            <span className="h-5 w-5 rounded-full bg-white shadow" />
          </span>
        </button>
      </Janela>
    </div>
  );
}
