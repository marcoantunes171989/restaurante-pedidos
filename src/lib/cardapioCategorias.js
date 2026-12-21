// Agrupamento e navegação das categorias do cardápio digital.
// Funções puras (sem React/DOM), usadas por src/CardapioPublico.jsx e
// testáveis sem simular scroll nem IntersectionObserver.

/** Id da aba "Todos". Não colide com ids de banco ("42") nem com slugs ("cat-..."). */
export const CATEGORIA_TODOS = "todos";

const ORDEM_SEM_CATEGORIA = 9999;
const NOME_CATEGORIA_PADRAO = "Outros";
const PREFIXO_SLUG = "cat-";
const COLACAO = "pt-BR";

const compararTextos = (a, b) => a.localeCompare(b, COLACAO);

// Identificador estável para categoria em texto livre (tab_produtos.categoria não tem
// id): remove acentos e símbolos e uniformiza caixa e espaços. Ex.: "Promoções!" -> "cat-promocoes".
const FORA_DE_LETRA_E_NUMERO = /[^a-z0-9]+/g;

export function slugify(nome) {
  const corpo = String(nome || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(FORA_DE_LETRA_E_NUMERO, "-")
    .replace(/^-+|-+$/g, "");
  return PREFIXO_SLUG + (corpo || "sem-nome");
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

// Agrupa os produtos por categoria (vínculo real primeiro, texto como fallback),
// ordena grupos por `ordem`/nome e produtos por `ordemExibicao`/nome.
// Cada item devolvido é { id, nome, produtos }, com ids únicos.
export function agruparProdutosPorCategoria(produtos, categorias) {
  const grupos = new Map();
  for (const produto of produtos || []) {
    const { chave, ...dados } = identificarGrupo(produto, categorias);
    const grupo = grupos.get(chave) ?? { ...dados, produtos: [] };
    grupos.set(chave, grupo);
    grupo.produtos.push(produto);
  }

  const lista = Array.from(grupos.values());
  garantirIdsUnicos(lista);

  return lista.sort(compararGrupos).map((grupo) => ({
    id: grupo.id,
    nome: grupo.nome,
    produtos: [...grupo.produtos].sort(compararProdutos),
  }));
}

// Itens do carrossel: "Todos" vem primeiro e os grupos seguem na ordem recebida.
export function montarListaCategorias(grupos) {
  return [{ id: CATEGORIA_TODOS, nome: "Todos" }].concat((grupos || []).map(({ id, nome }) => ({ id, nome })));
}

// Categoria ativa pela rolagem: entre as seções que cruzam a linha de referência
// (`idsNaFaixa`, um Set), a primeira na ordem do cardápio vence; se nenhuma cruza, vale "Todos".
export function escolherCategoriaAtiva(grupos, idsNaFaixa) {
  const ativo = (grupos || []).find((grupo) => idsNaFaixa.has(grupo.id));
  return ativo === undefined ? CATEGORIA_TODOS : ativo.id;
}

// Posição de rolagem que deixa o alvo logo abaixo dos elementos fixos. Calculada à
// mão (scrollIntoView é inconsistente entre navegadores dentro de containers) e
// nunca negativa.
export function calcularDestinoScroll(medidas) {
  const { stickyOffset, rectTop, scrollAtual } = medidas;
  const destino = rectTop + scrollAtual - stickyOffset;
  return Math.max(0, destino);
}
