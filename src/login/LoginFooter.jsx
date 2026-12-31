import { linkWhatsappConsultor } from "../config/contato";
import { FORM as TEXTOS } from "./content";

const LINK_SUPORTE = linkWhatsappConsultor("Olá! Preciso de ajuda para acessar minha conta no Pedido Prime.");

/** Rodapé do login: volta ao site público e ajuda pelo WhatsApp. */
export default function LoginFooter({ onVoltar }) {
  return (
    <footer className="lg-pe">
      <button type="button" onClick={onVoltar} className="lg-link">{TEXTOS.voltarSite}</button>
      <a href={LINK_SUPORTE} target="_blank" rel="noopener noreferrer" className="lg-link">{TEXTOS.falarSuporte}</a>
    </footer>
  );
}
