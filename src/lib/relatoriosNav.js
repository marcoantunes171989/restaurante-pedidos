// Navegação do módulo Relatórios: única fonte de ids, slugs e caminhos das 10 telas
// (a Visão geral e 9 subseções). A rota raiz é a Visão geral; /admin/relatorios/geral
// não existe. Nenhuma outra parte do app monta /admin/relatorios/<valor livre>: só os
// slugs desta lista valem. Sem React, sem Supabase e sem estado: apenas o contrato.

const RAIZ_RELATORIOS = "/admin/relatorios";

// Tela com slug: o caminho é sempre a raiz mais o slug.
const comSlug = (id, slug) => ({ id, slug, path: `${RAIZ_RELATORIOS}/${slug}` });

const TELAS_DE_RELATORIO = [
  { id: "geral", slug: null, path: RAIZ_RELATORIOS },
  comSlug("vendas", "vendas"),
  comSlug("canais", "controle-por-canal"),
  // Quanto cada PDV vendeu (migration 361 grava o PDV em cada pedido).
  comSlug("pdv", "vendas-por-pdv"),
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

// Mapa imutável id → { id, slug, path }, congelado nos dois níveis.
const entradasDoMapa = TELAS_DE_RELATORIO.map((tela) => [tela.id, Object.freeze({ ...tela })]);
export const RELATORIOS_NAV = Object.freeze(Object.fromEntries(entradasDoMapa));

/** Os 10 ids internos, na ordem das telas. */
export const RELATORIOS_IDS = Object.freeze(TELAS_DE_RELATORIO.map((tela) => tela.id));

/** Slugs de URL permitidos. Não inclui "geral", que não tem slug. */
export const RELATORIOS_SLUGS_PERMITIDOS = Object.freeze(telasComSlug.map((tela) => tela.slug));

// Caminho da tela a partir do id interno. Id desconhecido devolve null, nunca um caminho inventado.
export function rotaRelatorioPorId(id) {
  const tela = RELATORIOS_NAV[id];
  return tela === undefined || tela === null ? null : tela.path;
}

// Id interno a partir do slug da URL. Slug desconhecido (ou "geral") devolve null.
export function idRelatorioPorSlug(slug) {
  return typeof slug === "string" && slug ? idDoSlug.get(slug) || null : null;
}

// Id interno pelo caminho completo; caminho desconhecido devolve null.
export const idRelatorioPorPath = (path) => TELAS_DE_RELATORIO.find((item) => item.path === path)?.id ?? null;

// Verdadeiro só para um dos 10 ids reconhecidos.
export const ehIdRelatorioValido = (id) => Object.hasOwn(RELATORIOS_NAV, id);

// Verdadeiro só para um slug da lista permitida (exclui "geral").
export const ehSlugRelatorioValido = (slug) => typeof slug === "string" && idDoSlug.has(slug);

// Cópia da lista de slugs de URL permitidos.
export const slugsRelatoriosPermitidos = () => Array.from(RELATORIOS_SLUGS_PERMITIDOS);

/** Alguns relatórios dependem do que a loja vende: "Vendas por quilo" só aparece com produto por peso. */
export function relatorioVisivelNaLoja(id, { vendePorPeso = false } = {}) {
  if (id === "quilo") return vendePorPeso === true;
  return ehIdRelatorioValido(id);
}
