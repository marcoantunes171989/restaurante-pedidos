// Regras puras da lista de produtos (filtros, avisos e paginação), separadas da tela para poderem ser testadas.

export const POR_PAGINA = 12;

export const semFoto = (p, imagemPadrao = "") => !p.imageUrl || (!!imagemPadrao && p.imageUrl === imagemPadrao);
export const semParametroFiscal = (p) => p.lojaFiscalRegraId == null;

/** Estoque só interessa a quem controla ou já tem quantidade. */
export function situacaoEstoque(p) {
  const qtd = Number(p.estoque) || 0;
  if (p.controlaEstoque) return { texto: `Estoque ${qtd}`, baixo: qtd <= (Number(p.estoqueMinimo) || 5) };
  return qtd > 0 ? { texto: `Estoque ${qtd}`, baixo: false } : null;
}

export function canaisOcultos(p) {
  return [p.visivelTablet === false && "tablet", p.visivelQr === false && "QR", p.visivelExterno === false && "externo"].filter(Boolean);
}

export function paginar(lista = [], pagina = 1, porPagina = POR_PAGINA) {
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  const atual = Math.min(Math.max(1, pagina), total);
  return { itens: lista.slice((atual - 1) * porPagina, atual * porPagina), atual, total };
}
