import { useMemo, useState } from "react";
import { filtrosDe, ordenar, pesquisar } from "../../../components/painel/pesquisa.js";

const PRIMEIRAS = 10;
const A_CADA_VEZ = 30;

/** Busca, filtros, ordem e quantas linhas aparecem em uma tabela já carregada. `filtroInicial`: { coluna: valor }. */
export function useTabela({ colunas, linhas, combina }, filtroInicial) {
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState(filtroInicial || {});
  const [ordem, setOrdem] = useState(null); // { id, sentido }
  const [quantas, setQuantas] = useState(PRIMEIRAS);

  const achadas = useMemo(() => {
    const lista = pesquisar({ colunas, linhas, busca, filtros, combina });
    return ordem ? ordenar(lista, colunas.find((c) => c.id === ordem.id) || colunas[0], ordem.sentido) : lista;
  }, [colunas, linhas, busca, filtros, combina, ordem]);
  const opcoes = useMemo(() => filtrosDe(colunas, linhas), [colunas, linhas]);

  return {
    busca, filtros, ordem, achadas,
    visiveis: achadas.slice(0, quantas), faltam: Math.max(0, achadas.length - quantas), verMais: () => setQuantas(quantas + A_CADA_VEZ),
    pesquisando: !!busca.trim() || Object.values(filtros).some(Boolean),
    listaDeFiltros: opcoes.map((f) => ({ ...f, valor: filtros[f.id] || "", mudar: (v) => { setFiltros({ ...filtros, [f.id]: v }); setQuantas(PRIMEIRAS); } })),
    buscar: (v) => { setBusca(v); setQuantas(PRIMEIRAS); },
    limpar: () => { setBusca(""); setFiltros({}); setQuantas(PRIMEIRAS); },
    /** Número começa do maior; texto, do A. Clicar de novo inverte. */
    ordenarPor: (c, numero) => setOrdem(ordem?.id === c.id ? { id: c.id, sentido: -ordem.sentido } : { id: c.id, sentido: numero ? -1 : 1 }),
  };
}
