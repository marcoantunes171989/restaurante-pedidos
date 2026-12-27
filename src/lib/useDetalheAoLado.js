import { useEffect, useState } from "react";

/** A janela tem pelo menos `minimo` px de largura? Para montar só a versão da tela que será vista. */
export function useLarguraMinima(minimo) {
  const consulta = `(min-width: ${minimo}px)`;
  const [largo, setLargo] = useState(() => (typeof window.matchMedia === "function" ? window.matchMedia(consulta).matches : true));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia(consulta);
    const mudou = () => setLargo(mq.matches);
    mudou();
    mq.addEventListener?.("change", mudou);
    return () => mq.removeEventListener?.("change", mudou);
  }, [consulta]);
  return largo;
}

// Só a partir de 1280px o detalhe fica ao lado da lista; abaixo disso abre na janela central (ModalCentral).
export const useDetalheAoLado = () => useLarguraMinima(1280);
