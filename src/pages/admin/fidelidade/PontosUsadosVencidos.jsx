import { useEffect, useState } from "react";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { rotuloPeriodoSelecionado } from "../../../lib/periodos.js";
import { dataHora, intervaloIso, mensagemDoHistorico, textoDaNota, todasAsLinhas } from "../../../lib/relatorios/historicos.js";
import { GRUPOS_DE_PONTOS, buscarPontos, comSinal, dia, diaDoRelatorio, registrarVencimentos, rotuloDaLinha } from "../../../lib/relatorios/pontos.js";
import { Cartao } from "../../../components/painel/Cartao.jsx";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { Pares, Vazio } from "../../../components/painel/Pecas.jsx";
import { useConsulta } from "../relatorios/useConsulta.js";
import { abrirPdf, baixarExcel } from "../../../components/painel/exportar.js";
import { plural } from "../../../components/painel/formatos.js";
import Pesquisa from "../../../components/painel/Pesquisa.jsx";
import { Aviso, Botao } from "../../../components/painel/Pagina.jsx";
import HistoricoDoCliente from "./HistoricoDoCliente.jsx";

const TITULO = "Pontos usados e vencidos";
const UNIDADE = ["lançamento", "lançamentos"];
const quando = (l) => (l.grupo === "vencido" ? dia(l.quando) : dataHora(l.quando));
const origem = (l) => [l.vendaId ? [(l.pedidos || []).join(", "), textoDaNota(l.notas?.[0])].filter(Boolean).join(", ") : l.descricao, l.cupom && `cupom ${l.cupom}`].filter(Boolean).join(", ");
const COLUNAS = [
  { id: "cliente", titulo: "Cliente", de: (l) => l.cliente || "Não identificado", sub: (l) => l.telefone }, { id: "quando", titulo: "Data", de: quando }, { id: "situacao", titulo: "Situação", de: rotuloDaLinha }, { id: "origem", titulo: "De onde veio", de: origem },
  { id: "pontos", titulo: "Pontos", de: (l) => comSinal(l.pontos), forte: true }, { id: "valor", titulo: "Valor", tipo: "reais", de: (l) => l.valor }, { id: "telefone", titulo: "Telefone", de: (l) => l.telefone || "", soExcel: true },
];

/** Pontos usados e vencidos por data, cliente, nota e cupom. O banco calcula validade, vencimento e totais. */
export default function PontosUsadosVencidos({ supabase, lojaId, nomeLoja = "Restaurante" }) {
  const [periodo, setPeriodo] = useState("30");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [grupo, setGrupo] = useState("");
  const [digitado, setDigitado] = useState("");
  const [busca, setBusca] = useState("");
  const [quantas, setQuantas] = useState(20);
  const [cliente, setCliente] = useState(null);
  // A busca espera a pessoa parar de digitar.
  useEffect(() => { const espera = setTimeout(() => { setBusca(digitado); setQuantas(20); }, 400); return () => clearTimeout(espera); }, [digitado]);

  const filtro = () => ({ lojaId, ...intervaloIso(periodo, ini, fim), grupo, busca });
  // Antes de ler, o banco registra o que venceu desde a última visita.
  const { dados, erro, carregando, atualizar } = useConsulta(async () => {
    if (lojaId == null) return null;
    await registrarVencimentos(supabase, lojaId);
    return buscarPontos(supabase, { ...filtro(), pagina: 1, porPagina: quantas });
  }, JSON.stringify([lojaId, periodo, ini, fim, grupo, busca, quantas]));

  async function exportar(formato) {
    const linhas = await todasAsLinhas((p) => buscarPontos(supabase, { ...filtro(), ...p }));
    const pares = [["Período", rotuloPeriodoSelecionado(periodo, ini, fim)], ...(grupo ? [["Situação", GRUPOS_DE_PONTOS[grupo]]] : []), ...(busca ? [["Busca", busca]] : []), ["Encontrados", plural(linhas.length, UNIDADE)]];
    if (formato === "PDF") return abrirPdf({ titulo: TITULO, loja: nomeLoja, pares, colunas: COLUNAS, linhas });
    return baixarExcel(TITULO, [{ nome: "Pontos", colunas: COLUNAS, linhas }], [["Empresa", nomeLoja], ...pares]);
  }

  if (lojaId == null) return <Vazio titulo="Escolha uma empresa.">Os pontos são consultados por estabelecimento.</Vazio>;
  const r = dados?.resumo || {}, total = Number(dados?.total) || 0;
  const voltarAoComeco = (f) => (v) => { f(v); setQuantas(20); };
  return (
    <div aria-busy={carregando}>
      <div className="ge-aviso"><FiltroPeriodo valor={periodo} ini={ini} fim={fim} onMudar={voltarAoComeco(setPeriodo)} onIni={voltarAoComeco(setIni)} onFim={voltarAoComeco(setFim)} /></div>
      {erro ? <div className="dp-cartao"><Aviso aviso={{ tipo: "erro", texto: mensagemDoHistorico(erro) }} /><Botao variante="ghost" onClick={atualizar}>Tentar de novo</Botao></div>
        : dados?.ausente ? <div className="dp-cartao"><Vazio titulo="Ainda não disponível.">Aparece depois da atualização do banco de dados.</Vazio></div>
          : !dados ? <p className="dp-vazio">Carregando os pontos</p> : (
            <>
              <Pesquisa titulo={TITULO} apoio={plural(total, UNIDADE)} colunas={COLUNAS} linhas={dados.linhas || []} exportar={exportar} busca={digitado} buscar={setDigitado} dicaDaBusca="Cliente, pedido, nota ou cupom" rotuloDaBusca="Buscar pontos" carregando={carregando}
                filtros={[{ id: "grupo", titulo: "Situação", todos: "todas", valor: grupo, mudar: voltarAoComeco(setGrupo), opcoes: Object.entries(GRUPOS_DE_PONTOS) }]} abrir={(l) => setCliente(l.clienteId)} podeAbrir={(l) => l.clienteId != null} prefixoDeTeste="ponto-"
                noCelular={(l) => ({ detalhe: [`${rotuloDaLinha(l)}, ${quando(l)}`, origem(l), l.valor != null && reais(l.valor)].filter(Boolean).join(". "), ruim: l.grupo === "vencido" })} vazio="Nenhum ponto usado ou vencido. Mude o período ou a busca."
                mostrando={`${(dados.linhas || []).length} de ${total}`} verMais={(dados.linhas || []).length < total ? () => setQuantas(quantas + 40) : undefined} />
              <div className="op-tres">
                <Cartao titulo="No período"><Pares itens={[["Usados", inteiro(r.usados || 0), true], ["Em pagamentos", reais(Number(r.valorUsado) || 0)], ["Vencidos", inteiro(r.vencidos || 0)]]} /></Cartao>
                <Cartao titulo="Hoje"><Pares itens={[["Com os clientes", inteiro(r.emCirculacao || 0), true], ["Clientes com pontos", inteiro(r.clientes || 0)], ["Vencem em 30 dias", inteiro(r.aVencer || 0)]]} /></Cartao>
                <Cartao titulo="Por dia" vazio={!(dados.porDia || []).length}><ul className="op-itens op-rolagem">{(dados.porDia || []).map((d) => <li key={d.dia}><span>{diaDoRelatorio(d.dia)}</span><span>{[d.usados > 0 && plural(Number(d.usados), ["usado", "usados"]), d.vencidos > 0 && plural(Number(d.vencidos), ["vencido", "vencidos"])].filter(Boolean).join(", ") || "0"}</span></li>)}</ul></Cartao>
              </div>
            </>
          )}
      {cliente != null && <HistoricoDoCliente supabase={supabase} lojaId={lojaId} clienteId={cliente} onFechar={() => setCliente(null)} />}
    </div>
  );
}
