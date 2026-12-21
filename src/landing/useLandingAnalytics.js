import { useEffect as useEfeito } from "react";
import { coletarInfoDispositivo as lerDadosDoDispositivo } from "../lib/accessControl/deviceInfo.js";

const URL_DA_COLETA = "/api/landing-analytics";
const CHAVE_DA_VISITA_ENVIADA = "pp_landing_view_sent";
const CHAVE_DO_VISITANTE = "pp_landing_visitor";
const INTERVALO_DO_SINAL_MS = 15000;
const ACAO_DE_INICIO = "start";

const ignorarFalha = () => {};
const caminhoAtual = () => window.location.pathname + window.location.search;
const origemDaVisita = () => document.referrer || null;
const idiomaDoNavegador = () => navigator.language;

// Tenta a ação principal; se ela lançar erro, devolve o resultado da alternativa.
const comAlternativa = (principal, alternativa) => {
  try { return principal(); } catch { return alternativa(); }
};

// Devolve o identificador já guardado ou cria e guarda um novo. Se o navegador
// bloquear o armazenamento, devolve null em vez de derrubar a página.
function identificadorGuardado(armazenamento, chave) {
  const lerOuCriar = () => {
    const guardado = armazenamento.getItem(chave);
    if (guardado) return guardado;
    const criado = crypto.randomUUID();
    armazenamento.setItem(chave, criado);
    return criado;
  };
  return comAlternativa(lerOuCriar, () => null);
}

// Conjunto completo de dados, enviado apenas no aviso de início da visita.
function dadosDeInicio(sessionId, startedAt) {
  const dispositivo = lerDadosDoDispositivo();
  return {
    action: ACAO_DE_INICIO,
    visitorId: identificadorGuardado(localStorage, CHAVE_DO_VISITANTE),
    ...{ sessionId, startedAt },
    path: caminhoAtual(),
    referrer: origemDaVisita(),
    deviceType: dispositivo.deviceType,
    deviceName: dispositivo.deviceName,
    os: dispositivo.os,
    browser: dispositivo.browser,
    browserVersion: dispositivo.browserVersion,
    screenWidth: window.screen?.width,
    screenHeight: window.screen?.height,
    language: idiomaDoNavegador(),
  };
}

// Conta só a raiz e só uma vez por sessão do navegador: a primeira chamada
// marca a visita como enviada e as seguintes devolvem false.
function registrarVisitaSeNova() {
  if (window.location.pathname !== "/") return false;
  if (sessionStorage.getItem(CHAVE_DA_VISITA_ENVIADA) === "1") return false;
  sessionStorage.setItem(CHAVE_DA_VISITA_ENVIADA, "1");
  return true;
}

// Funções de envio da visita. O início leva os dados completos; os outros
// avisos carregam só a identificação da sessão.
function criarAvisos(sessionId, startedAt) {
  const dadosDoInicio = dadosDeInicio(sessionId, startedAt);

  const avisar = (action) => {
    const conteudo = action === ACAO_DE_INICIO ? dadosDoInicio : { sessionId, startedAt };
    const opcoesDoEnvio = {
      method: "POST", keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...conteudo, action }),
    };
    return fetch(URL_DA_COLETA, opcoesDoEnvio).catch(ignorarFalha);
  };

  // O aviso de fim usa sendBeacon, que resiste ao fechamento da página; sem
  // ele, ou se falhar, vale o envio comum.
  const avisarFim = () => {
    const texto = JSON.stringify({ action: "end", sessionId, startedAt });
    const viaBeacon = () => navigator.sendBeacon(URL_DA_COLETA, new Blob([texto], { type: "application/json" }));
    comAlternativa(viaBeacon, () => avisar("end"));
  };

  return { avisar, avisarFim };
}

// Abre a medição da visita e devolve a função que a encerra.
function iniciarMedicao() {
  if (!registrarVisitaSeNova()) return;

  const idDaSessao = crypto.randomUUID();
  const instanteDeInicio = new Date().toISOString();
  const { avisar, avisarFim } = criarAvisos(idDaSessao, instanteDeInicio);

  avisar(ACAO_DE_INICIO);
  const temporizador = window.setInterval(() => avisar("heartbeat"), INTERVALO_DO_SINAL_MS);
  window.addEventListener("pagehide", avisarFim);
  const encerrar = () => {
    window.clearInterval(temporizador);
    window.removeEventListener("pagehide", avisarFim);
    avisarFim();
  };
  return encerrar;
}

/**
 * Mede a visita à página de apresentação: avisa quando começa, envia um sinal
 * de vida a cada 15 s enquanto a pessoa permanece e avisa quando ela sai. Conta
 * apenas na raiz ("/") e uma vez por sessão do navegador.
 */
export const useLandingAnalytics = () => {
  useEfeito(iniciarMedicao, []);
};
