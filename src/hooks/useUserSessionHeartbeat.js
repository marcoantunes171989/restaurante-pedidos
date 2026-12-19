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

  useEffect(() => {
    if (!currentUser?.id) {
      Object.assign(ciclo.current, estadoInicialDoCiclo());
      return undefined;
    }

    let cancelado = false;
    let intervalo = null;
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

    async function abrirSessao() {
      if (encerrado()) return;
      try {
        const contexto = options.trackCompanyContext ? (options.lojaId ?? null) : null;
        const trocarEmpresa = deveTrocarDeEmpresa(ciclo.current, options.trackCompanyContext, contexto);
        const sessionId = await abrirSessaoDoAparelho({ trocarEmpresa, contexto });
        if (sessionId) ciclo.current.contexto = contexto;
        ciclo.current.iniciada = true;
        if (encerrado()) return;
        // Avisa o caller que a sessão do aparelho está pronta, mas só quando
        // app_sessao_iniciar concluiu — troca de empresa não conta.
        if (sessionId && !trocarEmpresa) {
          try { callbacks.current.aoIniciar?.(); } catch { /* ignore */ }
        }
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
    intervalo = setInterval(pulso, ACCESS_HEARTBEAT_MS);
    window.addEventListener("focus", aoFocar);
    document.addEventListener("visibilitychange", aoMudarVisibilidade);

    return () => {
      cancelado = true;
      if (intervalo) clearInterval(intervalo);
      if (pararRealtime) pararRealtime();
      window.removeEventListener("focus", aoFocar);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, [currentUser?.id, options.trackCompanyContext, options.lojaId]);
}
