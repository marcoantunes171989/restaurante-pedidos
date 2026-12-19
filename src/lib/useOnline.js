import { useEffect, useState } from "react";

// Conectividade real do aparelho, pela API nativa do navegador (nada inventado).
// Alimenta os selos "Operação em tempo real" da Central Operacional
// (src/pages/OperationalCentral.jsx) e de Pedidos
// (src/components/orders/OrdersHeader.jsx): só acendem com o aparelho de fato
// online e viram "offline" se a rede cair em campo (Wi-Fi da loja, 4G etc.).
const aparelhoOnline = () => typeof navigator === "undefined" || navigator.onLine;

export function useOnline() {
  const [online, setOnline] = useState(aparelhoOnline);

  useEffect(() => {
    const ligar = () => setOnline(true);
    const desligar = () => setOnline(false);
    window.addEventListener("online", ligar);
    window.addEventListener("offline", desligar);
    return () => {
      window.removeEventListener("online", ligar);
      window.removeEventListener("offline", desligar);
    };
  }, []);

  return online;
}
