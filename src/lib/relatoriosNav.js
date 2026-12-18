/**
 * Navegação do módulo Relatórios: única fonte de ids, slugs e caminhos das 9
 * telas (Visão geral e 8 subseções). A rota raiz é a Visão geral: não existe
 * /admin/relatorios/geral. Nenhuma outra parte do app pode montar
 * /admin/relatorios/<valor livre>; só os slugs desta lista são válidos.
 *
 * Sem React, sem consulta ao Supabase e sem estado: só o contrato puro.
 */

const TELAS_DE_RELATORIO = [
  { id: "geral", slug: null, path: "/admin/relatorios" },
  { id: "vendas", slug: "vendas", path: "/admin/relatorios/vendas" },
  { id: "canais", slug: "controle-por-canal", path: "/admin/relatorios/controle-por-canal" },
  // Só aparece no menu de loja com produto "Vendido por peso" (ver relatorioVisivelNaLoja).
  { id: "quilo", slug: "vendas-por-quilo", path: "/admin/relatorios/vendas-por-quilo" },
  { id: "cupom", slug: "cupom-mesa-comanda", path: "/admin/relatorios/cupom-mesa-comanda" },
  { id: "estoque", slug: "estoque", path: "/admin/relatorios/estoque" },
  { id: "clientes", slug: "clientes", path: "/admin/relatorios/clientes" },
  { id: "permanencia", slug: "permanencia", path: "/admin/relatorios/permanencia" },
  { id: "satisfacao", slug: "satisfacao", path: "/admin/relatorios/satisfacao" },
];

const telasComSlug = TELAS_DE_RELATORIO.filter((tela) => tela.slug);

/** Mapa imutável id → { id, slug, path }, congelado nos dois níveis. */
export const RELATORIOS_NAV = Object.freeze(
  Object.fromEntries(TELAS_DE_RELATORIO.map((tela) => [tela.id, Object.freeze({ ...tela })])),
);

/** Os 9 ids internos, na ordem das telas. */
export const RELATORIOS_IDS = Object.freeze(TELAS_DE_RELATORIO.map((tela) => tela.id));

const idDoSlug = new Map(telasComSlug.map((tela) => [tela.slug, tela.id]));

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
