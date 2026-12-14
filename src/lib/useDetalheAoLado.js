import { useEffect, useState } from "react";

// Só a partir de 1280px o detalhe fica ao lado da lista; abaixo disso abre na janela central (ModalCentral).
export function useDetalheAoLado() {
  const consulta = "(min-width: 1280px)";
  const [largo, setLargo] = useState(() => (typeof window.matchMedia === "function" ? window.matchMedia(consulta).matches : true));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia(consulta);
    const mudou = () => setLargo(mq.matches);
    mudou();
    mq.addEventListener?.("change", mudou);
    return () => mq.removeEventListener?.("change", mudou);
  }, []);
  return largo;
}
