import { useEffect, useState } from "react";

// Conectividade real do aparelho, pela API nativa do navegador (nada inventado).
// Alimenta os selos "Operação em tempo real" da Central Operacional
// (src/pages/OperationalCentral.jsx) e de Pedidos
// (src/components/orders/OrdersHeader.jsx): acendem só com o aparelho
// realmente online e passam a "offline" de verdade se a rede cair em campo
// (Wi-Fi da loja, 4G etc.).
export function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);

  useEffect(() => {
    const ficouOnline = () => setOnline(true);
    const ficouOffline = () => setOnline(false);
    window.addEventListener("online", ficouOnline);
    window.addEventListener("offline", ficouOffline);
    return () => {
      window.removeEventListener("online", ficouOnline);
      window.removeEventListener("offline", ficouOffline);
    };
  }, []);

  return online;
}
