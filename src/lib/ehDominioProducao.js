// Telas que ainda só existem em homologação (ex.: Atualizar Produção, iFood) ficam escondidas
// no domínio de produção (pedidoprime.com.br e www.), mas aparecem em homologacao.pedidoprime.com.br.
export function ehDominioProducao() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return /(^|\.)pedidoprime\.com\.br$/i.test(host) && !host.startsWith("homologacao.");
}
