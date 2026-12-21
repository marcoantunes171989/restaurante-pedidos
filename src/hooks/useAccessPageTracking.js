import { useRef, useEffect } from "react";
import { iniciarPageStay, encerrarPageStay } from "../lib/accessControl/api.js";

/** Tempo de espera antes de tentar de novo, quando a sessão ainda está abrindo. */
const ESPERA_SESSAO_MS = 900;

// Grava quanto tempo o usuário logado fica em cada tela (screen_key).
// Ao mudar de tela, fecha o registro anterior e abre outro.
//
// @param {object|null} currentUser
// @param {{ screenKey?: string, screenLabel?: string, route?: string, contextKey?: string|number }} tela  dados da tela atual
export function useAccessPageTracking(currentUser, tela = {}) {
  const permanencia = useRef({ id: null, chave: "" });
  const dadosDaTela = tela || {};

  useEffect(() => {
    if (!currentUser?.id || !dadosDaTela.screenKey) { return undefined; }

    let cancelado = false;
    const estado = permanencia.current;
    const chave = `${dadosDaTela.screenKey}::${dadosDaTela.contextKey ?? "geral"}`;

    const registrar = () => iniciarPageStay({
      route: dadosDaTela.route,
      screenKey: dadosDaTela.screenKey,
      screenLabel: dadosDaTela.screenLabel,
    });

    // Fecha a permanência aberta sem esperar a resposta (aba oculta ou saída da tela).
    function fecharEmSegundoPlano() {
      const idAberto = estado.id;
      if (!idAberto) return;
      estado.id = null; // marca como fechado antes de avisar o servidor
      encerrarPageStay(idAberto).catch(() => {});
    }

    async function abrirPermanencia() {
      // Mesma tela já aberta (ex.: re-render): nada a fazer.
      if (estado.chave === chave && estado.id) return;
      if (estado.id) {
        try { await encerrarPageStay(estado.id); } catch { /* ignore */ }
        estado.id = null;
      }
      estado.chave = chave;
      let id = await registrar();
      // A sessão pode ainda estar iniciando (corrida com o heartbeat): tenta de novo.
      if (!id && !cancelado) {
        await new Promise((resolver) => setTimeout(resolver, ESPERA_SESSAO_MS));
        if (!cancelado) id = await registrar();
      }
      if (!cancelado && id) estado.id = id;
    }

    const aoMudarVisibilidade = () => {
      if (document.visibilityState === "hidden" && estado.id) fecharEmSegundoPlano();
      else if (document.visibilityState === "visible" && !estado.id && !cancelado) abrirPermanencia();
    };
    // Troca de empresa: o banco já fechou a permanência anterior, então só recomeça.
    const aoTrocarEmpresa = () => {
      estado.id = null;
      estado.chave = "";
      if (!cancelado) abrirPermanencia();
    };

    abrirPermanencia();
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    window.addEventListener("pp:access-context-changed", aoTrocarEmpresa);

    return () => {
      cancelado = true;
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
      window.removeEventListener("pp:access-context-changed", aoTrocarEmpresa);
      fecharEmSegundoPlano();
    };
  }, [currentUser?.id, dadosDaTela.screenKey, dadosDaTela.screenLabel, dadosDaTela.route, dadosDaTela.contextKey]);
}
