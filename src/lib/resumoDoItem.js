// Resumo das escolhas de um item do carrinho: opções, ingredientes retirados,
// adicionais e observação. Usado no carrinho e no resumo do fechamento.
export function resumoDoItem(item, vazio = "Sem observações") {
  const partes = [
    ...(item.selectedOptions || []).map((o) => o.nome),
    ...(item.removedIngredients || []).map((n) => `sem ${n}`),
    ...(item.extraIngredients || []).map((n) => `+ ${n}`),
    item.observation,
  ].filter(Boolean);
  if (item.comboId) partes.unshift(`Combo ${item.comboNome}`);
  return partes.length ? partes.join(" · ") : vazio;
}
