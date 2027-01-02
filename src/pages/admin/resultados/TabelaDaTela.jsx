import { useEffect, useRef } from "react";
import { abrirPdf, baixarExcel } from "../../../components/painel/exportar.js";
import { plural } from "../../../components/painel/formatos.js";
import { criterios } from "../../../components/painel/pesquisa.js";
import { useTabela } from "./useTabela.js";
import Pesquisa from "../../../components/painel/Pesquisa.jsx";

/** A tabela de uma tela de Resultados ou do WhatsApp: busca, filtros, ordem e exportação. `sobre(semPeriodo)`: [["Empresa", …], ["Período", …]]. */
export default function TabelaDaTela({ tabela, filtroInicial, aba, sobre, abas, abrirLinha, aberta }) {
  const t = useTabela(tabela, filtroInicial);
  const quadro = useRef(null);
  // Veio de um aviso ("18 pedidos cancelados"): a tela abre já na lista. Depois do quadro, porque trocar de tela volta ao topo.
  useEffect(() => {
    if (!filtroInicial) return undefined;
    const espera = setTimeout(() => quadro.current?.scrollIntoView?.({ block: "start" }), 60);
    return () => clearTimeout(espera);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // No celular o detalhe ocupa a tela toda: ao fechar, a pessoa volta para a lista, e não para o topo.
  useEffect(() => {
    if (aberta == null) return undefined;
    const lista = quadro.current;
    const escondida = lista.offsetHeight === 0;
    return () => { if (escondida) requestAnimationFrame(() => lista.scrollIntoView?.({ block: "start" })); };
  }, [aberta]);
  const total = t.pesquisando ? undefined : tabela.total;

  function exportar(formato) {
    const pares = [...sobre(tabela.semPeriodo), ...criterios({ ...tabela, ...t }), ["Encontrados", plural(t.achadas.length, tabela.unidade)]];
    if (formato === "PDF") return abrirPdf({ titulo: tabela.titulo, loja: pares[0][1], pares: pares.slice(1), colunas: tabela.colunas, linhas: t.achadas, total });
    return baixarExcel(tabela.titulo, [{ nome: tabela.titulo, colunas: tabela.colunas, linhas: t.achadas, total }], pares);
  }

  return (
    <div ref={quadro} className="rs-ancora">
      <Pesquisa key={aba} titulo={tabela.titulo} colunas={tabela.colunas} linhas={t.visiveis} total={total} exportar={exportar} abas={abas}
        apoio={t.pesquisando ? `${plural(t.achadas.length, tabela.unidade)} na sua pesquisa` : `${plural(tabela.linhas.length, tabela.unidade)}${tabela.semPeriodo ? ", situação de agora" : ""}${tabela.aviso ? `. ${tabela.aviso}` : ""}`}
        busca={t.busca} buscar={tabela.linhas.length > 1 ? t.buscar : undefined} dicaDaBusca={tabela.busca} filtros={t.listaDeFiltros} limpar={t.pesquisando ? t.limpar : undefined}
        ordem={t.ordem} ordenarPor={t.ordenarPor} abrir={tabela.abre ? abrirLinha : undefined} podeAbrir={tabela.podeAbrir} aberta={aberta} noCelular={tabela.noCelular}
        vazio={tabela.linhas.length ? undefined : tabela.vazio || "Nada no período escolhido."} mostrando={`${t.visiveis.length} de ${t.achadas.length}`} verMais={t.faltam ? t.verMais : undefined} />
    </div>
  );
}
