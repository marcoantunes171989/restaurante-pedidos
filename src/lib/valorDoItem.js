/**
 * Centavos de um item: preço × quantidade, com meio centavo para cima, igual ao round() do banco
 * (migration 381). Multiplica em inteiros porque em decimal 10,10 × 0,350 dá 3,53 em vez de 3,54.
 */
export function centavosDoItem(preco, quantidade) {
  const p = Math.round((Number(preco) || 0) * 1e4);
  const q = Math.round((Number(quantidade) || 0) * 1e4);
  return Math.round((p * q) / 1e6);
}

/** Total dos itens em reais, com cada um arredondado ao centavo: a conta do caixa e do banco. */
export function somaDosItens(itens) {
  return (itens || []).reduce((s, it) => s + centavosDoItem(it?.price, it?.quantity), 0) / 100;
}
