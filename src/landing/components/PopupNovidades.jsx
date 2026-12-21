import { useRef } from "react";
import { createPortal } from "react-dom";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock.js";
import { useFocusTrap } from "../../lib/useFocusTrap.js";
import { POPUP_NOVIDADES } from "../content";
import { useAberturaUnica, useFocoEEsc } from "./popup/comportamentoAnuncio";
import { CamadasDoAnuncio, NovidadesEmBreve, RodapeDoAnuncio, TopoDoAnuncio } from "./popup/PartesDoAnuncio";

/**
 * Anúncio "Em breve" da página inicial. Fecha no X, em "Agora não", no fundo
 * escuro, na tecla Esc ou ao clicar em "Quero saber mais".
 */
export default function PopupNovidades({ atrasoMs = POPUP_NOVIDADES.atrasoMs }) {
  const painelRef = useRef(null);
  const botaoFecharRef = useRef(null);
  const { aberto, fechar } = useAberturaUnica(painelRef, atrasoMs);

  useBodyScrollLock(aberto);
  useFocusTrap(painelRef, aberto);
  useFocoEEsc(aberto, fechar, botaoFecharRef);

  if (!aberto) { return null; }

  return createPortal(
    <CamadasDoAnuncio painelRef={painelRef} onFechar={fechar}>
      <TopoDoAnuncio botaoFecharRef={botaoFecharRef} onFechar={fechar} />
      <NovidadesEmBreve />
      <RodapeDoAnuncio onFechar={fechar} />
    </CamadasDoAnuncio>,
    document.body,
  );
}
