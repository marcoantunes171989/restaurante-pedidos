import { FileText } from "lucide-react";
import ModalCentral from "../../ModalCentral.jsx";
import { PrimeButton } from "../../Prime.jsx";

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
          {erro && <p className="text-xs font-semibold text-[var(--pp-danger)]" role="alert">{erro}</p>}
          <div className="flex gap-2 sm:justify-end">
            <PrimeButton onClick={onFechar} variante="ghost">Cancelar</PrimeButton>
            <PrimeButton onClick={onSalvar} disabled={!podeSalvar} carregando={salvando}
              className="flex-1 sm:min-w-[12rem] sm:flex-none">
              {salvando ? "Salvando…" : rotulo}
            </PrimeButton>
          </div>
        </div>
      )}
    >
      {children}
    </ModalCentral>
  );
}
