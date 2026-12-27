// Relatório analítico por cupom: indicadores do período, busca, filtros,
// ações em lote (imprimir, WhatsApp, e-mail, arquivar, PDF, CSV) e a lista de
// cupons com detalhes, linha do tempo e auditoria local. Tudo é calculado
// sobre os pedidos já carregados pela tela.
import { useEffect, useRef, useState } from "react";
import { Archive, Clock, Download, Eye, FileText, Mail, MessageCircle, Printer, SlidersHorizontal, X, Ellipsis } from "lucide-react";
import { Cartao, Composicao, GradeIndicadores, GraficoColunas, Indicador } from "../../components/graficos/Graficos.jsx";
import Paginacao from "../../components/Paginacao.jsx";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LISTA } from "../../components/Lista.jsx";
import { CampoRotulado, PrimeButton } from "../../components/Prime.jsx";
import { confirmar } from "../../lib/confirmar.js";
import { formatarDuracaoMin } from "../../lib/duracaoMin.js";
import { haCusto } from "../../lib/custoDaVenda.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { pedidoSeguro } from "../../lib/impressaoSegura.js";
import { comandaVisivel, numeroPedidoDia, rotuloComanda, rotuloMesa, rotuloNumeroPedidoDia } from "../../lib/numeroPedido.js";
import { distribuicaoPorValor, ehPago, mediana, taxaPedido } from "../../lib/relatorios/analiseVendas.js";
import { baixarCsv } from "../../lib/relatorios/exportacao.js";
import { abrirImpressaoTermica, orderTotal, totalComTaxa } from "../pedidoUtil";
import { statusMap } from "../statusPedido";
import { CupomNaoFiscalModal } from "./CupomNaoFiscalModal.jsx";
import {
  CABECALHO_DO_CSV, FILTROS_VAZIOS, anomaliasDoCupom, categoriaDoItem, cupomPassaNosFiltros, filtrosEstaoAtivos,
  formaDePagamentoDe, linhasDoCsv, mapaDeCustos, margemDoCupom, mediaDoTempo, ordenarCupons, tempoAteACozinha,
  tempoDaVenda, tempoDeFechamento, tempoDePreparo, } from "./cupomAnalise.js";
import { corpoTermicoResumido, htmlDaListaDeCupons } from "./cupomImpressao.js";
import { BadgeAnomalia, BadgeCupom } from "./emblemas.jsx";
import { DropdownSelect, MenuAcoesCupom } from "./menusFlutuantes.jsx";
import { ModalVisualizarCupom, TimelineVenda } from "./cupomVisual.jsx";

const CLASSE_DO_CAMPO = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs text-[var(--pp-text-body)] outline-none transition focus:border-[#012E46]";
const CLASSE_DO_ROTULO = "mb-1 block text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
const CLASSE_DO_SELETOR = `${CLASSE_DO_CAMPO} flex items-center justify-between text-left`;

const ORDENACOES = [
  { valor: "recente", rotulo: "Mais recente" },
  { valor: "antigo", rotulo: "Mais antigo" },
  { valor: "maior", rotulo: "Maior valor" },
  { valor: "menor", rotulo: "Menor valor" },
  { valor: "maiorLucro", rotulo: "Maior lucro" },
];
const CANAIS = ["Mesa / QR Code", "Mesa", "Balcão / Delivery"];

// Campos de texto livre do painel de filtros: [chave, rótulo, dica].
const CAMPOS_DE_TEXTO = [
  ["cliente", "Cliente", "Nome do cliente"],
  ["mesa", "Mesa", "Nº da mesa"],
  ["comanda", "Comanda", "Código da comanda"],
  ["cupomId", "Cupom", "Nº do cupom"],
  ["produto", "Produto", "Nome do produto"],
];
// Campos numéricos: [chave, rótulo, dica, caracteres aceitos, teclado].
const CAMPOS_NUMERICOS = [
  ["valorMin", "Valor inicial", "R$ 0,00", /[^\d.,]/g, "decimal"],
  ["valorMax", "Valor final", "R$ 999,00", /[^\d.,]/g, "decimal"],
  ["lucroMin", "Lucro mínimo", "R$ 0,00", /[^\d.,-]/g, "decimal"],
  ["lucroMax", "Lucro máximo", "R$ 999,00", /[^\d.,-]/g, "decimal"],
  ["tempoPrepMin", "Tempo de preparo mín. (min)", "0", /[^\d]/g, "numeric"],
  ["tempoPrepMax", "Tempo de preparo máx. (min)", "60", /[^\d]/g, "numeric"],
];

function CampoDoFiltro(props) {
  return <CampoRotulado classeDoRotulo={CLASSE_DO_ROTULO} {...props} />;
}

function opcoesComTodos(valorTodos, itens) {
  return [{ valor: valorTodos, rotulo: valorTodos === "todas" ? "Todas" : "Todos" }, ...itens];
}

function PainelDeFiltros({ filtros, definir, limpar, ativos, categorias, formas }) {
  const seletor = (chave, rotulo, opcoes) => (
    <CampoDoFiltro rotulo={rotulo}>
      <DropdownSelect ariaLabel={rotulo} valor={filtros[chave]} onSelecionar={(v) => definir(chave, v)} className={CLASSE_DO_SELETOR} opcoes={opcoes} />
    </CampoDoFiltro>
  );
  return (
    <div className="pp-anim-fade mt-3 grid gap-3 border-t border-[#F1F5F9] pt-3 sm:grid-cols-2 lg:grid-cols-4">
      {CAMPOS_DE_TEXTO.map(([chave, rotulo, dica]) => (
        <CampoDoFiltro key={chave} rotulo={rotulo}>
          <input value={filtros[chave]} onChange={(e) => definir(chave, e.target.value)} placeholder={dica} className={CLASSE_DO_CAMPO} />
        </CampoDoFiltro>
      ))}
      {seletor("categoria", "Categoria", opcoesComTodos("todas", categorias.map((c) => ({ valor: c, rotulo: c }))))}
      {seletor("canal", "Canal / Origem", opcoesComTodos("todos", CANAIS.map((c) => ({ valor: c, rotulo: c }))))}
      {seletor("formaPag", "Forma de pagamento", opcoesComTodos("todas", formas.map((f) => ({ valor: f, rotulo: f }))))}
      {seletor("status", "Status", opcoesComTodos("todos", Object.keys(statusMap).map((s) => ({ valor: s, rotulo: statusMap[s].label }))))}
      {CAMPOS_NUMERICOS.map(([chave, rotulo, dica, aceitos, teclado]) => (
        <CampoDoFiltro key={chave} rotulo={rotulo}>
          <input value={filtros[chave]} onChange={(e) => definir(chave, e.target.value.replace(aceitos, ""))} placeholder={dica} inputMode={teclado} className={CLASSE_DO_CAMPO} />
        </CampoDoFiltro>
      ))}
      <CampoDoFiltro rotulo="Horário inicial"><input type="time" value={filtros.horaIni} onChange={(e) => definir("horaIni", e.target.value)} className={CLASSE_DO_CAMPO} /></CampoDoFiltro>
      <CampoDoFiltro rotulo="Horário final"><input type="time" value={filtros.horaFim} onChange={(e) => definir("horaFim", e.target.value)} className={CLASSE_DO_CAMPO} /></CampoDoFiltro>
      <label className="flex items-end gap-1.5 pb-2 text-xs font-semibold text-[var(--pp-text-body)]">
        <input type="checkbox" checked={filtros.somenteReimpressos} onChange={(e) => definir("somenteReimpressos", e.target.checked)} /> Somente reimpressos
      </label>
      {ativos && (
        <PrimeButton onClick={limpar} variante="ghost" compacto className="justify-self-start self-end sm:col-span-2 lg:col-span-4"><X className="h-3.5 w-3.5" aria-hidden="true" />Limpar filtros</PrimeButton>
      )}
      <p className="text-xs text-[var(--pp-text-muted)] sm:col-span-2 lg:col-span-4">Filtro por "Operador" não disponível — nenhum pedido registra o usuário responsável no modelo de dados atual.</p>
    </div>
  );
}

function CartaoDeDado({ rotulo, valor, compacto = false, classeDoValor = "text-sm" }) {
  return (
    <div className={`rounded-xl border border-[var(--pp-border)] bg-white ${compacto ? "p-2.5" : "p-3"}`}>
      <p className="text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{rotulo}</p>
      <p className={`mt-0.5 pp-cabe ${classeDoValor} font-semibold text-[var(--pp-text)]`}>{valor}</p>
    </div>
  );
}

const TITULO_DA_SECAO = "mb-2 text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";

function ItemVendido({ it }) {
  const temObservacao = it.removedIngredients?.length > 0 || it.extraIngredients?.length > 0 || it.observation;
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="pp-cabe font-semibold text-[var(--pp-text)]">{it.quantity}x {it.name}</span>
        <span className="shrink-0 text-xs text-[var(--pp-text-muted)]">un. {formatCurrency(it.price)}</span>
        <span className="shrink-0 font-semibold text-[var(--pp-text)]">{formatCurrency(it.price * it.quantity)}</span>
      </div>
      {temObservacao && (
        <div className="mt-1 space-y-0.5 text-xs text-[var(--pp-text-muted)]">
          {it.removedIngredients?.length > 0 && <p>Sem: {it.removedIngredients.join(", ")}</p>}
          {it.extraIngredients?.length > 0 && <p>Adicionais: {it.extraIngredients.join(", ")}</p>}
          {it.observation && <p>Obs: {it.observation}</p>}
        </div>
      )}
    </div>
  );
}

const duracaoOuTraco = (min) => (min != null ? formatarDuracaoMin(min) : "—");
const quemEQuando = (quem, quando) => (quem ? `${quem} · ${new Date(quando).toLocaleTimeString("pt-BR")}` : "—");

function DetalheDoCupom({ o, acao, margem }) {
  const fatos = [
    ["Taxa de serviço", formatCurrency(taxaPedido(o))], ["Forma de pagamento", formaDePagamentoDe(o)],
    ["Tempo de preparo", duracaoOuTraco(tempoDePreparo(o))], ["Tempo até o pagamento", duracaoOuTraco(tempoDaVenda(o))],
  ];
  const auditoria = [
    ["Criado por", "—"], ["Cancelado por", o.status === "cancelled" ? (o.cancelReason || "Motivo não informado") : "—"],
    ["Reimpresso por", quemEQuando(acao?.reimpressoPor, acao?.reimpressoQuando)],
    ["Enviado por", quemEQuando(acao?.enviadoPor, acao?.enviadoQuando)],
  ];
  return (
    <div className="pp-anim-fade border-t border-[#F1F5F9] bg-[rgba(1,46,70,0.035)] px-5 py-4">
      <p className={TITULO_DA_SECAO}>Linha do tempo da venda</p>
      <div className="mb-4 rounded-xl border border-[var(--pp-border)] bg-white p-3">
        <TimelineVenda pedido={o} />
      </div>

      <p className={TITULO_DA_SECAO}>Itens vendidos</p>
      <div className="space-y-2">
        {o.items.map((it, i) => <ItemVendido key={i} it={it} />)}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {fatos.map(([r, v]) => <CartaoDeDado key={r} rotulo={r} valor={v} compacto />)}
      </div>
      <div className="mt-2 flex items-center justify-between rounded-xl border border-[var(--pp-border)] bg-white p-2.5">
        <span className="text-xs font-semibold text-[var(--pp-text-muted)]">Subtotal · Lucro estimado</span>
        <span className="text-sm font-semibold text-[var(--pp-text)]">{formatCurrency(orderTotal(o))} <span className={margem >= 0 ? "text-[#1F7A3D]" : "text-[#C81E4A]"}>· {formatCurrency(margem)}</span></span>
      </div>

      <p className="mb-2 mt-3 text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Auditoria</p>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {auditoria.map(([r, v]) => <CartaoDeDado key={r} rotulo={r} valor={v} compacto classeDoValor="text-xs" />)}
      </div>
    </div>
  );
}

function CartaoDeCupom(props) {
  const { o, aberto, acao, anomalias, arquivado, margem, selecionado, menuAberto, menuAnchorsRef, aoSelecionar, aoVisualizar, aoExpandir, aoReimprimir, aoAlternarMenu, aoFecharMenu, itensDoMenu } = props;
  const dataCurta = o.createdAtISO
    ? new Date(o.createdAtISO).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : o.createdAt;
  const apoio = [rotuloMesa(o.table) || "Balcão", comandaVisivel(o.command) && rotuloComanda(o.command), o.customer, dataCurta, formaDePagamentoDe(o)].filter(Boolean);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
        <input aria-label="Selecionar cupom" type="checkbox" checked={selecionado} onChange={aoSelecionar} />
        <div className="min-w-0 flex-[1_1_14rem]">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="text-sm font-semibold text-[#012E46]">{rotuloNumeroPedidoDia(o)}</span>
            {o.status === "cancelled" && <BadgeCupom tipo="cancelada">Cancelada</BadgeCupom>}
            {acao?.reimpressoCount > 0 && <BadgeCupom tipo="reimpressa">Reimpressa{acao.reimpressoCount > 1 ? ` ×${acao.reimpressoCount}` : ""}</BadgeCupom>}
            {acao?.enviadoQuando && <BadgeCupom tipo="enviada">Enviada</BadgeCupom>}
            {arquivado && <BadgeCupom tipo="naoFiscal">Arquivada</BadgeCupom>}
            {anomalias.map((a, i) => <BadgeAnomalia key={i} cor={a.cor}>{a.texto}</BadgeAnomalia>)}
          </p>
          <p className="text-[13px] text-[var(--pp-text-muted)]">{apoio.join(" · ")}</p>
        </div>
        <span className="shrink-0 text-base font-semibold tabular-nums text-[#012E46]">{formatCurrency(totalComTaxa(o))}</span>
        <AcoesDaLinha className="relative">
          <AcaoDaLinha onClick={aoVisualizar} aria-label={`Visualizar ${rotuloNumeroPedidoDia(o)}`}>Visualizar</AcaoDaLinha>
          <AcaoDaLinha onClick={aoReimprimir} aria-label={`Reimprimir ${rotuloNumeroPedidoDia(o)}`}>Reimprimir</AcaoDaLinha>
          <AcaoDaLinha onClick={aoExpandir} aria-expanded={aberto}>{aberto ? "Fechar" : "Detalhes"}</AcaoDaLinha>
          <PrimeButton ref={(el) => { menuAnchorsRef.current[o.id] = el; }} onClick={aoAlternarMenu} title="Mais opções"
            aria-haspopup="menu" aria-expanded={menuAberto}
            variante="ghost" aria-label="Mais opções" compacto><Ellipsis className="h-4 w-4" aria-hidden="true" /></PrimeButton>
          <MenuAcoesCupom anchorsRef={menuAnchorsRef} anchorId={o.id} aberto={menuAberto} onFechar={aoFecharMenu} itens={itensDoMenu} />
        </AcoesDaLinha>
      </div>
      {aberto && <DetalheDoCupom o={o} acao={acao} margem={margem} />}
    </div>
  );
}

function ResumoDosCupons({ pagos, cancelados, valores, itensPorCupom, maiorCupom, menorCupom, maiorLucro, margemDe, tempos }) {
  const numero = (n) => n.toLocaleString("pt-BR");
  const numeroDoCupom = (o) => `Cupom · ${rotuloNumeroPedidoDia(o)}`;
  const arredondado = (min) => formatarDuracaoMin(Math.round(min));
  return (
    <>
      <GradeIndicadores colunas={6}>
        <Indicador rotulo="Cupons pagos" valor={numero(pagos.length)}
          detalhe={itensPorCupom == null ? null : `${itensPorCupom.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} item(ns) por cupom`} />
        <Indicador rotulo="Cupom mediano" valor={pagos.length ? formatCurrency(mediana(valores)) : "—"} detalhe="Metade vendeu até este valor" />
        <Indicador rotulo="Maior venda" valor={maiorCupom ? formatCurrency(totalComTaxa(maiorCupom)) : "—"} detalhe={maiorCupom ? numeroDoCupom(maiorCupom) : null} />
        <Indicador rotulo="Menor venda" valor={menorCupom ? formatCurrency(totalComTaxa(menorCupom)) : "—"} detalhe={menorCupom ? numeroDoCupom(menorCupom) : null} />
        <Indicador rotulo="Maior lucro estimado" valor={maiorLucro ? formatCurrency(margemDe(maiorLucro)) : "—"}
          detalhe={maiorLucro ? `${numeroDoCupom(maiorLucro)} · preço − custo` : "Cadastre o custo dos produtos"} />
        <Indicador rotulo="Cancelados" valor={numero(cancelados.length)} alerta={cancelados.length > 0}
          detalhe={cancelados.length ? `${formatCurrency(cancelados.reduce((s, o) => s + totalComTaxa(o), 0))} não vendidos` : "Nenhum no período"} />
      </GradeIndicadores>

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Cupons por faixa de valor" descricao="Quantidade de vendas em cada faixa">
          <GraficoColunas formatar={(v) => `${v} cupom(ns)`} formatarEixo={(v) => v} destacarMaior rotuloMaior="Faixa mais comum"
            dados={distribuicaoPorValor(valores).map((f) => ({ rotulo: f.rotulo.replace("R$ ", "").replace("acima de ", "> "), valor: f.qtd, total: f.valor }))}
            detalhe={(d) => formatCurrency(d.total)} />
        </Cartao>
        <Cartao titulo="Para onde vai o tempo" descricao="Médias dos cupons com os horários registrados">
          <Composicao formatar={arredondado} vazio="Sem horários de preparo registrados no período."
            partes={[
              { rotulo: "Do pedido até a cozinha", valor: tempos.cozinha, cor: "#89B4CA" },
              { rotulo: "Preparo", valor: tempos.preparo, cor: "#2A6F92" },
              { rotulo: "Do pronto ao pagamento", valor: tempos.fechamento, cor: "#012E46" },
            ]} />
          {tempos.atendimento > 0 && (
            <p className="mt-3 rounded-xl bg-[rgba(1,46,70,0.035)] px-3 py-2 text-xs text-[var(--pp-text-body)]">Do pedido ao pagamento: <b className="text-[#012E46]">{arredondado(tempos.atendimento)}</b> em média. Não há registro separado do momento da entrega.</p>
          )}
        </Cartao>
      </div>
    </>
  );
}

export function RelatorioCupom({ pedidos, products = [], lojaInfo, periodo, ini, fim, currentUser = null }) {
  const [cupomSel, setCupomSel] = useState(null);
  const [cupomVisualizar, setCupomVisualizar] = useState(null);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);
  const [busca, setBusca] = useState("");
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [filtros, setFiltros] = useState(FILTROS_VAZIOS);
  const [ordenacao, setOrdenacao] = useState("recente");
  const [expandidos, setExpandidos] = useState(() => new Set());
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [arquivados, setArquivados] = useState(() => new Set());
  const [mostrarArquivados, setMostrarArquivados] = useState(false);
  // id -> { reimpressoPor, reimpressoQuando, reimpressoCount, enviadoPor, enviadoQuando }
  const [acoesLog, setAcoesLog] = useState(() => new Map());
  const [menuAberto, setMenuAberto] = useState(null); // id do cupom com o menu "⋯" aberto
  const menuAnchorsRef = useRef({}); // id -> botão "⋯", âncora do menu em Portal
  const [toastCupom, setToastCupom] = useState("");

  const pagos = pedidos.filter(ehPago);
  const cancelados = pedidos.filter((o) => o.status === "cancelled");
  const nomeUsuarioAtual = currentUser?.name || currentUser?.email || "Usuário";
  const empresa = lojaInfo?.nome || "Restaurante";
  const valores = pagos.map((o) => totalComTaxa(o));

  // Só o estado que muda de verdade recria o objeto: digitar um caractere que o
  // campo recusa não deve voltar a lista para a página 1.
  const definirFiltro = (chave, valor) => setFiltros((cur) => (cur[chave] === valor ? cur : { ...cur, [chave]: valor }));
  const limparFiltros = () => setFiltros({ ...FILTROS_VAZIOS });
  const ativos = filtrosEstaoAtivos(filtros);

  function registrarAcao(id, tipo) {
    const quando = new Date().toISOString();
    setAcoesLog((cur) => {
      const novo = new Map(cur);
      const atual = novo.get(id) || {};
      if (tipo === "reimpresso") novo.set(id, { ...atual, reimpressoPor: nomeUsuarioAtual, reimpressoQuando: quando, reimpressoCount: (atual.reimpressoCount || 0) + 1 });
      if (tipo === "enviado") novo.set(id, { ...atual, enviadoPor: nomeUsuarioAtual, enviadoQuando: quando });
      return novo;
    });
  }

  // Custo e margem vêm de products (já carregado pelo pai, sem consulta nova).
  const custoPorNome = mapaDeCustos(products);
  const margemDe = (o) => margemDoCupom(o, custoPorNome);
  const temCusto = haCusto(products, pagos);

  const tempos = {
    preparo: mediaDoTempo(pagos, tempoDePreparo),
    cozinha: mediaDoTempo(pagos, tempoAteACozinha),
    fechamento: mediaDoTempo(pagos, tempoDeFechamento),
    atendimento: mediaDoTempo(pagos, tempoDaVenda),
  };
  const itensPorCupom = pagos.length ? pagos.reduce((s, o) => s + o.items.reduce((x, it) => x + it.quantity, 0), 0) / pagos.length : null;
  const porTotal = [...pagos].sort((a, b) => totalComTaxa(b) - totalComTaxa(a));
  const maiorCupom = porTotal[0] || null;
  const menorCupom = porTotal[porTotal.length - 1] || null;
  const maiorLucro = temCusto ? [...pagos].sort((a, b) => margemDe(b) - margemDe(a))[0] || null : null;

  const anomaliasDe = (o) => anomaliasDoCupom(o, { custoPorNome, acoesLog, mediaPreparo: tempos.preparo, mediaCozinha: tempos.cozinha });

  // Busca, filtros e ordenação rodam localmente sobre os pedidos carregados.
  const ordemAlfabetica = (a, b) => a.localeCompare(b, "pt-BR");
  const formasDisponiveis = Array.from(new Set(pagos.map(formaDePagamentoDe))).sort(ordemAlfabetica);
  const catPorNomeProd = Object.fromEntries(products.map((p) => [p.name, p.category]));
  const categoriasDisponiveis = Array.from(new Set(pagos.flatMap((o) => o.items.map((it) => categoriaDoItem(it, catPorNomeProd))))).sort(ordemAlfabetica);
  const baseVisivel = mostrarArquivados ? pagos : pagos.filter((o) => !arquivados.has(o.id));
  const contexto = { busca, filtros, catPorNomeProd, acoesLog, custoPorNome };
  const ordenados = ordenarCupons(baseVisivel.filter((o) => cupomPassaNosFiltros(o, contexto)), ordenacao, custoPorNome);

  // Volta para a página 1 ao mudar período, filtro, busca, ordenação ou a quantidade por página.
  useEffect(() => { setPagina(1); }, [periodo, ini, fim, porPagina, busca, filtros, ordenacao, mostrarArquivados]);
  const totalPaginas = Math.max(1, Math.ceil(ordenados.length / porPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = ordenados.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina);

  // Nunca deixa um menu "⋯" aberto ancorado a um botão que saiu da lista visível.
  useEffect(() => { setMenuAberto(null); }, [paginaAtual, busca, filtros, ordenacao, mostrarArquivados]);

  function alternar(setConjunto, id) {
    setConjunto((cur) => {
      const novo = new Set(cur);
      if (novo.has(id)) novo.delete(id); else novo.add(id);
      return novo;
    });
  }
  function avisar(msg) {
    setToastCupom(msg);
    setTimeout(() => setToastCupom(""), 2000);
  }
  const cuponsSelecionados = () => Array.from(selecionados).map((id) => pagos.find((o) => o.id === id)).filter(Boolean);

  // Reimpressão em lote: versão compacta, sem abrir o modal por item.
  function imprimirCupomRapido(original) {
    const o = pedidoSeguro(original);
    abrirImpressaoTermica(`Cupom · ${rotuloNumeroPedidoDia(o)}`, corpoTermicoResumido(o, empresa));
  }
  function reimprimirSelecionados() {
    if (selecionados.size === 0) return;
    const ids = Array.from(selecionados);
    ids.forEach((id) => {
      const o = pagos.find((x) => x.id === id);
      if (o) imprimirCupomRapido(o);
      registrarAcao(id, "reimpresso");
    });
    avisar(`${ids.length} cupom(ns) enviado(s) para impressão. Libere pop-ups se alguma janela não abrir.`);
  }
  async function enviarSelecionadosWhatsApp() {
    if (selecionados.size === 0) return;
    const ids = Array.from(selecionados);
    const itens = ids.map((id) => pagos.find((o) => o.id === id)).filter(Boolean);
    if (itens.length === 0) return;
    const texto = `Resumo de ${itens.length} cupom(ns):\n` + itens.map((o) => `Cupom · ${rotuloNumeroPedidoDia(o)} — ${formatCurrency(totalComTaxa(o))}`).join("\n");
    const fone = await confirmar({ titulo: "Enviar por WhatsApp", mensagem: "Informe o telefone do destinatário, com DDD.", confirmar: "Enviar", perigo: false, campo: { rotulo: "Telefone (ex.: 11999998888)", tipo: "tel", obrigatorio: true } });
    if (!fone) return;
    window.open(`https://wa.me/55${fone.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`, "_blank");
    ids.forEach((id) => registrarAcao(id, "enviado"));
  }
  // lista: o menu "⋯" de um cupom chama com [o]; o lote usa a seleção.
  function enviarCupomEmail(lista) {
    if (!lista || lista.length === 0) return;
    const assunto = `Resumo de ${lista.length} cupom(ns) — ${empresa}`;
    const corpo = lista.map((o) => `Cupom · ${rotuloNumeroPedidoDia(o)} — ${o.table || "Balcão"} — ${formatCurrency(totalComTaxa(o))}`).join("\n");
    window.open(`mailto:?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`, "_blank");
    lista.forEach((o) => registrarAcao(o.id, "enviado"));
  }
  function enviarSelecionadosEmail() {
    if (selecionados.size === 0) return;
    enviarCupomEmail(cuponsSelecionados());
  }
  function arquivarSelecionados() {
    if (selecionados.size === 0) return;
    const ids = Array.from(selecionados);
    setArquivados((cur) => new Set([...cur, ...ids]));
    setSelecionados(() => new Set());
    avisar(`${ids.length} cupom(ns) arquivado(s) nesta sessão. Use "Mostrar arquivados" para vê-los novamente.`);
  }
  // lista: o menu "⋯" exporta só [o]; sem argumento exporta a listagem filtrada.
  function exportarCupomPDF(lista = ordenados) {
    const html = htmlDaListaDeCupons(lista.map(pedidoSeguro), empresa);
    const janela = window.open("", "_blank", "width=900,height=1000");
    if (!janela) return;
    janela.document.write(html);
    janela.document.close();
  }
  function exportarCupomExcel() {
    baixarCsv(`cupons-${periodo}.csv`, CABECALHO_DO_CSV, linhasDoCsv(ordenados));
  }

  const abrirCupom = (o, tipo) => { setCupomSel(o); registrarAcao(o.id, tipo); };
  async function alternarArquivo(o) {
    const pedido = `Arquivar o cupom ${numeroPedidoDia(o)}? Ele deixa de aparecer na listagem (nesta sessão), a menos que "Mostrar arquivados" esteja marcado.`;
    if (!arquivados.has(o.id) && (await confirmar({ titulo: "Arquivar cupom", mensagem: pedido, confirmar: "Arquivar" })) === null) return;
    alternar(setArquivados, o.id);
  }
  function itensDoMenu(o) {
    const arquivado = arquivados.has(o.id);
    return [
      { icone: <Eye className="h-4 w-4" />, label: "Visualizar cupom", onClick: () => setCupomVisualizar(o) },
      { icone: <Printer className="h-4 w-4" />, label: "Reimprimir", onClick: () => abrirCupom(o, "reimpresso") },
      { icone: <FileText className="h-4 w-4" />, label: "Exportar PDF", onClick: () => exportarCupomPDF([o]) },
      { icone: <MessageCircle className="h-4 w-4" />, label: "Enviar por WhatsApp", onClick: () => abrirCupom(o, "enviado") },
      { icone: <Mail className="h-4 w-4" />, label: "Enviar por e-mail", onClick: () => enviarCupomEmail([o]) },
      { icone: <Clock className="h-4 w-4" />, label: "Ver auditoria", onClick: () => setExpandidos((cur) => new Set(cur).add(o.id)) },
      { icone: <Archive className="h-4 w-4" />, label: arquivado ? "Desarquivar" : "Arquivar", perigo: !arquivado, onClick: () => alternarArquivo(o) },
    ];
  }

  const paginaInteiraMarcada = visiveis.length > 0 && visiveis.every((o) => selecionados.has(o.id));
  const marcarPagina = (marcar) => setSelecionados((cur) => {
    const novo = new Set(cur);
    visiveis.forEach((o) => (marcar ? novo.add(o.id) : novo.delete(o.id)));
    return novo;
  });
  const semSelecao = selecionados.size === 0;
  const logDe = cupomVisualizar ? acoesLog.get(cupomVisualizar.id) : undefined;

  return (
    <div className="space-y-4">
      <ResumoDosCupons pagos={pagos} cancelados={cancelados} valores={valores} itensPorCupom={itensPorCupom}
        maiorCupom={maiorCupom} menorCupom={menorCupom} maiorLucro={maiorLucro} margemDe={margemDe} tempos={tempos} />

      <BarraDaLista>
        <CampoBusca rotulo="Buscar por Pedido Nº, externo, interno, whatsapp, pix, cliente, produto, valor" placeholder="Pedido, cliente, produto ou valor" valor={busca} onMudar={setBusca} />
        <DropdownSelect ariaLabel="Ordenar por" valor={ordenacao} onSelecionar={setOrdenacao} opcoes={ORDENACOES}
          className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[#012E46] outline-none transition hover:bg-[rgba(1,46,70,0.04)] focus:border-[#012E46]" />
        <PrimeButton variante="ghost" aria-expanded={mostrarFiltros} onClick={() => setMostrarFiltros((v) => !v)}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Filtros{ativos ? " (ativos)" : ""}</PrimeButton>
      </BarraDaLista>
      {mostrarFiltros && (
        <div className="rounded-xl border border-[var(--pp-border)] bg-white p-4">
          <PainelDeFiltros filtros={filtros} definir={definirFiltro} limpar={limparFiltros} ativos={ativos}
            categorias={categoriasDisponiveis} formas={formasDisponiveis} />
          <label className="mt-3 flex min-h-11 items-center gap-2 text-[13px] text-[var(--pp-text)]">
            <input type="checkbox" checked={mostrarArquivados} onChange={(e) => setMostrarArquivados(e.target.checked)} />
            Mostrar arquivados {arquivados.size > 0 ? `(${arquivados.size})` : ""}
          </label>
        </div>
      )}
      {toastCupom && <p className="pp-anim-fade rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.035)] px-4 py-2.5 text-xs text-[var(--pp-text-body)]">{toastCupom}</p>}

      {ordenados.length === 0 && (
        <p className="rounded-xl border border-[var(--pp-border)] bg-white px-5 py-6 text-center text-sm text-[var(--pp-text-muted)]">
          {pagos.length === 0 ? "Nenhum cupom pago no período." : "Nenhum cupom encontrado para os filtros aplicados."}
        </p>
      )}
      <div className={ordenados.length ? CLASSE_LISTA : ""}>
        {ordenados.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
            <label className="flex min-h-11 flex-1 items-center gap-4 text-[13px] text-[var(--pp-text)] sm:min-h-9">
              <input type="checkbox" checked={paginaInteiraMarcada} onChange={(e) => marcarPagina(e.target.checked)} />
              <span>{semSelecao ? "Selecionar página" : `${selecionados.size} selecionado(s)`}</span>
            </label>
            <AcoesDaLinha>
              {semSelecao ? (
                <>
                  <AcaoDaLinha onClick={() => exportarCupomPDF()}><FileText className="h-4 w-4" aria-hidden="true" />PDF da lista</AcaoDaLinha>
                  <AcaoDaLinha onClick={exportarCupomExcel}><Download className="h-4 w-4" aria-hidden="true" />CSV da lista</AcaoDaLinha>
                </>
              ) : (
                <>
                  <AcaoDaLinha onClick={reimprimirSelecionados}>Imprimir selecionados</AcaoDaLinha>
                  <AcaoDaLinha onClick={enviarSelecionadosWhatsApp}>WhatsApp</AcaoDaLinha>
                  <AcaoDaLinha onClick={enviarSelecionadosEmail}>E-mail</AcaoDaLinha>
                  <AcaoDaLinha onClick={arquivarSelecionados}>Arquivar</AcaoDaLinha>
                </>
              )}
            </AcoesDaLinha>
          </div>
        )}
        {visiveis.map((o) => (
          <CartaoDeCupom key={o.id} o={o} aberto={expandidos.has(o.id)} acao={acoesLog.get(o.id)} anomalias={anomaliasDe(o)}
            arquivado={arquivados.has(o.id)} margem={margemDe(o)} selecionado={selecionados.has(o.id)}
            menuAberto={menuAberto === o.id} menuAnchorsRef={menuAnchorsRef} itensDoMenu={itensDoMenu(o)}
            aoSelecionar={() => alternar(setSelecionados, o.id)} aoVisualizar={() => setCupomVisualizar(o)}
            aoExpandir={() => alternar(setExpandidos, o.id)} aoReimprimir={() => abrirCupom(o, "reimpresso")}
            aoAlternarMenu={() => setMenuAberto((cur) => (cur === o.id ? null : o.id))} aoFecharMenu={() => setMenuAberto(null)} />
        ))}
      </div>

      <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={ordenados.length} porPagina={porPagina}
        onMudar={setPagina} rotulo="cupom(ns)" porPaginaOpcoes={[10, 20, 50, 100]} onMudarPorPagina={setPorPagina} mostrarExtremos />

      {cupomSel && <CupomNaoFiscalModal pedido={cupomSel} lojaInfo={lojaInfo} onFechar={() => setCupomSel(null)} onAcao={(tipo) => registrarAcao(cupomSel.id, tipo === "whatsapp" ? "enviado" : "reimpresso")} />}
      {cupomVisualizar && (
        <ModalVisualizarCupom pedido={cupomVisualizar} lojaInfo={lojaInfo} custoPorNome={custoPorNome} anomalias={anomaliasDe(cupomVisualizar)}
          acao={{ reimpresso: logDe?.reimpressoPor ? { por: logDe.reimpressoPor, quando: logDe.reimpressoQuando } : null,
                  enviado: logDe?.enviadoPor ? { por: logDe.enviadoPor, quando: logDe.enviadoQuando } : null }}
          onFechar={() => setCupomVisualizar(null)}
          onReimprimir={() => { abrirCupom(cupomVisualizar, "reimpresso"); setCupomVisualizar(null); }}
          onEnviar={() => { abrirCupom(cupomVisualizar, "enviado"); setCupomVisualizar(null); }} />
      )}
    </div>
  );
}
