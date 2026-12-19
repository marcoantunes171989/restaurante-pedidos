/**
 * Navegação do módulo Relatórios: fonte única de ids, slugs e caminhos das 9
 * telas (a Visão geral e 8 subseções). A rota raiz é a Visão geral, e
 * /admin/relatorios/geral não existe. Nenhuma outra parte do app pode montar
 * /admin/relatorios/<valor livre>: só os slugs desta lista são válidos.
 *
 * Sem React, sem Supabase e sem estado: é só o contrato puro.
 */

const RAIZ_RELATORIOS = "/admin/relatorios";

// Tela com slug: o caminho é sempre a raiz mais o slug.
const comSlug = (id, slug) => ({ id, slug, path: `${RAIZ_RELATORIOS}/${slug}` });

const TELAS_DE_RELATORIO = [
  { id: "geral", slug: null, path: RAIZ_RELATORIOS },
  comSlug("vendas", "vendas"),
  comSlug("canais", "controle-por-canal"),
  // Só aparece no menu das lojas com produto "Vendido por peso" (ver relatorioVisivelNaLoja).
  comSlug("quilo", "vendas-por-quilo"),
  comSlug("cupom", "cupom-mesa-comanda"),
  comSlug("estoque", "estoque"),
  comSlug("clientes", "clientes"),
  comSlug("permanencia", "permanencia"),
  comSlug("satisfacao", "satisfacao"),
];

const telasComSlug = TELAS_DE_RELATORIO.filter((tela) => tela.slug);
const idDoSlug = new Map(telasComSlug.map((tela) => [tela.slug, tela.id]));

/** Mapa imutável id → { id, slug, path }, congelado nos dois níveis. */
export const RELATORIOS_NAV = Object.freeze(
  Object.fromEntries(TELAS_DE_RELATORIO.map((tela) => [tela.id, Object.freeze({ ...tela })])),
);

/** Os 9 ids internos, na ordem das telas. */
export const RELATORIOS_IDS = Object.freeze(TELAS_DE_RELATORIO.map((tela) => tela.id));

/** Slugs de URL permitidos. Não inclui "geral", que não tem slug. */
export const RELATORIOS_SLUGS_PERMITIDOS = Object.freeze(telasComSlug.map((tela) => tela.slug));

/** Caminho da tela pelo id interno; id desconhecido devolve null (nunca um caminho inventado). */
export function rotaRelatorioPorId(id) {
  const tela = RELATORIOS_NAV[id];
  return tela ? tela.path : null;
}

/** Id interno pelo slug da URL; slug desconhecido (ou "geral") devolve null. */
export function idRelatorioPorSlug(slug) {
  if (typeof slug !== "string" || !slug) return null;
  return idDoSlug.get(slug) || null;
}

/** Id interno pelo caminho completo; caminho desconhecido devolve null. */
export function idRelatorioPorPath(path) {
  const tela = TELAS_DE_RELATORIO.find((item) => item.path === path);
  return tela ? tela.id : null;
}

/** Verdadeiro só para um dos 9 ids reconhecidos. */
export function ehIdRelatorioValido(id) {
  return Object.prototype.hasOwnProperty.call(RELATORIOS_NAV, id);
}

/** Verdadeiro só para um slug da lista permitida (exclui "geral"). */
export function ehSlugRelatorioValido(slug) {
  return typeof slug === "string" && idDoSlug.has(slug);
}

/** Cópia da lista de slugs de URL permitidos. */
export function slugsRelatoriosPermitidos() {
  return [...RELATORIOS_SLUGS_PERMITIDOS];
}

/** Alguns relatórios dependem do que a loja vende: "Vendas por quilo" só aparece com produto por peso. */
export function relatorioVisivelNaLoja(id, { vendePorPeso = false } = {}) {
  if (id === "quilo") return vendePorPeso === true;
  return ehIdRelatorioValido(id);
}
