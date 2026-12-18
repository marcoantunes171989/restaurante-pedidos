import { useEffect } from "react";
import { coletarInfoDispositivo } from "../lib/accessControl/deviceInfo.js";

const ENDERECO = "/api/landing-analytics";
const CHAVE_VISITA_ENVIADA = "pp_landing_view_sent";
const CHAVE_VISITANTE = "pp_landing_visitor";
const INTERVALO_DO_HEARTBEAT_MS = 15000;

// Identificador que sobrevive entre visitas: lê do armazenamento ou cria e
// guarda. Se o armazenamento estiver bloqueado, devolve null em vez de falhar.
function idGuardado(armazenamento, chave) {
  try {
    let id = armazenamento.getItem(chave);
    if (!id) {
      id = crypto.randomUUID();
      armazenamento.setItem(chave, id);
    }
    return id;
  } catch {
    return null;
  }
}

// Mede a visita à página de apresentação: avisa o início, manda um sinal a
// cada 15 s enquanto a pessoa está na página e avisa o fim ao sair. Só vale
// na raiz ("/") e uma vez por sessão do navegador.
export function useLandingAnalytics() {
  useEffect(() => {
    if (window.location.pathname !== "/") return;
    if (sessionStorage.getItem(CHAVE_VISITA_ENVIADA) === "1") return;
    sessionStorage.setItem(CHAVE_VISITA_ENVIADA, "1");

    const sessionId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    const aparelho = coletarInfoDispositivo();
    const inicio = {
      action: "start",
      visitorId: idGuardado(localStorage, CHAVE_VISITANTE),
      sessionId,
      startedAt,
      path: window.location.pathname + window.location.search,
      referrer: document.referrer || null,
      deviceType: aparelho.deviceType,
      deviceName: aparelho.deviceName,
      os: aparelho.os,
      browser: aparelho.browser,
      browserVersion: aparelho.browserVersion,
      screenWidth: window.screen?.width,
      screenHeight: window.screen?.height,
      language: navigator.language,
    };

    const enviar = (acao) => fetch(ENDERECO, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...(acao === "start" ? inicio : { sessionId, startedAt }), action: acao }),
      keepalive: true,
    }).catch(() => {});

    enviar("start");
    const heartbeat = window.setInterval(() => enviar("heartbeat"), INTERVALO_DO_HEARTBEAT_MS);

    // O aviso de fim usa sendBeacon, que sobrevive ao fechamento da página; se
    // ele não existir ou falhar, tenta o envio comum.
    const avisarFim = () => {
      const corpo = JSON.stringify({ action: "end", sessionId, startedAt });
      try {
        navigator.sendBeacon(ENDERECO, new Blob([corpo], { type: "application/json" }));
      } catch {
        enviar("end");
      }
    };

    window.addEventListener("pagehide", avisarFim);
    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener("pagehide", avisarFim);
      avisarFim();
    };
  }, []);
}
