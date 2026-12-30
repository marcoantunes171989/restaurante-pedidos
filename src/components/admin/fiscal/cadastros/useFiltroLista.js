import { useState } from "react";

// Filtro Ativos/Inativos + busca — reaproveitado pelas listas fiscais.
export function useFiltroLista(itens, textoDe) {
  const [busca, setBuscaRaw] = useState("");
  const [situacao, setSituacaoRaw] = useState("todos"); // todos | ativos | inativos
  const [pagina, setPagina] = useState(1);
  const POR_PAGINA = 10;
  // Reset da página feito nos próprios setters (evita setState em efeito).
  const setBusca = (v) => { setBuscaRaw(v); setPagina(1); };
  const setSituacao = (v) => { setSituacaoRaw(v); setPagina(1); };
  const daBusca = itens.filter((x) => textoDe(x).toLowerCase().includes(busca.toLowerCase()));
  const ativos = daBusca.filter((x) => x.ativo !== false);
  const inativos = daBusca.filter((x) => x.ativo === false);
  const filtrados = { ativos, inativos }[situacao] || daBusca;
  const contagem = { todos: daBusca.length, ativos: ativos.length, inativos: inativos.length };
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);
  return { busca, setBusca, situacao, setSituacao, pagina: paginaAtual, setPagina, totalPaginas, filtrados, contagem, visiveis, POR_PAGINA };
}

export const produtosEmUso = (n) => (n === 0 ? "nenhum produto" : `${n} ${n === 1 ? "produto" : "produtos"}`);
