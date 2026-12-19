import { useEffect } from "react";
import { coletarInfoDispositivo } from "../lib/accessControl/deviceInfo.js";

const ENDERECO_DA_COLETA = "/api/landing-analytics";
const CHAVE_VISITA_JA_ENVIADA = "pp_landing_view_sent";
const CHAVE_DO_VISITANTE = "pp_landing_visitor";
const SINAL_DE_VIDA_A_CADA_MS = 15000;

// Lê o identificador guardado ou cria e guarda um novo. Com o armazenamento
// bloqueado pelo navegador, devolve null em vez de quebrar a página.
function identificadorGuardado(armazenamento, chave) {
  try {
    const existente = armazenamento.getItem(chave);
    if (existente) return existente;
    const novo = crypto.randomUUID();
    armazenamento.setItem(chave, novo);
    return novo;
  } catch {
    return null;
  }
}

// Dados completos enviados só no aviso de início da visita.
function dadosDeInicio(sessionId, startedAt) {
  const aparelho = coletarInfoDispositivo();
  return {
    action: "start",
    visitorId: identificadorGuardado(localStorage, CHAVE_DO_VISITANTE),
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
}

// Só a raiz conta, e uma vez por sessão do navegador: a primeira chamada marca
// a visita como enviada, as seguintes devolvem false.
function registrarVisitaSeNova() {
  if (window.location.pathname !== "/") return false;
  if (sessionStorage.getItem(CHAVE_VISITA_JA_ENVIADA) === "1") return false;
  sessionStorage.setItem(CHAVE_VISITA_JA_ENVIADA, "1");
  return true;
}

// Envios da visita. O início leva os dados completos; os demais só identificam a sessão.
function criarAvisos(sessionId, startedAt) {
  const inicio = dadosDeInicio(sessionId, startedAt);

  const avisar = (action) => {
    const dados = action === "start" ? inicio : { sessionId, startedAt };
    return fetch(ENDERECO_DA_COLETA, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...dados, action }),
      keepalive: true,
    }).catch(() => {});
  };

  // O fim usa sendBeacon, que sobrevive ao fechamento da página; se ele não
  // existir ou falhar, cai no envio comum.
  const avisarFim = () => {
    const corpo = JSON.stringify({ action: "end", sessionId, startedAt });
    try {
      navigator.sendBeacon(ENDERECO_DA_COLETA, new Blob([corpo], { type: "application/json" }));
    } catch {
      avisar("end");
    }
  };

  return { avisar, avisarFim };
}

/**
 * Mede a visita à página de apresentação: avisa o início, manda um sinal de
 * vida a cada 15 s enquanto a pessoa está na página e avisa o fim ao sair.
 * Só conta na raiz ("/") e uma vez por sessão do navegador.
 */
export function useLandingAnalytics() {
  useEffect(() => {
    if (!registrarVisitaSeNova()) return;

    const sessionId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    const { avisar, avisarFim } = criarAvisos(sessionId, startedAt);

    avisar("start");
    const sinalDeVida = window.setInterval(() => avisar("heartbeat"), SINAL_DE_VIDA_A_CADA_MS);
    window.addEventListener("pagehide", avisarFim);
    return () => {
      window.clearInterval(sinalDeVida);
      window.removeEventListener("pagehide", avisarFim);
      avisarFim();
    };
  }, []);
}
