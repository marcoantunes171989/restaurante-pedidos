import { ArrowLeft } from "lucide-react";
import { linkWhatsappConsultor } from "../config/contato";
import { FORM as TEXTOS } from "./content";

const LINK_SUPORTE = linkWhatsappConsultor("Olá! Preciso de ajuda para acessar minha conta no Pedido Prime.");

const CLASSE_LINK =
  "inline-flex min-h-[40px] items-center gap-1.5 rounded px-1 font-semibold text-[#012E46] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]";

/** Rodapé do login: ajuda pelo WhatsApp e volta ao site público. */
function LoginFooter({ onVoltar }) {
  return (
    <footer className="mt-8 flex flex-col items-center text-center text-[13px] text-[#5B6B7C]">
      <p className="flex items-center gap-1">
        {TEXTOS.ajuda}
        <a href={LINK_SUPORTE} target="_blank" rel="noopener noreferrer" className={CLASSE_LINK}>
          {TEXTOS.falarSuporte}
        </a>
      </p>
      <button type="button" onClick={onVoltar} className={CLASSE_LINK}>
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {TEXTOS.voltarSite}
      </button>
    </footer>
  );
}

export default LoginFooter;
