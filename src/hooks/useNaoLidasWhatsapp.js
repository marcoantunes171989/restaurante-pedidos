import { useEffect, useState } from "react";
import { whatsappAutomaticoApi } from "../lib/whatsappAutomatico";

const ZERO = { atendimento: 0, funil: 0 };

// Contadores de mensagens não lidas do WhatsApp da loja para o menu lateral
// ("Atendimento" e, com separarFunil, "Funil de vendas"). Lê pela RLS da 239 — só
// gestor/admin vê; para os demais a leitura volta vazia e fica em 0. Atualiza a
// cada 30 s, só com a aba visível.
export function useNaoLidasWhatsapp(lojaId, { intervaloMs = 30000, api = whatsappAutomaticoApi, separarFunil = false } = {}) {
  const [total, setTotal] = useState(ZERO);
  useEffect(() => {
    if (!lojaId) return undefined;
    let vivo = true;
    const ler = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const leitura = separarFunil ? api.naoLidasSeparadas(lojaId) : api.contarNaoLidas(lojaId).then((n) => ({ atendimento: n, funil: 0 }));
      leitura.then((n) => { if (vivo) setTotal(n); }).catch(() => {});
    };
    ler();
    const t = setInterval(ler, intervaloMs);
    return () => { vivo = false; clearInterval(t); };
  }, [lojaId, intervaloMs, api, separarFunil]);
  return lojaId ? total : ZERO;
}
