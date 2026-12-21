import { ArrowLeft, ShieldCheck } from "lucide-react";
import { FORM as TEXTOS } from "./content";

const CLASSE_SELO = "flex items-center justify-center gap-1.5 text-[12.5px] text-[#6B7A8B]";
const CLASSE_VOLTAR =
  "inline-flex items-center gap-1.5 rounded text-[13px] font-medium text-[#012E46] transition hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]";

// ────────────────────────────────────────────────────────────
//  Rodapé do login: selo de segurança/LGPD (texto curto no celular) e volta
//  ao site público. Sem Termos/Privacidade enquanto as páginas não existem;
//  o suporte fica no topo da tela ("Precisa de ajuda?").
// ────────────────────────────────────────────────────────────
function LoginFooter({ onVoltar: aoVoltar }) {
  return (
    <div className="flex flex-col items-center gap-2.5 text-center">
      <p className={CLASSE_SELO}>
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#8A97A6]" aria-hidden="true" />
        <span className="hidden sm:inline">{TEXTOS.seguranca}</span>
        <span className="sm:hidden">{TEXTOS.segurancaCurta}</span>
      </p>
      <button type="button" onClick={aoVoltar} className={CLASSE_VOLTAR}>
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Voltar ao site
      </button>
    </div>
  );
}

export default LoginFooter;
