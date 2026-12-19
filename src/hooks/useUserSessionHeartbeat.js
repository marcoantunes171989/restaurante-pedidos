import { useEffect, useRef } from "react";
import { ACCESS_HEARTBEAT_MS } from "../lib/accessControl/constants.js";
import { escutarSessaoPropria, heartbeatSessaoAcesso, limparSessionToken } from "../lib/accessControl/api.js";
import {
  abrirSessaoDoAparelho,
  deveTrocarDeEmpresa,
  estadoInicialDoCiclo,
  motivoDaFalhaDeAbertura,
  motivoDoPulso,
} from "./sessaoAcesso/cicloDaSessao";

const callbacksDe = (opcoes) => ({
  aoRevogar: opcoes.onSessionRevoked,
  aoIniciar: opcoes.onSessionStarted,
  suprimirRevogacao: opcoes.shouldSuppressRevocation,
});

/**
 * Liga a sessão de acesso de um usuário logado e devolve o desligamento.
 * - abre/reativa a sessão do aparelho e passa a escutar a própria sessão (realtime);
 * - bate o pulso de presença no intervalo, ao focar a janela e ao voltar a ficar visível.
 *
 * O `ciclo` é mutado de propósito: uma abertura que termina depois do logout
 * ainda precisa escrever nele.
 */
function iniciarCicloDaSessao({ ciclo, callbacks, trackCompanyContext, lojaId }) {
  let cancelado = false;
  let pararRealtime = null;
  const encerrado = () => cancelado || ciclo.current.revogada;

  function revogar(motivo) {
    if (encerrado()) return;
    // O caller pode adiar a revogação: um logout LOCAL em andamento (o
    // encerrarSessaoAcesso() dele ainda precisa do ACCESS_SESSION_KEY e não
    // pode ganhar um segundo logout por cima), ou ainda não existir sessão
    // local pronta (login que não concluiu app_sessao_iniciar). Consultado na
    // hora, como função, para refletir o estado atual do App.jsx.
    const { suprimirRevogacao, aoRevogar } = callbacks.current;
    if (suprimirRevogacao?.()) return;
    ciclo.current.revogada = true;
    limparSessionToken();
    try { aoRevogar?.(motivo); } catch { /* ignore */ }
  }

  /** Avisa o caller que a sessão do aparelho está pronta; falha dele não atrapalha. */
  function avisarSessaoIniciada() {
    try { callbacks.current.aoIniciar?.(); } catch { /* ignore */ }
  }

  async function abrirSessao() {
    if (encerrado()) return;
    try {
      const contexto = trackCompanyContext ? (lojaId ?? null) : null;
      const trocarEmpresa = deveTrocarDeEmpresa(ciclo.current, trackCompanyContext, contexto);
      const sessionId = await abrirSessaoDoAparelho({ trocarEmpresa, contexto });
      if (sessionId) ciclo.current.contexto = contexto;
      ciclo.current.iniciada = true;
      if (encerrado()) return;
      // Só quando app_sessao_iniciar concluiu: troca de empresa não conta.
      if (sessionId && !trocarEmpresa) avisarSessaoIniciada();
      if (sessionId) pararRealtime = escutarSessaoPropria(sessionId, () => revogar("remote"));
    } catch (erro) {
      const motivo = motivoDaFalhaDeAbertura(erro);
      if (motivo) revogar(motivo);
    }
  }

  // O pulso segue mesmo com a aba em segundo plano: a sessão canônica tem TTL
  // curto (app_canonical_session_ttl_seconds) e uma aba aberta mas sem foco
  // (ex.: o admin ao lado do caixa) caía por inatividade. O pedido é pedir
  // login de novo só se a aba for FECHADA — nunca por tempo parado.
  async function pulso() {
    if (encerrado()) return;
    const resultado = await heartbeatSessaoAcesso();
    if (encerrado()) return;
    const motivo = motivoDoPulso(resultado);
    if (motivo) revogar(motivo);
  }

  const aoFocar = () => { pulso(); };
  const aoMudarVisibilidade = () => {
    if (document.visibilityState === "visible") pulso();
  };

  abrirSessao();
  const intervalo = setInterval(pulso, ACCESS_HEARTBEAT_MS);
  window.addEventListener("focus", aoFocar);
  document.addEventListener("visibilitychange", aoMudarVisibilidade);

  return function desligar() {
    cancelado = true;
    clearInterval(intervalo);
    if (pararRealtime) pararRealtime();
    window.removeEventListener("focus", aoFocar);
    document.removeEventListener("visibilitychange", aoMudarVisibilidade);
  };
}

/**
 * Mantém a sessão de acesso viva enquanto o usuário está logado.
 * - inicia/reativa a sessão ao montar
 * - realtime na própria sessão → logout IMEDIATO se admin encerrar/bloquear
 * - heartbeat periódico como fallback
 *
 * @param {object|null} currentUser
 * @param {{
 *   onSessionRevoked?: (motivo: string) => void,
 *   onSessionStarted?: () => void,
 *   shouldSuppressRevocation?: () => boolean,
 *   trackCompanyContext?: boolean,
 *   lojaId?: number|null,
 * }} [options]
 */
export function useUserSessionHeartbeat(currentUser, options = {}) {
  // Estado do ciclo. Um boot que termina depois do logout ainda escreve aqui
  // (por isso o objeto é mutado, nunca trocado por outro).
  const ciclo = useRef(estadoInicialDoCiclo());
  // Callbacks do caller: sempre os do último render (atualizados fora do render,
  // porque react-hooks/refs não permite escrever em ref durante o render).
  const callbacks = useRef(callbacksDe(options));
  useEffect(() => {
    callbacks.current = callbacksDe(options);
  });

  const { trackCompanyContext, lojaId } = options;
  useEffect(() => {
    if (!currentUser?.id) {
      Object.assign(ciclo.current, estadoInicialDoCiclo());
      return undefined;
    }
    return iniciarCicloDaSessao({ ciclo, callbacks, trackCompanyContext, lojaId });
  }, [currentUser?.id, trackCompanyContext, lojaId]);
}
