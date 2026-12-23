// Aviso de saída da sessão: quando a página está saindo (fechar a aba, fechar o navegador), o app
// avisa o servidor com a RPC app_sessao_avisar_saida (migration 365). O servidor NÃO encerra na hora:
// o mesmo evento (pagehide) dispara também no F5, e derrubar o operador do caixa a cada recarga seria
// pior que a sessão "ativa" por algumas horas. O servidor dá 5 minutos de graça; o pulso da sessão
// (45 s) da página recarregada cancela o aviso na prática.
//
// A chamada sai por fetch com `keepalive: true` (o navegador a termina mesmo com a página fechando) e
// usa o token de acesso GUARDADO antes: na hora de sair não dá para esperar `auth.getSession()`.
import { supabase } from "../supabase.js";
import { ACCESS_SESSION_KEY } from "./constants.js";

export const ROTA_AVISO_DE_SAIDA = "/rest/v1/rpc/app_sessao_avisar_saida";

/**
 * Dispara o aviso. Nunca lança: na saída da página não há como tratar erro.
 * @returns {boolean} true se a chamada saiu (não confirma que o servidor aceitou).
 */
export function enviarAvisoDeSaida({ url, chaveAnonima, accessToken, sessionToken, fetchFn = globalThis.fetch }) {
  if (!url || !chaveAnonima || !accessToken || !sessionToken || typeof fetchFn !== "function") return false;
  try {
    const resposta = fetchFn(`${String(url).replace(/\/+$/, "")}${ROTA_AVISO_DE_SAIDA}`, {
      method: "POST",
      keepalive: true,
      headers: {
        apikey: chaveAnonima,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_session_token: sessionToken }),
    });
    resposta?.catch?.(() => {});
    return true;
  } catch {
    return false;
  }
}

/**
 * Liga o aviso ao evento pagehide da janela. Páginas que vão para o cache de voltar/avançar
 * (`persisted`) continuam vivas e seguem batendo o pulso, então não avisam.
 * @param {object} opcoes
 * @param {EventTarget} [opcoes.janela]
 * @param {() => ({url, chaveAnonima, accessToken, sessionToken}|null)} opcoes.obterContexto
 * @param {typeof fetch} [opcoes.fetchFn]
 * @returns {() => void} desligar
 */
export function instalarAvisoDeSaida({ janela = globalThis.window, obterContexto, fetchFn }) {
  if (!janela?.addEventListener) return () => {};
  const aoSair = (evento) => {
    if (evento?.persisted) return;
    const contexto = obterContexto?.();
    if (contexto) enviarAvisoDeSaida({ ...contexto, fetchFn });
  };
  janela.addEventListener("pagehide", aoSair);
  return () => janela.removeEventListener("pagehide", aoSair);
}

/**
 * Versão do app: usa o cliente Supabase da aba, guarda o token de acesso a cada renovação e o token
 * da sessão de acesso desta aba. Só deve ser ligada com usuário logado.
 * @returns {() => void} desligar
 */
export function iniciarAvisoDeSaidaDaSessao() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const chaveAnonima = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!supabase?.auth || !url || !chaveAnonima) return () => {};

  let accessToken = null;
  let ativo = true;
  supabase.auth.getSession().then(({ data }) => { if (ativo) accessToken = data?.session?.access_token ?? accessToken; }).catch(() => {});
  const assinatura = supabase.auth.onAuthStateChange?.((_evento, sessao) => { accessToken = sessao?.access_token ?? null; });

  const desligarPagehide = instalarAvisoDeSaida({
    obterContexto: () => {
      let sessionToken = null;
      try { sessionToken = sessionStorage.getItem(ACCESS_SESSION_KEY); } catch { /* sem storage: sem aviso */ }
      return { url, chaveAnonima, accessToken, sessionToken };
    },
  });

  return () => {
    ativo = false;
    desligarPagehide();
    assinatura?.data?.subscription?.unsubscribe?.();
  };
}
