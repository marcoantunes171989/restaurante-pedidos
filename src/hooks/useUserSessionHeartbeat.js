import { useEffect, useRef } from "react";
import { ACCESS_HEARTBEAT_MS } from "../lib/accessControl/constants.js";
import {
  heartbeatSessaoAcesso,
  iniciarSessaoAcesso,
  limparSessionToken,
  escutarSessaoPropria,
  trocarContextoSessaoAcesso,
} from "../lib/accessControl/api.js";

/** Contexto de empresa ainda desconhecido (a sessão do aparelho não foi aberta). */
const SEM_CONTEXTO = "__unset__";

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
  const ciclo = useRef({ iniciada: false, revogada: false, contexto: SEM_CONTEXTO });
  // Callbacks do caller: sempre os do último render (atualizados fora do render,
  // porque react-hooks/refs não permite escrever em ref durante o render).
  const callbacks = useRef({
    aoRevogar: options.onSessionRevoked,
    aoIniciar: options.onSessionStarted,
    suprimirRevogacao: options.shouldSuppressRevocation,
  });
  useEffect(() => {
    callbacks.current = {
      aoRevogar: options.onSessionRevoked,
      aoIniciar: options.onSessionStarted,
      suprimirRevogacao: options.shouldSuppressRevocation,
    };
  });

  useEffect(() => {
    if (!currentUser?.id) {
      Object.assign(ciclo.current, { iniciada: false, revogada: false, contexto: SEM_CONTEXTO });
      return undefined;
    }

    let cancelado = false;
    let timer = null;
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
        // Só super admin acompanha a empresa em foco: trocar de empresa reaproveita
        // a sessão do aparelho em vez de abrir outra.
        const trocarEmpresa = options.trackCompanyContext
          && ciclo.current.iniciada
          && ciclo.current.contexto !== SEM_CONTEXTO
          && ciclo.current.contexto !== contexto;
        let sessionId = trocarEmpresa
          ? await trocarContextoSessaoAcesso(contexto)
          : await iniciarSessaoAcesso({ loginMethod: "password" });
        // app_sessao_iniciar abre a sessão do super admin sem empresa. Quando ele já
        // entra com uma empresa em foco, nada mais dispararia a troca: a sessão ficava
        // sem loja e sumia do Controle de Acessos dessa empresa. Amarra a sessão a ela
        // já na abertura (se a troca falhar, segue com a sessão aberta).
        if (sessionId && !trocarEmpresa && contexto != null) {
          sessionId = (await trocarContextoSessaoAcesso(contexto)) || sessionId;
        }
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
        if (erro?.code === "DEVICE_BLOCKED") revogar("blocked");
        else if (erro?.code === "MAINTENANCE_LOGIN_LOCKED") revogar("maintenance");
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
      if (resultado?.status === "closed" || resultado?.status === "expired") revogar("heartbeat");
      else if (resultado?.status === "maintenance") revogar("maintenance");
    }

    const aoFocar = () => { pulso(); };
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === "visible") pulso();
    };

    abrirSessao();
    timer = setInterval(pulso, ACCESS_HEARTBEAT_MS);
    window.addEventListener("focus", aoFocar);
    document.addEventListener("visibilitychange", aoMudarVisibilidade);

    return () => {
      cancelado = true;
      if (timer) clearInterval(timer);
      if (pararRealtime) pararRealtime();
      window.removeEventListener("focus", aoFocar);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, [currentUser?.id, options.trackCompanyContext, options.lojaId]);
}
