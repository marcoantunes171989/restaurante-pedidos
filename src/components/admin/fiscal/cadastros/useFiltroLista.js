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
  const filtrados = itens.filter((x) => {
    const okBusca = textoDe(x).toLowerCase().includes(busca.toLowerCase());
    const okSit = situacao === "todos" || (situacao === "ativos" ? x.ativo !== false : x.ativo === false);
    return okBusca && okSit;
  });
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);
  return { busca, setBusca, situacao, setSituacao, pagina: paginaAtual, setPagina, totalPaginas, filtrados, visiveis, POR_PAGINA };
}
