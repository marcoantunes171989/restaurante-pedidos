import { formatCurrency } from "../lib/formatCurrency.js";
import { hojeISO } from "../lib/periodos.js";

const CLASSE_FUNDO = "fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4";
const CLASSE_CAIXA = "tema-claro-area w-full max-w-sm rounded-[1.75rem] border border-[var(--pp-border)] bg-white p-6 shadow-2xl";
const CLASSE_CAMPO_DATA = "mt-1 w-full rounded-xl border border-[var(--pp-border)] bg-white px-4 py-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/60";
const CLASSE_CANCELAR = "rounded-xl border border-[var(--pp-border)] bg-white px-5 py-2.5 text-sm font-semibold text-[#012E46]";
const CLASSE_CONFIRMAR = "rounded-xl border border-emerald-600 bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40";

// Janela que pede a data da baixa de um fechamento de convênio (migration 267).
// `baixa` = { fechamento, data } ou null (janela fechada).
export function ModalBaixaFechamento({ baixa, aoAlterarBaixa, aoConfirmar, formatarData }) {
  if (!baixa) return null;
  const { fechamento, data } = baixa;
  const fechar = () => aoAlterarBaixa(null);
  const trocarData = (e) => {
    const novaData = e.target.value;
    aoAlterarBaixa((atual) => ({ ...atual, data: novaData }));
  };
  return (
    <div className={CLASSE_FUNDO} onClick={fechar}>
      <div onClick={(e) => e.stopPropagation()} className={CLASSE_CAIXA}>
        <h3 className="text-lg font-semibold text-[var(--pp-text)]">Dar baixa no fechamento</h3>
        <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">
          Confirma que a empresa pagou {formatCurrency(fechamento.valorTotal)} (período {formatarData(fechamento.periodoInicio)} a {formatarData(fechamento.periodoFim)}). Todos os títulos vinculados sobem como pagos na conta do cliente, na data abaixo.
        </p>
        <label htmlFor="modal-baixa-fechamento-data-da-baixa" className="mt-4 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Data da baixa *</label>
        <input id="modal-baixa-fechamento-data-da-baixa" type="date" value={data} onChange={trocarData} max={hojeISO()} className={CLASSE_CAMPO_DATA} />
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={fechar} className={CLASSE_CANCELAR}>Cancelar</button>
          <button onClick={aoConfirmar} disabled={!data} className={CLASSE_CONFIRMAR}>Confirmar baixa</button>
        </div>
      </div>
    </div>
  );
}
