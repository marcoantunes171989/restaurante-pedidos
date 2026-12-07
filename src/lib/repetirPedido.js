// ════════════════════════════════════════════════════════════
//  Montagem de itens de carrinho a partir do cadastro ATUAL — usada
//  por "Pedir de novo" e pelas sugestões "Peça também" do cardápio.
//  Nada aqui confia no preço antigo do pedido: produto, opções e
//  adicionais são conferidos de novo no cadastro de hoje (e o servidor
//  recalcula tudo outra vez quando o pedido é enviado).
// ════════════════════════════════════════════════════════════

const gruposDoProduto = (produto, grupos = []) => grupos.filter((g) => g.produtoId === produto.id && g.ativo !== false);

/** Produto que pode ir direto ao carrinho, sem nenhuma escolha (opções, adicionais ou ingredientes). */
export function produtoEhSimples(produto, grupos = []) {
  return gruposDoProduto(produto, grupos).length === 0
    && (produto.adicionais || []).filter((a) => a && a.nome).length === 0
    && (produto.ingredients || []).length === 0;
}

/** Item de carrinho no mesmo formato entregue pela tela do produto. `promo` = { preco, original } ou null. */
export function itemDeCarrinho(produto, promo, { quantity = 1, selectedOptions = [], extraIngredients = [], removedIngredients = [], observation = "" } = {}) {
  const base = promo ? promo.preco : produto.price;
  const adicionais = (produto.adicionais || []).filter((a) => a && a.nome);
  const extrasTotal = adicionais.filter((a) => extraIngredients.includes(a.nome)).reduce((s, a) => s + (Number(a.preco) || 0), 0);
  const opcoesTotal = selectedOptions.reduce((s, o) => s + (Number(o.preco) || 0), 0);
  const ingredientes = produto.ingredients || [];
  return {
    ...produto,
    ...(promo ? { precoOriginal: promo.original, economiaUnit: promo.original - promo.preco } : {}),
    price: base + extrasTotal + opcoesTotal,
    quantity,
    selectedIngredients: ingredientes.filter((i) => !removedIngredients.includes(i)),
    removedIngredients,
    extraIngredients,
    selectedOptions,
    extraIngredientInput: "",
    observation,
  };
}

/**
 * Refaz os itens de um pedido antigo com o cadastro de hoje.
 * Devolve { itens, faltando }: `faltando` lista os nomes que não puderam entrar
 * (produto fora do cardápio/esgotado, ou escolha obrigatória que não existe mais).
 */
export function montarItensParaRepetir(pedido, { produtos = [], grupos = [], opcoes = [], promoDoProduto = () => null } = {}) {
  const itens = [];
  const faltando = [];
  for (const it of pedido?.items || []) {
    const produto = produtos.find((p) => (it.productId != null && p.id === it.productId) || p.name === it.name);
    if (!produto || produto.disponivel === false) { faltando.push(it.name); continue; }
    const gruposP = gruposDoProduto(produto, grupos);
    const opcoesValidas = (it.selectedOptions || []).map((o) => {
      const atual = opcoes.find((op) => op.ativo !== false && ((o.optionId != null && op.id === o.optionId) || (op.nome === o.nome && gruposP.some((g) => g.id === op.grupoId))));
      const grupo = atual && gruposP.find((g) => g.id === atual.grupoId);
      return grupo ? { grupo: grupo.nome, nome: atual.nome, preco: atual.precoDelta || 0, optionId: atual.id, grupoId: grupo.id } : null;
    }).filter(Boolean);
    const obrigatorioSemEscolha = gruposP.some((g) => g.obrigatorio && opcoesValidas.filter((o) => o.grupoId === g.id).length < (g.minSelect || 1));
    if (obrigatorioSemEscolha) { faltando.push(it.name); continue; }
    const nomesAdicionais = (produto.adicionais || []).filter((a) => a && a.nome).map((a) => a.nome);
    itens.push(itemDeCarrinho(produto, promoDoProduto(produto), {
      quantity: Math.max(1, Number(it.quantity) || 1),
      selectedOptions: opcoesValidas,
      extraIngredients: (it.extraIngredients || []).filter((n) => nomesAdicionais.includes(n)),
      removedIngredients: (it.removedIngredients || []).filter((n) => (produto.ingredients || []).includes(n)),
      observation: it.observation || "",
    }));
  }
  return { itens, faltando };
}
