import { createPortal } from "react-dom";
import { useRef } from "react";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock.js";
import { useFocusTrap } from "../../lib/useFocusTrap.js";
import { POPUP_NOVIDADES } from "../content";
import { useAberturaUnica, useFocoEEsc } from "./popup/comportamentoAnuncio";
import { CamadasDoAnuncio, NovidadesEmBreve, RodapeDoAnuncio, TopoDoAnuncio } from "./popup/PartesDoAnuncio";

/**
 * Anúncio "Em breve" da página inicial. Ele fecha no X, em "Agora não", ao clicar
 * no fundo escuro, com a tecla Esc ou em "Quero saber mais".
 */
function PopupNovidades({ atrasoMs = POPUP_NOVIDADES.atrasoMs }) {
  const botaoFecharRef = useRef(null);
  const painelRef = useRef(null);
  const { aberto: visivel, fechar } = useAberturaUnica(painelRef, atrasoMs);

  useBodyScrollLock(visivel);
  useFocusTrap(painelRef, visivel);
  useFocoEEsc(visivel, fechar, botaoFecharRef);

  if (!visivel) { return null; }

  const destinoDoPortal = document.body;
  return createPortal(
    <CamadasDoAnuncio painelRef={painelRef} onFechar={fechar}>
      <TopoDoAnuncio botaoFecharRef={botaoFecharRef} onFechar={fechar} />
      <NovidadesEmBreve />
      <RodapeDoAnuncio onFechar={fechar} />
    </CamadasDoAnuncio>,
    destinoDoPortal,
  );
}

export default PopupNovidades;
