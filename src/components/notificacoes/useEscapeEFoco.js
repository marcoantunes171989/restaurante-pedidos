import { useEffect } from "react";

const SELETOR_PADRAO = "button, [tabindex]";

/**
 * Painel/janela aberto por um botão-gatilho: Escape chama `aoFechar`, o foco vai
 * para o primeiro elemento focável do painel ao abrir e volta ao gatilho ao fechar.
 * `adiarFoco` espera um ciclo do navegador (painel que só existe depois do portal).
 */
export function useEscapeEFoco({ ativo, aoFechar, gatilhoRef, painelRef, seletor = SELETOR_PADRAO, adiarFoco = false }) {
  useEffect(() => {
    if (!ativo) return undefined;
    const fecharComEscape = (evento) => {
      if (evento.key !== "Escape") return;
      evento.preventDefault(); // marca o Esc como usado: a tela por baixo não age
      aoFechar();
    };
    document.addEventListener("keydown", fecharComEscape);

    const focarPainel = () => painelRef.current?.querySelector(seletor)?.focus();
    let relogio = null;
    if (adiarFoco) relogio = setTimeout(focarPainel, 0);
    else focarPainel();

    const elementoDeOrigem = gatilhoRef.current;
    return () => {
      document.removeEventListener("keydown", fecharComEscape);
      if (relogio !== null) clearTimeout(relogio);
      elementoDeOrigem?.focus();
    };
    // aoFechar é recriado a cada render; só abrir/fechar reinicia o efeito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativo, gatilhoRef, painelRef]);
}
