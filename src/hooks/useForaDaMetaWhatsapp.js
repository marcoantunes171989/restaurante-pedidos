import { useEffect, useState } from "react";
import { whatsappAutomaticoApi } from "../lib/whatsappAutomatico";

// Alerta ao vivo: quantas conversas do WhatsApp esperam resposta além da meta da loja
// (migration 312). Vai no aviso do item "Atendimento" do menu. Lê pela RLS da 239 — só gestor
// vê; para os demais volta 0. Atualiza a cada 30 s, só com a aba visível. Fora do horário
// de atendimento (313) ninguém está atrasado: 0.
export function useForaDaMetaWhatsapp(lojaId, { intervaloMs = 30000, api = whatsappAutomaticoApi } = {}) {
  const [qtd, setQtd] = useState(0);
  useEffect(() => {
    if (!lojaId) return undefined;
    let vivo = true;
    const ler = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      Promise.resolve(api.contarForaDaMeta?.(lojaId)).then((r) => { if (vivo && r) setQtd(Number(r.qtd) || 0); }).catch(() => {});
    };
    ler();
    const t = setInterval(ler, intervaloMs);
    return () => { vivo = false; clearInterval(t); };
  }, [lojaId, intervaloMs, api]);
  return lojaId ? qtd : 0;
}
