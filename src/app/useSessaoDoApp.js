import { useEffect, useRef, useState } from "react";
import { restaurarSessaoDaAba } from "../lib/appLogin";
import { usandoSupabaseAuth } from "../lib/authMode";
import { fetchUsuarioPorEmail, getSessionEmail, logoutSupabaseAuth, verificarSessaoAuth } from "../lib/supabase";
import { limparSessionToken } from "../lib/accessControl/api";
import { MSG_SESSAO_ENCERRADA, MSG_SESSAO_SEM_CONEXAO } from "../lib/sessaoAuth";
import { forcarUrlLogin, limparRedirectPosLogin } from "../lib/appSessaoLogin";

const SERVICOS_DA_SESSAO = {
  usandoSupabaseAuth, getSessionEmail, logoutSupabaseAuth, verificarSessaoAuth,
  limparSessionToken, fetchUsuarioPorEmail, MSG_SESSAO_ENCERRADA, MSG_SESSAO_SEM_CONEXAO,
};

// Sem usuário autenticado a URL é sempre `/login`, inclusive no botão Voltar
// com o login já aberto (sem isso o reload reabria a tela anterior pela URL).
function useUrlDeLoginEnquantoDeslogado(usuario, sessaoConferida) {
  useEffect(() => {
    if (usuario || !sessaoConferida) return undefined;
    const voltarParaLogin = () => { limparRedirectPosLogin(); forcarUrlLogin(); };
    voltarParaLogin();
    window.addEventListener("popstate", voltarParaLogin);
    return () => window.removeEventListener("popstate", voltarParaLogin);
  }, [usuario, sessaoConferida]);
}

/**
 * Retoma a sessão ao atualizar a página (F5). Só retoma se a aba tiver o
 * marcador explícito (`pp_sessao_ativa` ou `pp_restore_once`); ter só o JWT
 * NÃO reabre a tela anterior. `sessaoConferida` impede a tela de login de
 * piscar enquanto a conferência acontece.
 *
 * `dependenciasTardias` devolve `{ setMessage, aplicarLogin }`, que o
 * componente só declara depois deste hook; é lida apenas dentro do efeito.
 */
export function useSessaoDoApp({ carregando, usuario, dbReady, usuarios, definirUsuarios, dependenciasTardias }) {
  const jaTentouRestaurarRef = useRef(false);
  const [sessaoConferida, setSessaoConferida] = useState(false);

  useEffect(() => {
    if (carregando || usuario || jaTentouRestaurarRef.current) return;
    jaTentouRestaurarRef.current = true;
    const { setMessage, aplicarLogin } = dependenciasTardias();
    void restaurarSessaoDaAba({
      dbReady, users: usuarios, setUsers: definirUsuarios, setMessage,
      setAuthResolved: setSessaoConferida, aplicarLogin,
      servicos: SERVICOS_DA_SESSAO,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tenta uma vez, quando a carga termina
  }, [carregando, dbReady, usuarios, usuario]);

  useUrlDeLoginEnquantoDeslogado(usuario, sessaoConferida);
  return { authResolved: sessaoConferida };
}
