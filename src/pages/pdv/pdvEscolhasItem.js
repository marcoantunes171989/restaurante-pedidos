import { itemDeProduto } from "./pdvHelpers";

// ════════════════════════════════════════════════════════════════════════
//  Opções de um item no PDV (grupos de opções, adicionais e ingredientes
//  retirados) — as MESMAS regras do ProdutoModal do tablet/cardápio:
//  preço do item = preço do produto + adicionais + opções escolhidas.
//  Puro (sem React) para ser testado e usado ao lançar e ao editar o item.
// ════════════════════════════════════════════════════════════════════════

const porOrdem = (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0);

export function gruposDoProduto(produto, grupos = []) {
  return (grupos || []).filter((g) => g.produtoId === produto?.id && g.ativo !== false).sort(porOrdem);
}

export function opcoesDoGrupo(grupoId, opcoes = []) {
  return (opcoes || []).filter((o) => o.grupoId === grupoId && o.ativo !== false).sort(porOrdem);
}

export function adicionaisDoProduto(produto) {
  return (produto?.adicionais || []).filter((a) => a && a.nome);
}

/** O produto tem alguma escolha a fazer (grupo de opções, adicional ou ingrediente)? */
export function produtoTemOpcoes(produto, grupos = []) {
  return gruposDoProduto(produto, grupos).length > 0
    || adicionaisDoProduto(produto).length > 0
    || (produto?.ingredients || []).length > 0;
}

/** Primeiro grupo obrigatório que ainda não tem a escolha mínima (ou undefined). */
export function grupoObrigatorioFaltando(produto, grupos, escolhas = {}) {
  return gruposDoProduto(produto, grupos).find((g) => g.obrigatorio && (escolhas[g.id] || []).length < (g.minSelect || 1));
}

/** Liga/desliga uma opção respeitando o máximo do grupo (1 = escolha única). */
export function alternarOpcaoNoGrupo(escolhas, grupo, opcaoId) {
  const atual = escolhas[grupo.id] || [];
  const max = grupo.maxSelect ?? 1;
  let prox;
  if (atual.includes(opcaoId)) prox = atual.filter((x) => x !== opcaoId);
  else if (max <= 1) prox = [opcaoId];
  else if (atual.length >= max) prox = [...atual.slice(1), opcaoId];
  else prox = [...atual, opcaoId];
  return { ...escolhas, [grupo.id]: prox };
}

/** Monta o item gravado na conta a partir do produto e das escolhas. */
export function montarItemComOpcoes(produto, { grupos = [], opcoes = [] } = {}, { quantidade = 1, escolhas = {}, extras = [], removidos = [], observacao = "" } = {}) {
  const base = itemDeProduto(produto, quantidade);
  const adicionais = adicionaisDoProduto(produto);
  const extrasValidos = extras.filter((n) => adicionais.some((a) => a.nome === n));
  const extrasTotal = adicionais.filter((a) => extrasValidos.includes(a.nome)).reduce((s, a) => s + (Number(a.preco) || 0), 0);
  const selectedOptions = gruposDoProduto(produto, grupos).flatMap((g) => (escolhas[g.id] || []).map((oid) => {
    const o = opcoesDoGrupo(g.id, opcoes).find((op) => op.id === oid);
    return o ? { grupo: g.nome, nome: o.nome || "", preco: Number(o.precoDelta) || 0, optionId: oid, grupoId: g.id } : null;
  })).filter(Boolean);
  const opcoesTotal = selectedOptions.reduce((s, o) => s + o.preco, 0);
  const ingredientes = produto.ingredients || [];
  const removidosValidos = removidos.filter((n) => ingredientes.includes(n));
  return {
    ...base,
    price: Math.round((base.price + extrasTotal + opcoesTotal) * 100) / 100,
    selectedIngredients: ingredientes.filter((i) => !removidosValidos.includes(i)),
    removedIngredients: removidosValidos,
    extraIngredients: extrasValidos,
    selectedOptions,
    observation: String(observacao || "").trim(),
  };
}

/** Resumo das escolhas do item para a linha do carrinho. */
export function detalhesDoItem(it) {
  return [
    ...(it.selectedOptions || []).map((o) => o.nome),
    ...(it.removedIngredients || []).map((n) => `Sem ${n}`),
    ...(it.extraIngredients || []).map((n) => `+ ${n}`),
    it.observation,
  ].filter(Boolean).join(" · ");
}

/** Escolhas atuais de um item já na conta (para editar). */
export function escolhaDeItem(item) {
  const escolhas = {};
  for (const o of item?.selectedOptions || []) {
    if (o.grupoId == null) continue;
    escolhas[o.grupoId] = [...(escolhas[o.grupoId] || []), o.optionId];
  }
  return {
    quantidade: Math.max(1, Number(item?.quantity) || 1),
    escolhas,
    extras: [...(item?.extraIngredients || [])],
    removidos: [...(item?.removedIngredients || [])],
    observacao: item?.observation || "",
  };
}

/** Produto do cadastro a que o item da conta se refere (por id, senão por nome). */
export function produtoDoItem(item, products = []) {
  const pid = item?.productId ?? null;
  return (products || []).find((p) => pid != null && p.id === pid) || (products || []).find((p) => p.name === item?.name) || null;
}

const chaveDoItem = (it) => JSON.stringify([
  it.name,
  Number(it.price),
  it.observation || "",
  [...(it.extraIngredients || [])].sort(),
  [...(it.removedIngredients || [])].sort(),
  (it.selectedOptions || []).map((o) => o.optionId ?? o.nome).sort(),
]);

/** Dois itens iguais em tudo (produto, preço, opções, adicionais, retiradas e observação) podem somar quantidade. */
export function itensIguais(a, b) {
  return chaveDoItem(a) === chaveDoItem(b);
}

/** Soma `novo` à lista, juntando com um item igual se houver. Devolve { itens, indice }. */
export function somarItem(itens, novo) {
  const lista = [...itens];
  const i = lista.findIndex((it) => itensIguais(it, novo));
  if (i >= 0) {
    lista[i] = { ...lista[i], quantity: (Number(lista[i].quantity) || 0) + (Number(novo.quantity) || 1) };
    return { itens: lista, indice: i };
  }
  lista.push(novo);
  return { itens: lista, indice: lista.length - 1 };
}
