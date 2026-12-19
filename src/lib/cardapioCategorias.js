// Agrupamento e navegação das categorias do cardápio digital.
// Funções puras (sem React/DOM), usadas por src/CardapioPublico.jsx e
// testáveis sem simular scroll nem IntersectionObserver.

/** Id da aba "Todos": nunca colide com ids de banco ("42") nem com slugs ("cat-..."). */
export const CATEGORIA_TODOS = "todos";

const ORDEM_SEM_CATEGORIA = 9999;
const NOME_CATEGORIA_PADRAO = "Outros";
const PREFIXO_SLUG = "cat-";
const COLACAO = "pt-BR";

const compararTextos = (a, b) => a.localeCompare(b, COLACAO);

/**
 * Gera um identificador estável para categoria em texto livre
 * (tab_produtos.categoria não tem id): remove acentos, normaliza caixa,
 * espaços e símbolos. Ex.: "Promoções!" -> "cat-promocoes".
 */
export function slugify(nome) {
  const semAcento = String(nome || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  const corpo = semAcento
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${PREFIXO_SLUG}${corpo || "sem-nome"}`;
}

// Descobre a que grupo o produto pertence: pelo vínculo real (categoriaId,
// migration 068) ou, na falta dele, pelo texto da categoria.
function identificarGrupo(produto, categorias) {
  const lista = categorias || [];
  if (produto.categoriaId != null) {
    // bigint pode chegar como number ou string: compara sempre como texto.
    const cadastrada = lista.find((c) => String(c.id) === String(produto.categoriaId));
    return {
      chave: `id:${produto.categoriaId}`,
      id: String(produto.categoriaId),
      nome: cadastrada?.nome || produto.category || NOME_CATEGORIA_PADRAO,
      ordem: cadastrada?.ordem ?? ORDEM_SEM_CATEGORIA,
    };
  }
  const nomeTexto = produto.category || NOME_CATEGORIA_PADRAO;
  const cadastrada = lista.find((c) => c.nome === nomeTexto);
  return {
    chave: `nome:${nomeTexto}`,
    id: cadastrada ? String(cadastrada.id) : slugify(nomeTexto),
    nome: nomeTexto,
    ordem: cadastrada?.ordem ?? ORDEM_SEM_CATEGORIA,
  };
}

// Textos diferentes podem gerar o mesmo slug; o primeiro mantém o id e os
// seguintes ganham sufixo -2, -3... para não duplicar `key`/`id` no DOM.
function garantirIdsUnicos(grupos) {
  const usados = new Set();
  grupos.forEach((grupo) => {
    const base = grupo.id;
    let candidato = base;
    let sufixo = 2;
    while (usados.has(candidato)) candidato = `${base}-${sufixo++}`;
    usados.add(candidato);
    grupo.id = candidato;
  });
}

const compararProdutos = (a, b) =>
  (a.ordemExibicao ?? ORDEM_SEM_CATEGORIA) - (b.ordemExibicao ?? ORDEM_SEM_CATEGORIA) ||
  compararTextos(a.name, b.name);

const compararGrupos = (a, b) => a.ordem - b.ordem || compararTextos(a.nome, b.nome);

/**
 * Agrupa os produtos por categoria (vínculo real primeiro, texto como
 * fallback), ordena grupos por `ordem`/nome e produtos por
 * `ordemExibicao`/nome. Devolve [{ id, nome, produtos }] com ids únicos.
 */
export function agruparProdutosPorCategoria(produtos, categorias) {
  const grupos = new Map();
  (produtos || []).forEach((produto) => {
    const { chave, ...dados } = identificarGrupo(produto, categorias);
    if (!grupos.has(chave)) grupos.set(chave, { ...dados, produtos: [] });
    grupos.get(chave).produtos.push(produto);
  });

  const lista = [...grupos.values()];
  garantirIdsUnicos(lista);

  return lista.sort(compararGrupos).map((grupo) => ({
    id: grupo.id,
    nome: grupo.nome,
    produtos: [...grupo.produtos].sort(compararProdutos),
  }));
}

/** Itens do carrossel de categorias: "Todos" primeiro, depois os grupos na ordem recebida. */
export function montarListaCategorias(grupos) {
  const itens = (grupos || []).map(({ id, nome }) => ({ id, nome }));
  return [{ id: CATEGORIA_TODOS, nome: "Todos" }, ...itens];
}

/**
 * Categoria ativa pela rolagem: entre as seções que cruzam a linha de
 * referência (`idsNaFaixa`, um Set) vence a primeira na ordem do cardápio;
 * sem nenhuma, volta para "Todos".
 */
export function escolherCategoriaAtiva(grupos, idsNaFaixa) {
  const ativo = (grupos || []).find((grupo) => idsNaFaixa.has(grupo.id));
  return ativo ? ativo.id : CATEGORIA_TODOS;
}

/**
 * Posição de rolagem que deixa o alvo logo abaixo dos elementos fixos.
 * Calculada à mão (não por scrollIntoView, inconsistente entre navegadores
 * dentro de containers) e nunca negativa.
 */
export function calcularDestinoScroll({ rectTop, scrollAtual, stickyOffset }) {
  return Math.max(0, rectTop + scrollAtual - stickyOffset);
}
