// Busca, filtros e ordem das tabelas de Resultados. Funções puras.
import { normalizarBusca } from "../../../lib/buscaPedido.js";
import { tipoDe, valorDe } from "./formatos.js";

export const naTela = (colunas) => colunas.filter((c) => !c.soExcel);

/** As opções de cada filtro saem das próprias linhas; coluna com uma situação só não vira filtro. */
export function filtrosDe(colunas, linhas) {
  return colunas.filter((c) => c.filtro).map((c) => {
    const opcoes = [...new Set(linhas.map((l) => valorDe(c, l)).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "pt-BR", { numeric: true }));
    return { id: c.id, titulo: c.titulo, todos: c.todos || "todos", opcoes };
  }).filter((f) => f.opcoes.length > 1);
}

function contemTexto(colunas, linha, termo) {
  return colunas.some((c) => !tipoDe(c).z && normalizarBusca(valorDe(c, linha)).includes(termo));
}

/** `combina(linha, busca)`: regra própria da tela (pedido tem a busca completa do sistema). */
export function pesquisar({ colunas, linhas, busca = "", filtros = {}, combina }) {
  const termo = normalizarBusca(busca);
  const ativos = Object.entries(filtros).filter(([, v]) => v);
  return linhas.filter((l) => ativos.every(([id, v]) => valorDe(colunas.find((c) => c.id === id), l) === v)
    && (!termo || contemTexto(colunas, l, termo) || (combina ? combina(l, busca) : false)));
}

/** Sem valor vai sempre para o fim. `ordem`: a coluna pode ordenar por outro campo (data escrita ordena pela data). */
export function ordenar(linhas, coluna, sentido) {
  const de = coluna.ordem || ((l) => valorDe(coluna, l));
  return [...linhas].sort((a, b) => {
    const [x, y] = [de(a), de(b)];
    if (x == null || y == null) return (x == null) - (y == null);
    return sentido * (typeof x === "string" ? x.localeCompare(String(y), "pt-BR", { numeric: true }) : x - y);
  });
}

/** O que foi pesquisado, em pares [nome, valor], para o PDF e o Excel. */
export function criterios({ colunas, busca, filtros }) {
  const ativos = Object.entries(filtros).filter(([, v]) => v).map(([id, v]) => [colunas.find((c) => c.id === id).titulo, v]);
  return busca.trim() ? [["Busca", busca.trim()], ...ativos] : ativos;
}
