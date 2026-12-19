// Fluxo Admin → Operação Mobile: a navegação acontece SEMPRE na MESMA aba.
//
// Antes, no desktop, o item chamava `window.open(rota, "_blank", "noopener")`.
// Pela spec HTML, um contexto de navegação aberto com `noopener` perde o
// vínculo com o `opener` e cai num grupo de contextos novo, então o
// sessionStorage da aba original (inclusive o marcador `pp_sessao_ativa`) NÃO
// é herdado. A aba nova nascia "deslogada" mesmo com o JWT válido em
// localStorage, o app forçava `/login` e o pouso pós-credenciais nunca
// restaura a rota anterior (regra de segurança mantida de propósito em
// `aplicarLogin`). O usuário acabava em `/app/tablet` em vez de
// `/operacional`. Na mesma aba, sessionStorage e JWT continuam intactos e a
// rota cai direto em `/operacional`.
const ROTA_OPERACAO_MOBILE = "/operacional";

export const rotaOperacaoMobile = (origin) => origin + ROTA_OPERACAO_MOBILE;

export function abrirOperacaoMobile(loc = window.location) {
  const destino = rotaOperacaoMobile(loc.origin);
  loc.assign(destino);
}
