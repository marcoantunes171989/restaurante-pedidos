import { useEffect, useState } from "react";
import { whatsappAutomaticoApi } from "../lib/whatsappAutomatico";

// Contador de mensagens não lidas do WhatsApp da loja para o menu lateral
// (item "Atendimento WhatsApp"). Lê pela RLS da 239 — só gestor/admin vê;
// para os demais a leitura volta vazia e o contador fica em 0. Atualiza a
// cada 30 s, só com a aba visível.
export function useNaoLidasWhatsapp(lojaId, { intervaloMs = 30000, api = whatsappAutomaticoApi } = {}) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    if (!lojaId) return undefined;
    let vivo = true;
    const ler = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      api.contarNaoLidas(lojaId).then((n) => { if (vivo) setTotal(n); }).catch(() => {});
    };
    ler();
    const t = setInterval(ler, intervaloMs);
    return () => { vivo = false; clearInterval(t); };
  }, [lojaId, intervaloMs, api]);
  return lojaId ? total : 0;
}
