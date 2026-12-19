// Controle da tela cheia usado pelos painéis de TV (cozinha e painel de pedidos).

// iOS (Safari/Chrome) não oferece a Fullscreen API para elementos — só para
// vídeo. Lá, nenhum dos métodos abaixo existe e a chamada vira um no-op; a tela
// cheia de verdade vem do modo standalone ("Adicionar à Tela de Início").
export function entrarTelaCheia() {
  const raiz = document.documentElement;
  const solicitar =
    raiz.requestFullscreen ||
    raiz.webkitRequestFullscreen ||
    raiz.mozRequestFullScreen ||
    raiz.msRequestFullscreen;
  if (!solicitar) return;
  try {
    Promise.resolve(solicitar.call(raiz)).catch(() => {});
  } catch {
    /* ignora */
  }
}

export function sairTelaCheia() {
  const encerrar =
    document.exitFullscreen ||
    document.webkitExitFullscreen ||
    document.mozCancelFullScreen ||
    document.msExitFullscreen;
  if (encerrar && document.fullscreenElement) encerrar.call(document).catch(() => {});
}
