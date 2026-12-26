// Relatório de permanência: quanto tempo cada atendimento (comanda ou mesa)
// ficou aberto até o pagamento, por faixa, dia da semana e horário, com busca,
// filtros, ordenação e a janela de detalhe de cada comanda.
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Clock, Download, Hourglass, Printer, Repeat, SlidersHorizontal, Snowflake, Wallet } from "lucide-react";
import { BarraDeAcoes, BotaoAcao, Cartao, Dado, GradeIndicadores, GraficoColunas, Indicador } from "../../components/graficos/Graficos.jsx";
import Paginacao from "../../components/Paginacao.jsx";
import { ORDENAR_CABECALHO } from "../../lib/estilosAdmin.js";
import { formatarDuracaoMin } from "../../lib/duracaoMin.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { rotuloComanda } from "../../lib/numeroPedido.js";
import { chaveDia, mediana, percentil, rotuloComparacao } from "../../lib/relatorios/analiseVendas.js";
import { CupomNaoFiscalModal } from "./CupomNaoFiscalModal.jsx";
import { ModalDetalheComanda } from "./DetalheDaComanda.jsx";
import { ModalVisualizarCupom } from "./cupomVisual.jsx";
import { mapaDeCustos } from "./cupomAnalise.js";
import { BadgeEstoque } from "./emblemas.jsx";
import { CAMPO_FILTRO } from "./estilosDosRelatorios.js";
import { DropdownSelect } from "./menusFlutuantes.jsx";
import {
  FAIXAS_DE_PERMANENCIA, FILTROS_DE_PERMANENCIA_VAZIOS, atendimentosDoPeriodo, comparativoComAnterior, csvDaPermanencia,
  dataHoraCurta, filtrarAtendimentos, filtrosDePermanenciaAtivos, giroDasMesas, historicoDoCliente, horariosDePermanencia,
  htmlDaPermanencia, media, mediaDePreparoDosPedidos, ordenarAtendimentos, permanenciaPorDiaDaSemana, permanenciaPorHora,
  textoPicoDeFaturamento,
} from "./permanenciaAnalise.js";

const CLASSE_DO_CAMPO = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs text-[var(--pp-text-body)] outline-none transition focus:border-[#012E46]";
const CLASSE_DO_ROTULO = "mb-1 block text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
const CLASSE_DO_SELETOR = `${CLASSE_DO_CAMPO} flex items-center justify-between text-left`;
const COLUNAS_DA_TABELA = [
  ["comanda", "Comanda"], ["mesa", "Mesa/Canal"], ["inicio", "Abertura"], ["fim", "Fechamento"],
  ["minutos", "Permanência"], ["valor", "Valor"], ["ticketMedio", "Ticket médio"], ["itens", "Itens"], ["status", "Status"],
];
const OPCOES_DE_STATUS = [{ valor: "todos", rotulo: "Todos" }, { valor: "normal", rotulo: "Normal" }, { valor: "atencao", rotulo: "Atenção" }, { valor: "critico", rotulo: "Crítico" }];
const COR_DO_TEMPO = { critico: "#C81E4A", atencao: "#F38525" };

const arredondado = (min) => formatarDuracaoMin(Math.round(min));
const eixoDoTempo = (v) => (v >= 120 ? `${Math.round(v / 60)}h` : `${v}min`);
const rotuloDaFaixa = (r) => r.replace(" min", "").replace("Acima de ", "> ").replace("Até ", "≤ ");

function CampoDoFiltro({ rotulo, children }) {
  return <div><label className={CLASSE_DO_ROTULO}>{rotulo}</label>{children}</div>;
}

function PainelDeFiltros({ filtros, definir, limpar, ativos, mesas, canais }) {
  const seletor = (chave, rotulo, valor, aoEscolher, opcoes) => (
    <CampoDoFiltro rotulo={rotulo}>
      <DropdownSelect ariaLabel={rotulo} valor={valor} onSelecionar={aoEscolher} className={CLASSE_DO_SELETOR} opcoes={opcoes} />
    </CampoDoFiltro>
  );
  return (
    <div className="pp-anim-fade mt-3 grid gap-3 border-t border-[#F1F5F9] pt-3 sm:grid-cols-2 lg:grid-cols-4">
      {seletor("mesa", "Mesa", filtros.mesa || "todas", (v) => definir("mesa", v === "todas" ? "" : v),
        [{ valor: "todas", rotulo: "Todas" }, ...mesas.map((m) => ({ valor: String(m), rotulo: String(m) }))])}
      {seletor("canal", "Canal", filtros.canal, (v) => definir("canal", v), [{ valor: "todos", rotulo: "Todos" }, ...canais.map((c) => ({ valor: c, rotulo: c }))])}
      {seletor("status", "Status", filtros.status, (v) => definir("status", v), OPCOES_DE_STATUS)}
      {seletor("faixa", "Faixa de permanência", filtros.faixa, (v) => definir("faixa", v),
        [{ valor: "todas", rotulo: "Todas" }, ...FAIXAS_DE_PERMANENCIA.map((f) => ({ valor: f.rotulo, rotulo: f.rotulo }))])}
      {ativos && (
        <button onClick={limpar} className="self-end text-left text-[11px] font-semibold text-[#012E46] hover:text-[#012E46] sm:col-span-2 lg:col-span-4">✕ Limpar filtros</button>
      )}
    </div>
  );
}

function IndicadoresDePermanencia({ lista, mediaGeral, mediana: medianaMin, p90, medianaAtePagamento, giro, comparativo, periodo, fechadosOutroDia }) {
  return (
    <GradeIndicadores colunas={6}>
      <Indicador rotulo="Permanência média" valor={lista.length ? arredondado(mediaGeral) : "—"} icone={Clock}
        variacao={comparativo?.variacaoMedia} comparadoA={rotuloComparacao(periodo)} inverter detalhe={`${lista.length} atendimento(s) pagos`} />
      <Indicador rotulo="Mediana" valor={medianaMin == null ? "—" : arredondado(medianaMin)} icone={Hourglass}
        detalhe={p90 == null ? null : `9 em cada 10 fecham em até ${arredondado(p90)}`} />
      <Indicador rotulo="Do pronto ao pagamento" valor={medianaAtePagamento != null ? arredondado(medianaAtePagamento) : "—"} icone={Wallet} detalhe="Mediana por atendimento" />
      <Indicador rotulo="Giro por mesa" valor={giro.giroMedio != null ? `${giro.giroMedio.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×` : "—"} icone={Repeat} detalhe="Atendimentos por mesa usada" />
      <Indicador rotulo="Intervalo entre atendimentos" valor={giro.intervaloMedio != null ? arredondado(giro.intervaloMedio) : "—"} icone={Snowflake} detalhe="Mesma mesa, no mesmo dia" />
      <Indicador rotulo="Pagos em outro dia" valor={fechadosOutroDia.toLocaleString("pt-BR")} icone={AlertTriangle} alerta={fechadosOutroDia > 0}
        detalhe={fechadosOutroDia ? "Contas que ficaram abertas e aumentam a média" : "Todos pagos no mesmo dia"} />
    </GradeIndicadores>
  );
}

function GraficosDePermanencia({ distribuicao, dias, horarios, textoPico }) {
  const detalheDaQuantidade = (d) => `${d.qtd} atendimento(s)`;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Cartao titulo="Quanto tempo leva" descricao="Atendimentos por faixa de permanência">
        <GraficoColunas formatar={(v) => `${v} atendimento(s)`} formatarEixo={(v) => v} rotuloMaior="Faixa mais comum"
          dados={distribuicao.map((f) => ({ rotulo: rotuloDaFaixa(f.label), valor: f.valor }))} />
      </Cartao>
      <Cartao titulo="Por dia da semana" descricao="Tempo típico (mediana)">
        <GraficoColunas formatar={(v) => formatarDuracaoMin(v)} formatarEixo={eixoDoTempo} rotuloMaior="Mais demorado" dados={dias} detalhe={detalheDaQuantidade} />
      </Cartao>
      <Cartao className="lg:col-span-2" titulo="Por horário de abertura" descricao="Tempo típico (mediana)">
        <GraficoColunas formatar={(v) => formatarDuracaoMin(v)} formatarEixo={eixoDoTempo} rotuloMaior="Mais demorado" dados={horarios} detalhe={detalheDaQuantidade} />
        {textoPico && <p className="mt-3 rounded-xl bg-[rgba(1,46,70,0.04)] px-3 py-2 text-xs text-[var(--pp-text-body)]">{textoPico}</p>}
      </Cartao>
    </div>
  );
}

// Lista em cartões, usada em telas estreitas (some a partir de xl).
function ListaEmCartoes({ itens, ordenacao, aoOrdenar, aoAbrir }) {
  return (
    <div className="p-3 xl:hidden">
      <label className="mb-2 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Ordenar por
        <select value={ordenacao.campo} onChange={(e) => aoOrdenar({ campo: e.target.value, dir: "desc" })} className={`${CAMPO_FILTRO} mt-1 normal-case`}>
          <option value="minutos">Maior permanência</option><option value="valor">Maior valor</option><option value="inicio">Mais recente</option><option value="itens">Mais itens</option>
        </select>
      </label>
      <ul className="grid gap-2 md:grid-cols-2">
        {itens.map((c) => (
          <li key={`${c.comanda}-${c.inicio}`} className="min-w-0">
            <button type="button" onClick={() => aoAbrir(c)} className="block w-full rounded-xl border border-[var(--pp-border)] p-3 text-left transition hover:bg-[rgba(1,46,70,0.04)]">
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[#012E46] [overflow-wrap:anywhere]">{rotuloComanda(c.comanda)}</span>
                  <span className="block text-[11px] text-[var(--pp-text-muted)]">{c.mesa || "Balcão"} · {dataHoraCurta(c.inicio)}</span>
                </span>
                <BadgeEstoque status={c.status} />
              </span>
              <dl className="mt-2 grid grid-cols-2 gap-2 min-[380px]:grid-cols-3">
                <Dado rotulo="Permanência">{formatarDuracaoMin(c.minutos)}</Dado>
                <Dado rotulo="Valor">{formatCurrency(c.valor)}</Dado>
                <Dado rotulo="Itens">{c.itens}</Dado>
              </dl>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TabelaDeAtendimentos({ itens, vazio, ordenacao, aoOrdenar, aoAbrir }) {
  const celula = "px-3 py-2.5 text-[var(--pp-text-muted)]";
  return (
    <div className="hidden max-h-[520px] overflow-auto xl:block">
      <table className="w-full border-collapse text-[13px]">
        <thead className="sticky top-0 z-10 bg-[rgba(1,46,70,0.04)]">
          <tr className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">
            {COLUNAS_DA_TABELA.map(([campo, rotulo]) => (
              <th key={campo} className="whitespace-nowrap border-b border-[var(--pp-border)] px-3 py-2.5 text-left">
                <button onClick={() => aoOrdenar(campo)} className={ORDENAR_CABECALHO}>
                  {rotulo}{ordenacao.campo === campo ? (ordenacao.dir === "desc" ? " ▼" : " ▲") : ""}
                </button>
              </th>
            ))}
            <th className="border-b border-[var(--pp-border)] px-3 py-2.5 text-left">Ação</th>
          </tr>
        </thead>
        <tbody>
          {itens.length === 0 && (
            <tr><td colSpan={10} className="px-5 py-8 text-center text-sm text-[var(--pp-text-muted)]">{vazio}</td></tr>
          )}
          {itens.map((c, i) => (
            <tr key={i} onClick={() => aoAbrir(c)} className="cursor-pointer border-b border-[#F1F5F9] transition hover:bg-[rgba(1,46,70,0.04)]">
              <td className="px-3 py-2.5 font-mono font-semibold text-[var(--pp-text)]">{c.comanda}</td>
              <td className={celula}>{c.mesa || "Balcão"}</td>
              <td className={celula}>{dataHoraCurta(c.inicio)}</td>
              <td className={celula}>{dataHoraCurta(c.fim)}</td>
              <td className="px-3 py-2.5 font-semibold" style={{ color: COR_DO_TEMPO[c.status] || "var(--pp-text)" }}>{formatarDuracaoMin(c.minutos)}</td>
              <td className="px-3 py-2.5 font-semibold text-[var(--pp-text)]">{formatCurrency(c.valor)}</td>
              <td className={celula}>{formatCurrency(c.ticketMedio)}</td>
              <td className="px-3 py-2.5 font-mono text-[var(--pp-text-body)]">{c.itens}</td>
              <td className="px-3 py-2.5"><BadgeEstoque status={c.status} /></td>
              <td className="px-3 py-2.5">
                <button onClick={(e) => { e.stopPropagation(); aoAbrir(c); }} className="rounded-lg border border-[var(--pp-border)] px-2.5 py-1.5 text-[11px] font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.06)]">Ver detalhes</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RelatorioPermanencia({ pedidos, orders = [], products = [], periodo, ini, fim, lojaInfo }) {
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState({ campo: "minutos", dir: "desc" });
  const [filtros, setFiltros] = useState(FILTROS_DE_PERMANENCIA_VAZIOS);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [comandaAberta, setComandaAberta] = useState(null);
  const [cupomSel, setCupomSel] = useState(null);
  const [pedidoVisualizar, setPedidoVisualizar] = useState(null);
  const custoPorNome = mapaDeCustos(products);

  const { lista, mediaGeral } = atendimentosDoPeriodo(pedidos);
  const mediaTicketGeral = media(lista.map((c) => c.ticketMedio)) ?? 0;
  const mediaItensGeral = media(lista.map((c) => c.itens)) ?? 0;
  const mediaPreparoGeral = mediaDePreparoDosPedidos(pedidos);

  // Histórico do cliente da comanda aberta: só calculado com a janela aberta
  // e reaproveitando "orders", sem nova consulta.
  const primeiroPedidoAberto = comandaAberta?.pedidos?.[0];
  const clienteChave = primeiroPedidoAberto?.customer || primeiroPedidoAberto?.clienteTelefone || null;
  const historicoCliente = useMemo(() => historicoDoCliente(orders, clienteChave), [clienteChave, orders]);

  const comparativo = comparativoComAnterior({ orders, periodo, ini, fim, mediaGeral, qtdAtual: lista.length });
  const acimaDaMedia = lista.filter((c) => c.minutos > mediaGeral).length;
  const giro = giroDasMesas(lista);
  const { horarios, maisDemorado } = horariosDePermanencia(lista);
  const mediaAtePagamento = media(lista.map((c) => c.tempoAtePagamento).filter((v) => v != null));
  const medianaMinutos = mediana(lista.map((c) => c.minutos));
  const p90Minutos = percentil(lista.map((c) => c.minutos), 90);
  const fechadosOutroDia = lista.filter((c) => chaveDia(c.inicio) !== chaveDia(c.fim)).length;
  const medianaAtePagamento = mediana(lista.map((c) => c.tempoAtePagamento).filter((v) => v != null));
  const distribuicao = FAIXAS_DE_PERMANENCIA.map((f) => ({ label: f.rotulo, valor: lista.filter((c) => c.minutos >= f.min && c.minutos <= f.max).length, cor: f.cor }));

  const ordemAlfabetica = (a, b) => String(a).localeCompare(String(b), "pt-BR");
  const mesasDisponiveis = Array.from(new Set(lista.map((c) => c.mesa).filter(Boolean))).sort(ordemAlfabetica);
  const canaisDisponiveis = Array.from(new Set(lista.map((c) => c.canal))).sort(ordemAlfabetica);
  const filtrada = filtrarAtendimentos(lista, { busca, filtros, mediaGeral });
  const ordenada = ordenarAtendimentos(filtrada, ordenacao);
  const ativos = filtrosDePermanenciaAtivos(filtros);

  const definirFiltro = (chave, valor) => setFiltros((cur) => (cur[chave] === valor ? cur : { ...cur, [chave]: valor }));
  const limparFiltros = () => setFiltros({ ...FILTROS_DE_PERMANENCIA_VAZIOS });
  function alternarOrdem(campo) {
    setOrdenacao((o) => (o.campo === campo ? { campo, dir: o.dir === "desc" ? "asc" : "desc" } : { campo, dir: "desc" }));
  }

  // Volta para a página 1 ao mudar período, busca, filtro ou ordenação.
  useEffect(() => { setPagina(1); }, [periodo, ini, fim, porPagina, busca, filtros, ordenacao]);
  const totalPaginas = Math.max(1, Math.ceil(ordenada.length / porPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = ordenada.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina);

  function exportarCsv() {
    const blob = new Blob([csvDaPermanencia(ordenada)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `relatorio-permanencia-${periodo}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
  function exportarPdf() {
    const html = htmlDaPermanencia(ordenada, lojaInfo?.nome || "Restaurante", mediaGeral);
    const janela = window.open("", "_blank", "width=900,height=1000");
    if (!janela) return;
    janela.document.write(html);
    janela.document.close();
  }
  const abrirCupomDoPedido = () => { setCupomSel(pedidoVisualizar); setPedidoVisualizar(null); };

  const vazioDaLista = lista.length === 0 ? "Nenhum atendimento pago no período." : "Nada encontrado para os filtros aplicados.";
  const vazioDaTabela = lista.length === 0 ? "Nenhuma comanda paga no período." : "Nenhuma comanda encontrada para os filtros aplicados.";

  return (
    <div className="space-y-6">
      <BarraDeAcoes>
        <BotaoAcao icone={Download} onClick={exportarCsv} disabled={!ordenada.length}>Exportar CSV</BotaoAcao>
        <BotaoAcao icone={Printer} onClick={exportarPdf} disabled={!ordenada.length}>PDF / Imprimir</BotaoAcao>
        <BotaoAcao icone={AlertTriangle} ativo={filtros.somenteAcimaMedia} aria-pressed={filtros.somenteAcimaMedia} onClick={() => setFiltros((cur) => ({ ...cur, somenteAcimaMedia: !cur.somenteAcimaMedia }))}>Acima da média ({acimaDaMedia})</BotaoAcao>
      </BarraDeAcoes>

      <IndicadoresDePermanencia lista={lista} mediaGeral={mediaGeral} mediana={medianaMinutos} p90={p90Minutos} medianaAtePagamento={medianaAtePagamento}
        giro={giro} comparativo={comparativo} periodo={periodo} fechadosOutroDia={fechadosOutroDia} />

      <GraficosDePermanencia distribuicao={distribuicao} dias={permanenciaPorDiaDaSemana(lista)} horarios={permanenciaPorHora(horarios, mediaGeral)}
        textoPico={textoPicoDeFaturamento(pedidos, maisDemorado)} />

      {/* Busca + filtros */}
      <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <input aria-label="Buscar por Pedido Nº, comanda, mesa, externo, pix, cliente" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por Pedido Nº, comanda, mesa, externo, pix, cliente…"
            className="pp-busca-pedidos min-w-[220px] flex-1 rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2.5 text-sm text-[var(--pp-text-body)] outline-none transition focus:border-[#012E46]" />
          <button onClick={() => setMostrarFiltros((v) => !v)}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${mostrarFiltros || ativos ? "border-[#012E46] bg-[rgba(1,46,70,0.06)] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[#F1F5F9]"}`}>
            <SlidersHorizontal className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />Filtros{ativos ? " •" : ""}
          </button>
        </div>
        {mostrarFiltros && (
          <PainelDeFiltros filtros={filtros} definir={definirFiltro} limpar={limparFiltros} ativos={ativos} mesas={mesasDisponiveis} canais={canaisDisponiveis} />
        )}
      </div>

      {/* Detalhe por comanda */}
      <div className="overflow-hidden rounded-[1.75rem] border border-[var(--pp-border)] bg-white">
        <div className="border-b border-[var(--pp-border)] px-5 py-3.5">
          <h3 className="page-title text-sm font-semibold uppercase tracking-wider text-[var(--pp-text)]">Detalhe por comanda</h3>
          <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">{ordenada.length} comanda(s) · "Responsável" não existe no modelo de dados atual</p>
        </div>
        {visiveis.length === 0 && <p className="px-5 py-8 text-center text-sm text-[var(--pp-text-muted)] xl:hidden">{vazioDaLista}</p>}
        {visiveis.length > 0 && <ListaEmCartoes itens={visiveis} ordenacao={ordenacao} aoOrdenar={setOrdenacao} aoAbrir={setComandaAberta} />}
        <TabelaDeAtendimentos itens={visiveis} vazio={vazioDaTabela} ordenacao={ordenacao} aoOrdenar={alternarOrdem} aoAbrir={setComandaAberta} />
      </div>
      <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={ordenada.length} porPagina={porPagina}
        onMudar={setPagina} rotulo="comanda(s)" tema="claro" porPaginaOpcoes={[10, 20, 50, 100]} onMudarPorPagina={setPorPagina} mostrarExtremos />

      {comandaAberta && (
        <ModalDetalheComanda comanda={comandaAberta} mediaGeralMinutos={mediaGeral} mediaTicketGeral={mediaTicketGeral}
          mediaItensGeral={mediaItensGeral} mediaPreparoGeral={mediaPreparoGeral} mediaTempoAtePagamentoGeral={mediaAtePagamento}
          horarioReferencia={maisDemorado} custoPorNome={custoPorNome} historicoCliente={historicoCliente}
          onFechar={() => setComandaAberta(null)} onVerCupom={setPedidoVisualizar} onImprimirCompartilhar={setCupomSel} />
      )}
      {pedidoVisualizar && (
        <ModalVisualizarCupom pedido={pedidoVisualizar} lojaInfo={lojaInfo} custoPorNome={custoPorNome} onFechar={() => setPedidoVisualizar(null)}
          onReimprimir={abrirCupomDoPedido} onEnviar={abrirCupomDoPedido} />
      )}
      {cupomSel && <CupomNaoFiscalModal pedido={cupomSel} lojaInfo={lojaInfo} onFechar={() => setCupomSel(null)} />}
    </div>
  );
}
