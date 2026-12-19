import { useCallback, useEffect, useRef, useState } from "react";
import { ehPaginaInicial } from "../../utils";

const INTERVALO_DE_NOVA_TENTATIVA_MS = 1000;
const DIALOGO_MODAL = '[role="dialog"][aria-modal="true"]';

// Existe algum modal na tela além do próprio anúncio (ex.: formulário de contato)?
function haModalDeOutraOrigem(painel) {
  return Array.from(document.querySelectorAll(DIALOGO_MODAL)).some((no) => no !== painel);
}

/**
 * Decide quando o anúncio aparece: `atrasoMs` depois de a página inicial
 * carregar, e uma única vez por carregamento (o estado vive só em memória;
 * fechar não reabre, atualizar a página mostra de novo). Se houver outro
 * modal aberto, espera ele fechar.
 */
export function useAberturaUnica(painelRef, atrasoMs) {
  const [aberto, setAberto] = useState(false);
  const jaFoiMostrado = useRef(false);

  useEffect(() => {
    // Só a página inicial mostra o anúncio.
    if (!ehPaginaInicial(window.location.pathname)) return undefined;

    let relogio;
    const mostrar = () => {
      if (jaFoiMostrado.current) return;
      // Outro modal na tela: tenta de novo daqui a pouco, sem abrir por cima.
      if (haModalDeOutraOrigem(painelRef.current)) {
        relogio = setTimeout(mostrar, INTERVALO_DE_NOVA_TENTATIVA_MS);
        return;
      }
      jaFoiMostrado.current = true;
      setAberto(true);
    };
    relogio = setTimeout(mostrar, atrasoMs);
    return () => clearTimeout(relogio);
  }, [atrasoMs, painelRef]);

  const fechar = useCallback(() => setAberto(false), []);
  return { aberto, fechar };
}

// Com o anúncio aberto: foco no botão de fechar, Esc fecha e, ao sair, o foco
// volta para o elemento que o tinha antes.
export function useFocoEEsc(aberto, fechar, botaoFecharRef) {
  const quemTinhaFoco = useRef(null);

  useEffect(() => {
    if (!aberto) return undefined;
    quemTinhaFoco.current = document.activeElement;
    const adiarFoco = setTimeout(() => botaoFecharRef.current?.focus(), 0);
    const fecharComEsc = (evento) => {
      if (evento.key === "Escape") fechar();
    };
    document.addEventListener("keydown", fecharComEsc);
    return () => {
      clearTimeout(adiarFoco);
      document.removeEventListener("keydown", fecharComEsc);
      if (quemTinhaFoco.current instanceof HTMLElement) quemTinhaFoco.current.focus();
    };
  }, [aberto, fechar, botaoFecharRef]);
}
