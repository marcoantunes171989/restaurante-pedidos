import { ArrowLeft, ShieldCheck } from "lucide-react";
import { FORM } from "./content";

// ════════════════════════════════════════════════════════════
//  Rodapé do login (Layout A · Premium Clara): selo de segurança/LGPD e
//  retorno ao site público. Termos de uso e Privacidade ficam de fora até
//  existirem essas páginas (sem links quebrados). O suporte fica no topo
//  ("Precisa de ajuda?", ver LoginPage).
// ════════════════════════════════════════════════════════════
export default function LoginFooter({ onVoltar }) {
  return (
    <div className="flex flex-col items-center gap-2.5 text-center">
      <p className="flex items-center justify-center gap-1.5 text-[12.5px] text-[#6B7A8B]">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#2F9E52]" aria-hidden="true" />
        <span className="hidden sm:inline">{FORM.seguranca}</span>
        <span className="sm:hidden">{FORM.segurancaCurta}</span>
      </p>
      <button type="button" onClick={onVoltar}
        className="inline-flex items-center gap-1.5 rounded text-[13px] font-medium text-[#012E46] transition hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Voltar ao site
      </button>
    </div>
  );
}
