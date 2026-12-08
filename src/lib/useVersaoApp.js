import { useEffect, useState } from "react";
import { versaoRodando, versaoPublicada, versaoDesatualizada } from "./versaoApp.js";

/** Intervalo padrão entre conferências da versão publicada (o /sw.js tem poucos KB). */
export const INTERVALO_VERSAO_MS = 60 * 1000;

/**
 * { rodando, publicada, desatualizada }: confere ao abrir, a cada minuto e sempre que o app volta para a frente
 * (aba visível, janela focada, volta do "voltar/avançar" do navegador, internet de volta) — no iPhone/PWA o
 * app fica horas em segundo plano e os timers param; a volta para a frente é o momento que importa.
 * `rodandoForcado` existe só para testes.
 */
export function useVersaoApp({ intervaloMs = INTERVALO_VERSAO_MS, rodandoForcado } = {}) {
  const rodando = rodandoForcado || versaoRodando();
  const [publicada, setPublicada] = useState(null);
  useEffect(() => {
    if (rodando === "local") return undefined;
    let vivo = true;
    let ultima = 0;
    const checar = async () => {
      if (document.visibilityState === "hidden") return;
      const agora = Date.now();
      if (agora - ultima < 3000) return; // focus + visibilitychange chegam juntos: uma leitura só
      ultima = agora;
      const v = await versaoPublicada();
      if (vivo && v) setPublicada(v);
    };
    checar();
    const iv = setInterval(checar, intervaloMs);
    const eventosJanela = ["focus", "pageshow", "online"];
    document.addEventListener("visibilitychange", checar);
    eventosJanela.forEach((ev) => window.addEventListener(ev, checar));
    // O service worker novo avisa quando assume: confere na hora.
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : null;
    const onMsg = (e) => { if (e?.data?.type === "SW_ATIVADO") { ultima = 0; checar(); } };
    sw?.addEventListener?.("message", onMsg);
    return () => {
      vivo = false;
      clearInterval(iv);
      document.removeEventListener("visibilitychange", checar);
      eventosJanela.forEach((ev) => window.removeEventListener(ev, checar));
      sw?.removeEventListener?.("message", onMsg);
    };
  }, [rodando, intervaloMs]);
  return { rodando, publicada, desatualizada: versaoDesatualizada(rodando, publicada) };
}
