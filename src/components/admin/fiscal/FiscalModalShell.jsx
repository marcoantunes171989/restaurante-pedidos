import { FileText } from "lucide-react";
import ModalCentral from "../../ModalCentral.jsx";

// Janela padrão dos formulários fiscais do administrativo (mesma janela central das demais telas).
export default function FiscalModalShell({ titulo, sub, erro, salvando, onFechar, onSalvar, podeSalvar, rotulo, children }) {
  return (
    <ModalCentral
      ariaLabel={titulo}
      icone={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true"><FileText className="h-[18px] w-[18px]" /></span>}
      titulo={titulo}
      subtitulo={sub}
      onFechar={onFechar}
      rodape={(
        <div className="space-y-2">
          {erro && <p className="text-xs font-semibold text-[#C81E4A]" role="alert">{erro}</p>}
          <div className="flex gap-2 sm:justify-end">
            <button type="button" onClick={onFechar} className="h-11 rounded-xl border border-[var(--pp-border)] bg-white px-5 text-[13px] font-semibold text-[#012E46] transition hover:bg-[#F7F9FA]">Cancelar</button>
            <button type="button" onClick={onSalvar} disabled={salvando || !podeSalvar}
              className="h-11 flex-1 rounded-xl border border-[#012E46] bg-[#012E46] px-5 text-[13px] font-semibold text-white transition hover:bg-[#0B4561] disabled:cursor-not-allowed disabled:border-[#CBD5DA] disabled:bg-[#E8EDF0] disabled:text-[#8798A1] sm:min-w-[12rem] sm:flex-none">
              {salvando ? "Salvando…" : rotulo}
            </button>
          </div>
        </div>
      )}
    >
      {children}
    </ModalCentral>
  );
}
