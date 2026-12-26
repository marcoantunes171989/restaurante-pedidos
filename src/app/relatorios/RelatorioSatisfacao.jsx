// Relatório da pesquisa de satisfação: notas por pergunta, NPS, evolução,
// assuntos dos comentários, insights e a lista de comentários dos clientes.
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Download, MessageCircle, MessageSquare, Printer, SlidersHorizontal, Star, ThumbsUp } from "lucide-react";
import { BarraDeAcoes, BotaoAcao, Cartao, Composicao, GradeIndicadores, GraficoTendencia, Indicador, Ranking, Vazio } from "../../components/graficos/Graficos.jsx";
import Paginacao from "../../components/Paginacao.jsx";
import { REMOVER_FILTRO } from "../../lib/estilosAdmin.js";
import { rotulosDasEtiquetas } from "../../lib/etiquetasAvaliacao";
import { rotuloComparacao, variacaoPct } from "../../lib/relatorios/analiseVendas.js";
import { CupomNaoFiscalModal } from "./CupomNaoFiscalModal.jsx";
import { corTextoContraste } from "./coresDosEmblemas.js";
import { InsightCardVendas } from "./insights.jsx";
import { DropdownSelect } from "./menusFlutuantes.jsx";
import {
  FILTROS_DA_PESQUISA_VAZIOS, PERGUNTAS_DA_PESQUISA, classificacaoDaMedia, comparativoComAnterior, csvDaSatisfacao, evolucaoPorDia,
  filtrarRespostas, htmlDaSatisfacao, insightsDaSatisfacao, mediaNotasValidas, mediasPorCanal, mediasPorHora, mediasPorPergunta,
  notasValidasDe, ordenarComentarios, produtoLigadoANotasBaixas, resumoDoNps, rotuloDoCanal, telefoneMascarado, temasMaisFrequentes,
} from "./satisfacaoAnalise.js";

const CLASSE_DO_CAMPO = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs text-[var(--pp-text-body)] outline-none transition focus:border-[#012E46]";
const CLASSE_DO_ROTULO = "mb-1 block text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
const CLASSE_DO_SELETOR = `${CLASSE_DO_CAMPO} flex items-center justify-between text-left`;
// Escala 1→5 em vermelho, laranja, neutro, petróleo e verde: o número branco
// mantém contraste em todos os segmentos.
const CORES_DA_NOTA = ["#C81E4A", "#F38525", "var(--pp-text-muted)", "#012E46", "#2F9E52"];
const LEGENDA_DAS_NOTAS = ["1 Muito ruim", "2 Ruim", "3 Regular", "4 Bom", "5 Excelente"];
const OPCOES_DE_ORDEM = [{ valor: "recentes", rotulo: "Mais recentes" }, { valor: "antigos", rotulo: "Mais antigos" }, { valor: "maiorNota", rotulo: "Maior nota" }, { valor: "menorNota", rotulo: "Menor nota" }];
const virgula = (n) => n.toFixed(1).replace(".", ",");

function CampoDoFiltro({ rotulo, valor, aoEscolher, opcoes }) {
  return (
    <div>
      <label className={CLASSE_DO_ROTULO}>{rotulo}</label>
      <DropdownSelect ariaLabel={rotulo} valor={valor} onSelecionar={aoEscolher} className={CLASSE_DO_SELETOR} opcoes={opcoes} />
    </div>
  );
}

function ChipsDosFiltros({ chips, aoLimparTodos }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#F1F5F9] pt-3">
      {chips.map((c, i) => (
        <span key={i} className="flex items-center gap-1.5 rounded-full border border-[#012E46] bg-[rgba(1,46,70,0.06)] px-3 py-1 text-[11px] font-semibold text-[#012E46]">
          {c.label}
          <button onClick={c.limpar} title="Remover filtro" aria-label={`Remover filtro: ${c.label}`} className={REMOVER_FILTRO}>✕</button>
        </span>
      ))}
      <button onClick={aoLimparTodos} className="text-[11px] font-semibold text-[var(--pp-text-muted)] hover:text-[var(--pp-text-body)]">Limpar todos</button>
    </div>
  );
}

function NotaPorPergunta({ m, melhor, variacao, periodo }) {
  const classe = classificacaoDaMedia(m.media);
  return (
    <li className="min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-[13px] font-semibold text-[var(--pp-text)]">{m.label}</span>
        <span className="shrink-0 text-[13px] font-semibold tabular-nums" style={{ color: melhor ? "#F38525" : "#012E46" }}>{virgula(m.media)} · {classe.label}</span>
      </div>
      <div className="flex h-5 gap-0.5 overflow-hidden rounded-md bg-[#F1F4F6]">
        {m.dist.map((c, i) => c > 0 && (
          <div key={i} className="flex items-center justify-center text-[10px] font-semibold" style={{ flexGrow: c, flexBasis: 0, minWidth: 6, background: CORES_DA_NOTA[i], color: corTextoContraste(CORES_DA_NOTA[i]) }} title={`Nota ${i + 1}: ${c} (${((c / m.n) * 100).toFixed(0)}%)`}>{c / m.n >= 0.1 ? c : ""}</div>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">{m.n} resposta(s){variacao != null ? ` · ${variacao >= 0 ? "+" : ""}${variacao.toFixed(0)}% vs. ${rotuloComparacao(periodo)}` : ""}</p>
    </li>
  );
}

function ComentarioDoCliente({ q, pedidoEncontrado, aoVerPedido, aoCopiar }) {
  const media = mediaNotasValidas(q.notas);
  const etiquetas = rotulosDasEtiquetas(q.etiquetas);
  const botao = "rounded-lg border border-[var(--pp-border)] px-2 py-1 text-[10px] font-semibold";
  return (
    <div className="border-t border-[#F1F5F9] px-5 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--pp-text-muted)]">
        <span>{rotuloDoCanal(q.origem)}{q.mesa && q.origem === "mesa" ? ` · ${q.mesa}` : ""}{q.clienteTelefone ? ` · ${telefoneMascarado(q.clienteTelefone)}` : ""}</span>
        <span>{q.criadoEmISO ? new Date(q.criadoEmISO).toLocaleString("pt-BR") : ""}{media != null ? ` · ${media.toFixed(1)}★` : ""}</span>
      </div>
      {q.comentario && <p className="mt-1 text-sm text-[var(--pp-text-body)]">"{q.comentario}"</p>}
      {etiquetas.length > 0 && <p className="mt-1 text-[11px] font-semibold text-[var(--pp-text-muted)]">Mais gostou: {etiquetas.join(" · ")}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button onClick={aoVerPedido} disabled={!pedidoEncontrado} title={pedidoEncontrado ? "Ver pedido/cupom relacionado" : "Pedido não encontrado no histórico"}
          className={`${botao} text-[#012E46] transition hover:bg-[rgba(1,46,70,0.06)] disabled:cursor-not-allowed disabled:text-[var(--pp-text-muted)] disabled:opacity-60`}>Ver pedido</button>
        {q.comentario && (
          <button onClick={aoCopiar} title="Copiar comentário" className={`${botao} text-[var(--pp-text-body)] transition hover:bg-[#F1F5F9]`}>Copiar</button>
        )}
      </div>
    </div>
  );
}

export function RelatorioSatisfacao({ pesquisas = [], todasPesquisas = [], pedidos = [], orders = [], periodo, ini, fim, lojaInfo }) {
  const [filtros, setFiltros] = useState(FILTROS_DA_PESQUISA_VAZIOS);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [ordenarNotas, setOrdenarNotas] = useState("piores");
  const [ordemDosComentarios, setOrdemDosComentarios] = useState("recentes");
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);
  const [aviso, setAviso] = useState(null);
  const [cupomSel, setCupomSel] = useState(null);
  const comentariosRef = useRef(null);

  const definirFiltro = (chave, valor) => setFiltros((cur) => (cur[chave] === valor ? cur : { ...cur, [chave]: valor }));
  const pedidoDaPesquisa = new Map(orders.map((o) => [o.id, o]));
  const lista = filtrarRespostas(pesquisas, filtros, pedidoDaPesquisa);

  const medias = mediasPorPergunta(lista);
  const perguntasComDados = medias.filter((m) => m.n > 0);
  const todasAsNotas = lista.flatMap((q) => notasValidasDe(q.notas));
  const mediaGeral = todasAsNotas.length ? todasAsNotas.reduce((s, v) => s + v, 0) / todasAsNotas.length : 0;
  const { promotores, neutros, detratores, nps } = resumoDoNps(lista);
  const comentarios = lista.filter((q) => (q.comentario || "").trim());
  const pagosNoPeriodo = pedidos.filter((o) => o.paymentStatus === "paid").length;
  const taxaResposta = pagosNoPeriodo > 0 ? (lista.length / pagosNoPeriodo) * 100 : null;

  const comparativo = comparativoComAnterior({ todasPesquisas, periodo, ini, fim, mediaGeral, nps, qtdAtual: lista.length });
  const evolucao = evolucaoPorDia(lista);

  const temas = temasMaisFrequentes(comentarios);
  const elogio = temasMaisFrequentes(comentarios.filter((q) => { const m = mediaNotasValidas(q.notas); return m != null && m >= 4; })).top;
  const reclamacao = temasMaisFrequentes(comentarios.filter((q) => { const m = mediaNotasValidas(q.notas); return m != null && m <= 2.5; })).top;
  const distribuicaoDosTemas = temas.distribuicao.map(([tema, n]) => ({ label: tema, valor: n }));

  const horarios = mediasPorHora(lista);
  const piorHorario = horarios.length ? horarios.reduce((b, d) => (d.media < b.media ? d : b)) : null;
  const canais = mediasPorCanal(lista);
  const insights = insightsDaSatisfacao({ comparativo, elogio, reclamacao, piorHorario, qtdHorarios: horarios.length, produtoBaixa: produtoLigadoANotasBaixas(lista, orders) });

  const comentariosOrdenados = ordenarComentarios(comentarios, ordemDosComentarios);
  useEffect(() => { setPagina(1); }, [periodo, ini, fim, porPagina, filtros, ordemDosComentarios]);
  const totalPaginas = Math.max(1, Math.ceil(comentariosOrdenados.length / porPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const comentariosVisiveis = comentariosOrdenados.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina);

  // Chips dos filtros ativos, cada um com o jeito de remover só ele.
  const chips = [];
  if (filtros.busca.trim()) chips.push({ label: `Busca: "${filtros.busca.trim()}"`, limpar: () => definirFiltro("busca", "") });
  if (filtros.canal !== "todos") chips.push({ label: `Canal: ${rotuloDoCanal(filtros.canal)}`, limpar: () => definirFiltro("canal", "todos") });
  if (filtros.pergunta !== "todas") chips.push({ label: `Pergunta: ${PERGUNTAS_DA_PESQUISA.find((p) => p.key === filtros.pergunta)?.label}`, limpar: () => definirFiltro("pergunta", "todas") });
  if (filtros.nota !== "todas") chips.push({ label: `Nota: ${filtros.nota}★`, limpar: () => definirFiltro("nota", "todas") });
  if (filtros.comentario !== "todos") chips.push({ label: filtros.comentario === "com" ? "Com comentário" : "Sem comentário", limpar: () => definirFiltro("comentario", "todos") });
  if (filtros.somenteDetratores) chips.push({ label: "Somente detratores", limpar: () => definirFiltro("somenteDetratores", false) });
  const limparFiltros = () => setFiltros({ ...FILTROS_DA_PESQUISA_VAZIOS });

  const irParaOsComentarios = () => comentariosRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  function avisar(msg) {
    setAviso(msg);
    setTimeout(() => setAviso(null), 2000);
  }
  async function copiarComentario(texto) {
    try { await navigator.clipboard.writeText(texto); avisar("Comentário copiado"); } catch { avisar("Não foi possível copiar"); }
  }
  function abrirPedidoRelacionado(pedidoId) {
    const pedido = orders.find((o) => o.id === pedidoId);
    if (!pedido) { avisar("Pedido não encontrado"); return; }
    setCupomSel(pedido);
  }
  function exportarCsv() {
    const blob = new Blob([csvDaSatisfacao(lista)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pesquisa-satisfacao-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
  function exportarPdf() {
    const html = htmlDaSatisfacao({ comentarios: comentariosOrdenados, empresa: lojaInfo?.nome || "Restaurante", totalRespostas: lista.length, mediaGeral, nps });
    const janela = window.open("", "_blank", "width=900,height=1000");
    if (!janela) return;
    janela.document.write(html);
    janela.document.close();
  }

  const notasOrdenadas = [...medias].sort((a, b) => (ordenarNotas === "piores" ? a.media - b.media : b.media - a.media));
  const melhorPergunta = perguntasComDados.length ? perguntasComDados.reduce((b, x) => (x.media > b.media ? x : b)).key : null;
  const variacaoDe = (m) => variacaoPct(m.media, comparativo?.mediasPorPergunta?.[m.key]);

  return (
    <div className="space-y-6">
      <BarraDeAcoes>
        <BotaoAcao icone={Download} onClick={exportarCsv} disabled={lista.length === 0}>Exportar CSV</BotaoAcao>
        <BotaoAcao icone={Printer} onClick={exportarPdf} disabled={lista.length === 0}>PDF / Imprimir</BotaoAcao>
        <BotaoAcao icone={AlertTriangle} ativo={filtros.somenteDetratores} perigo aria-pressed={filtros.somenteDetratores} onClick={() => setFiltros((cur) => ({ ...cur, somenteDetratores: !cur.somenteDetratores }))}>Só detratores</BotaoAcao>
        <BotaoAcao icone={MessageSquare} onClick={irParaOsComentarios}>Comentários</BotaoAcao>
      </BarraDeAcoes>

      {/* Filtros */}
      <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <input aria-label="Buscar por telefone, Pedido Nº, comentário, externo, pix" value={filtros.busca} onChange={(e) => definirFiltro("busca", e.target.value)} placeholder="Buscar por telefone, Pedido Nº, comentário, externo, pix…"
            className="pp-busca-pedidos min-w-[220px] flex-1 rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2.5 text-sm text-[var(--pp-text-body)] outline-none transition focus:border-[#012E46]" />
          <button onClick={() => setMostrarFiltros((v) => !v)}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${mostrarFiltros || chips.length > 0 ? "border-[#012E46] bg-[rgba(1,46,70,0.06)] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[#F1F5F9]"}`}>
            <SlidersHorizontal className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />Filtros{chips.length > 0 ? ` • ${chips.length}` : ""}
          </button>
        </div>
        {mostrarFiltros && (
          <div className="pp-anim-fade mt-3 grid gap-3 border-t border-[#F1F5F9] pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <CampoDoFiltro rotulo="Canal" valor={filtros.canal} aoEscolher={(v) => definirFiltro("canal", v)}
              opcoes={[{ valor: "todos", rotulo: "Todos" }, { valor: "mesa", rotulo: "Mesa" }, { valor: "externo", rotulo: "Delivery" }]} />
            <CampoDoFiltro rotulo="Pergunta" valor={filtros.pergunta} aoEscolher={(v) => definirFiltro("pergunta", v)}
              opcoes={[{ valor: "todas", rotulo: "Todas" }, ...PERGUNTAS_DA_PESQUISA.map((p) => ({ valor: p.key, rotulo: p.label }))]} />
            <CampoDoFiltro rotulo="Nota" valor={filtros.nota} aoEscolher={(v) => definirFiltro("nota", v)}
              opcoes={[{ valor: "todas", rotulo: "Todas" }, ...[1, 2, 3, 4, 5].map((n) => ({ valor: String(n), rotulo: `${n} ★` }))]} />
            <CampoDoFiltro rotulo="Comentário" valor={filtros.comentario} aoEscolher={(v) => definirFiltro("comentario", v)}
              opcoes={[{ valor: "todos", rotulo: "Todos" }, { valor: "com", rotulo: "Com comentário" }, { valor: "sem", rotulo: "Sem comentário" }]} />
          </div>
        )}
        {chips.length > 0 && <ChipsDosFiltros chips={chips} aoLimparTodos={limparFiltros} />}
      </div>

      <GradeIndicadores>
        <Indicador rotulo="Respostas" valor={lista.length.toLocaleString("pt-BR")} icone={MessageSquare}
          variacao={comparativo?.variacaoRespostas} comparadoA={rotuloComparacao(periodo)}
          detalhe={taxaResposta == null ? null : `${taxaResposta.toFixed(0)}% de ${pagosNoPeriodo} pedido(s) pagos`} />
        <Indicador rotulo="Média geral" valor={mediaGeral ? `${virgula(mediaGeral)} de 5` : "—"} icone={Star}
          variacao={comparativo?.variacaoMedia} comparadoA={rotuloComparacao(periodo)} detalhe={classificacaoDaMedia(mediaGeral || null)?.label} />
        <Indicador rotulo="NPS" valor={nps ?? "—"} icone={ThumbsUp}
          detalhe={comparativo?.variacaoNps != null ? `${comparativo.variacaoNps >= 0 ? "+" : ""}${comparativo.variacaoNps} ponto(s) vs. ${rotuloComparacao(periodo)}` : "De −100 a 100"} />
        <Indicador rotulo="Com comentário" valor={comentarios.length.toLocaleString("pt-BR")} icone={MessageCircle}
          detalhe={lista.length ? `${((comentarios.length / lista.length) * 100).toFixed(0)}% das respostas` : null} />
      </GradeIndicadores>

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Recomendaria o local" descricao="Notas 4–5 promovem · 3 é neutro · 1–2 detratam">
          <Composicao formatar={(v) => `${v} resposta(s)`} vazio="Nenhuma resposta a essa pergunta."
            partes={[
              { rotulo: "Promotores", valor: promotores, cor: "#2F9E52" },
              { rotulo: "Neutros", valor: neutros, cor: "#9CA3AF" },
              { rotulo: "Detratores", valor: detratores, cor: "#C81E4A" },
            ]} />
          <p className="mt-3 text-[11px] leading-snug text-[var(--pp-text-muted)]">NPS = (promotores − detratores) ÷ respostas × 100. A pesquisa usa escala de 1 a 5.</p>
        </Cartao>
        <Cartao titulo="Média por canal" descricao="Todas as perguntas, de 1 a 5">
          <Ranking vazio="Nenhuma avaliação no filtro." maximo={5} formatar={virgula}
            itens={[...canais].sort((a, b) => b.media - a.media).map((c) => ({ chave: c.canal, rotulo: rotuloDoCanal(c.canal), valor: c.media, detalhe: `${c.n} nota(s)` }))} />
        </Cartao>
      </div>

      <Cartao titulo="Notas por pergunta" descricao="Média e distribuição das notas"
        acao={(
          <div className="flex gap-1.5">
            <BotaoAcao ativo={ordenarNotas === "piores"} onClick={() => setOrdenarNotas("piores")}>Piores primeiro</BotaoAcao>
            <BotaoAcao ativo={ordenarNotas === "melhores"} onClick={() => setOrdenarNotas("melhores")}>Melhores</BotaoAcao>
          </div>
        )}>
        {perguntasComDados.length === 0 ? <Vazio titulo="Nenhuma avaliação no filtro selecionado." /> : (
          <>
            <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-[var(--pp-text-muted)]">
              {LEGENDA_DAS_NOTAS.map((l, i) => (
                <span key={l} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CORES_DA_NOTA[i] }} />{l}</span>
              ))}
            </div>
            <ul className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
              {notasOrdenadas.filter((m) => m.n > 0).map((m) => (
                <NotaPorPergunta key={m.key} m={m} melhor={melhorPergunta === m.key} variacao={variacaoDe(m)} periodo={periodo} />
              ))}
            </ul>
          </>
        )}
      </Cartao>

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Evolução da satisfação" descricao="Média das notas por dia">
          <GraficoTendencia pontos={evolucao} formatar={virgula} descricaoQtd="resposta(s)" rotuloColunaQtd="Resp." titulo="Média das notas por dia" />
        </Cartao>
        <Cartao titulo="Assuntos dos comentários" descricao="Classificação por palavras-chave, feita no próprio navegador">
          <Ranking vazio="Nenhum comentário no filtro selecionado." formatar={(v) => `${v}`}
            itens={distribuicaoDosTemas.slice(0, 6).map((t) => ({ chave: t.label, rotulo: t.label, valor: t.valor }))} />
        </Cartao>
      </div>

      {/* Insights e oportunidades */}
      <div>
        <h3 className="page-title mb-3 text-base font-semibold text-[var(--pp-text)]">Insights e oportunidades</h3>
        {insights.length === 0 ? (
          <p className="rounded-2xl border border-[var(--pp-border)] bg-white px-5 py-6 text-center text-sm text-[var(--pp-text-muted)]">Nenhum insight disponível para o período.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {insights.map((ins, i) => (
              <InsightCardVendas key={i} tom={ins.tom} titulo={ins.titulo} texto={ins.texto}
                acaoLabel="Ver comentários" onAcao={irParaOsComentarios} />
            ))}
          </div>
        )}
      </div>

      {/* Comentários dos clientes */}
      <div ref={comentariosRef} className="overflow-hidden rounded-[1.75rem] border border-[var(--pp-border)] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pp-border)] px-5 py-3.5">
          <div>
            <h3 className="page-title text-sm font-semibold uppercase tracking-wider text-[var(--pp-text)]">Comentários dos clientes</h3>
            <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">{comentarios.length} comentário(s) · status de tratamento não disponível (sem coluna no banco hoje)</p>
          </div>
          <DropdownSelect ariaLabel="Ordenar comentários" valor={ordemDosComentarios} onSelecionar={setOrdemDosComentarios} opcoes={OPCOES_DE_ORDEM}
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs font-semibold text-[var(--pp-text-body)]" />
        </div>
        {comentariosVisiveis.length === 0 && <p className="px-5 py-6 text-center text-sm text-[var(--pp-text-muted)]">Nenhum comentário no filtro selecionado.</p>}
        {comentariosVisiveis.map((q) => (
          <ComentarioDoCliente key={q.id} q={q} pedidoEncontrado={q.pedidoId ? orders.some((o) => o.id === q.pedidoId) : false}
            aoVerPedido={() => abrirPedidoRelacionado(q.pedidoId)} aoCopiar={() => copiarComentario(q.comentario)} />
        ))}
      </div>
      <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={comentariosOrdenados.length} porPagina={porPagina}
        onMudar={setPagina} rotulo="comentário(s)" tema="claro" porPaginaOpcoes={[10, 20, 50, 100]} onMudarPorPagina={setPorPagina} mostrarExtremos />

      {cupomSel && <CupomNaoFiscalModal pedido={cupomSel} lojaInfo={lojaInfo} onFechar={() => setCupomSel(null)} />}
      {aviso && (
        <div className="fixed inset-x-0 bottom-6 z-[130] flex justify-center px-4" role="status" aria-live="polite">
          <div className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] shadow-2xl">{aviso}</div>
        </div>
      )}
    </div>
  );
}
