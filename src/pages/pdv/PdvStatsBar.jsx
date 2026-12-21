// Faixa de resumo do turno do caixa: um botão que abre o detalhe na janela central do sistema.

// Pacotes externos
import { useState } from "react";
import { Bike, CheckCircle2, ChefHat, ChevronDown, DoorClosed, DoorOpen, Flame, Hourglass, PackageCheck, Percent, PieChart, Ticket, TrendingUp, UtensilsCrossed, Wallet } from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import ModalCentral from "../../components/ModalCentral.jsx";
import {
  rotuloNumeroPedido,
  rotuloMesa,
  rotuloComanda,
} from "../../lib/numeroPedido";
import { resumoDosPedidos } from "../../lib/parametrosCaixa";

// Módulos do PDV
import { analisarTurno } from "./pdvAnaliseTurno";
import {
  ehPedidoExterno,
  formatCurrency,
} from "./pdvHelpers";

const CLASSE_FAIXA = "flex min-h-11 w-full items-center gap-2 rounded-xl px-1 text-left active:scale-[0.99] sm:justify-between lg:min-h-9";
const CLASSE_GRADE_ANALISE = "mt-2 grid gap-2 sm:grid-cols-2";
const CLASSE_CARTAO = "rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5";
const CLASSE_CARTAO_TOPO = "mb-1 flex items-center gap-1.5 text-[var(--pp-text-muted)]";
const CLASSE_TRILHO = "h-1.5 overflow-hidden rounded-full bg-[#FFFFFF]";
const CLASSE_BARRA_TOPO = "mb-0.5 flex items-center justify-between gap-2 text-[11px]";
const CLASSE_LISTA_INDICADORES = "mt-2 space-y-2 text-[11px]";
const CLASSE_CORPO_DA_CONTA = "min-w-0";
const CLASSE_CABECALHO_GRUPO = "mb-1.5 flex items-center justify-between gap-2";
const COZINHA_VAZIA = { recebido: 0, preparando: 0, pronto: 0, retirado: 0 };
const PAGAMENTOS_NA_LISTA = 30;

// Cores de texto e peças de estilo repetidas no resumo.
const COR = {
  azul: "text-[#012E46]",
  verde: "text-[#1F7A3D]",
  destaque: "text-[var(--pp-primary-text)]",
  normal: "text-[var(--pp-text)]",
  corpo: "text-[var(--pp-text-body)]",
};
const ESTILO = {
  titulinho: "text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]",
  selo: "rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase",
  linha: "flex items-center justify-between gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5",
};

/** Cartão de número do resumo: ícone, rótulo, valor e cor do valor. */
const cartao = (Icone, rotulo, valor, cor) => ({ Icone, rotulo, valor, cor });

/** Faixa clicável (celular mostra os números principais; telas maiores só o convite). */
function FaixaDoTurno({ faturamentoDia, mesasDisponiveis, pagamentoPendente, aoAbrir }) {
  const faturamentoTexto = formatCurrency(faturamentoDia);
  const aguardando = pagamentoPendente > 0 && <span className={COR.azul}>{pagamentoPendente} aguardando pagto.</span>;
  const desenho = (
    <button type="button" onClick={aoAbrir} className={CLASSE_FAIXA}>
      {/* No celular a faixa de turno não exibe números; eles são repetidos aqui. */}
      <span className="min-w-0 flex-1 sm:hidden">
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">
          <span className="tabular-nums">{faturamentoTexto}</span>
          <span className={COR.verde}>{mesasDisponiveis} livres</span>
          {aguardando}
        </span>
      </span>
      <span className="hidden shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)] sm:inline">Análise completa do turno</span>
      <span className="shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)] sm:hidden">ver resumo</span>
      <ChevronDown size={14} className="shrink-0 text-[var(--pp-text-muted)]" aria-hidden="true" />
    </button>
  );
  return desenho;
}

export default function PdvStatsBar({ agora, ...resumo }) {
  const [aberto, setAberto] = useState(false);
  const { mesasDisponiveis = 0, pagamentoPendente = 0, faturamentoDia = 0 } = resumo;
  const borda = { paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" };
  return (
    <section className="shrink-0 border-b border-[var(--pp-border)] bg-white px-3 py-2 sm:px-4 lg:px-4 lg:py-1.5" style={borda}>
      <FaixaDoTurno
        aoAbrir={() => setAberto(true)}
        faturamentoDia={faturamentoDia}
        pagamentoPendente={pagamentoPendente}
        mesasDisponiveis={mesasDisponiveis}
      />
      {aberto && <ResumoDoTurno agora={agora} {...resumo} onFechar={() => setAberto(false)} />}
    </section>
  );
}

function ResumoDoTurno({
  agora,
  mesasDisponiveis = 0,
  mesasOcupadas = 0,
  totalMesas = 0,
  pagamentoPendente = 0,
  pagamentoFinalizado = 0,
  faturamentoDia = 0,
  ticketMedio = 0,
  cozinha = COZINHA_VAZIA,
  contasAbertas = [],
  pagosHoje = [],
  taxaPct = 0,
  onFechar,
}) {
  const analise = analisarTurno({ contasAbertas, pagosHoje, taxaPct, mesasDisponiveis, mesasOcupadas, totalMesas, faturamentoDia });
  const dia = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  const hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const moeda = formatCurrency;

  const cartoesDoTurno = [
    cartao(DoorOpen, "Mesas disponíveis", mesasDisponiveis, COR.verde),
    cartao(DoorClosed, "Mesas ocupadas", mesasOcupadas, COR.destaque),
    cartao(Wallet, "Pag. pendente", pagamentoPendente, COR.azul),
    cartao(CheckCircle2, "Pag. finalizado", pagamentoFinalizado, COR.verde),
    cartao(TrendingUp, "Faturamento", moeda(faturamentoDia), COR.normal),
    cartao(Ticket, "Ticket médio", moeda(ticketMedio), COR.normal),
  ];
  const cartoesFinanceiros = [
    cartao(Hourglass, "Em aberto", moeda(analise.totalAberto), COR.azul),
    cartao(Percent, "Ocupação", `${analise.ocupacaoPct}%`, COR.normal),
    cartao(UtensilsCrossed, "Mesas (pago)", moeda(analise.fatMesa), COR.normal),
    cartao(Bike, "Delivery", moeda(analise.fatDelivery), COR.normal),
  ];
  const cartoesCozinha = [
    cartao(ChefHat, "Recebido", cozinha.recebido, COR.azul),
    cartao(Flame, "Em preparo", cozinha.preparando, COR.destaque),
    cartao(CheckCircle2, "Pronto", cozinha.pronto, COR.verde),
    cartao(PackageCheck, "Retirado", cozinha.retirado, COR.corpo),
  ];

  const botaoFechar = (
    <button type="button" onClick={onFechar} className="btn-laranja min-h-12 w-full rounded-2xl text-sm font-semibold text-[#012E46]">
      Fechar resumo
    </button>
  );
  return (
    <ModalCentral
      ariaLabel="Resumo do turno"
      camada="z-[120]"
      rodape={botaoFechar}
      subtitulo={<span className="inline-block first-letter:uppercase">{dia} · {hora}</span>}
      titulo="Resumo do turno"
      onFechar={onFechar}
    >
      <Grade colunas="sm:grid-cols-3" cartoes={cartoesDoTurno} />

      <Secao Icone={PieChart} titulo="Análise financeira do turno">
        <Grade colunas="sm:grid-cols-4" cartoes={cartoesFinanceiros} />
        <div className={CLASSE_GRADE_ANALISE}>
          <PorForma formas={analise.porForma} />
          <Indicadores analise={analise} />
        </div>
      </Secao>

      <Secao Icone={ChefHat} titulo="Status da cozinha">
        <Grade colunas="sm:grid-cols-4" cartoes={cartoesCozinha} />
      </Secao>

      <ContasAbertas mesas={analise.contasMesa} delivery={analise.contasDelivery} />
      <PagamentosDeHoje pedidos={analise.pagosOrdenados} taxaPct={taxaPct} />
    </ModalCentral>
  );
}

function Secao({ Icone, titulo, children }) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
        {Icone && <Icone size={13} aria-hidden="true" />}
        {titulo}
      </h3>
      {children}
    </section>
  );
}

function CartaoDeNumero({ Icone, rotulo, valor, cor }) {
  const desenho = (
    <div className={CLASSE_CARTAO}>
      <div className={CLASSE_CARTAO_TOPO}>
        <Icone size={14} aria-hidden="true" />
        <p className="text-[10px] font-semibold uppercase tracking-wide">{rotulo}</p>
      </div>
      <p className={`truncate text-lg font-semibold tabular-nums ${cor}`}>{valor}</p>
    </div>
  );
  return desenho;
}

function Grade({ colunas, cartoes }) {
  const desenho = (
    <div className={`grid grid-cols-2 gap-2 ${colunas}`}>
      {cartoes.map((dados) => <CartaoDeNumero key={dados.rotulo} {...dados} />)}
    </div>
  );
  return desenho;
}

function Vazio({ children, className = "py-4 text-sm" }) {
  return (
    <p className={`rounded-xl border border-dashed border-[var(--pp-border)] px-3 text-center text-[var(--pp-text-muted)] ${className}`}>
      {children}
    </p>
  );
}

function Quadro({ titulo, children }) {
  return (
    <div className={CLASSE_CARTAO}>
      <p className={ESTILO.titulinho}>{titulo}</p>
      {children}
    </div>
  );
}

/** Trilho com a barra preenchida; a barra nunca fica menor que 4% para continuar visível. */
function TrilhoDaForma({ pct }) {
  const largura = `${Math.max(4, pct)}%`;
  return (
    <div className={CLASSE_TRILHO}>
      <div className="h-full rounded-full bg-[var(--pp-primary)]" style={{ width: largura }} />
    </div>
  );
}

function BarraDaForma({ forma }) {
  const { nome, valor, pct, qtd } = forma;
  const palavraPagamento = qtd === 1 ? "pagamento" : "pagamentos";
  return (
    <li>
      <div className={CLASSE_BARRA_TOPO}>
        <span className="truncate font-semibold text-[var(--pp-text)]">{nome}</span>
        <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(valor)}</span>
      </div>
      <TrilhoDaForma pct={pct} />
      <p className="mt-0.5 text-[9px] font-semibold text-[var(--pp-text-muted)]">{pct}% · {qtd} {palavraPagamento}</p>
    </li>
  );
}

function PorForma({ formas }) {
  const vazio = formas.length === 0;
  return (
    <Quadro titulo="Por forma de pagamento">
      {vazio && <p className="mt-2 text-xs font-semibold text-[var(--pp-text-muted)]">Nenhum pagamento registrado hoje.</p>}
      {!vazio && <ul className="mt-2 space-y-1.5">{formas.map((f) => <BarraDaForma key={f.nome} forma={f} />)}</ul>}
    </Quadro>
  );
}

function Indicadores({ analise }) {
  const moeda = formatCurrency;
  const linhas = [
    ["Pedidos pagos", analise.qtdPagos],
    ["Contas em aberto", analise.qtdAberto],
    ["Abertas · mesa", analise.contasMesa.length],
    ["Abertas · delivery", analise.contasDelivery.length],
    ["Ticket médio mesa", moeda(analise.ticketMesa)],
    ["Ticket médio delivery", moeda(analise.ticketDelivery)],
    ["Maior venda", moeda(analise.maiorVenda)],
    ["Potencial do aberto", moeda(analise.totalAberto), COR.destaque],
  ];
  const desenho = (
    <Quadro titulo="Indicadores do dia">
      <ul className={CLASSE_LISTA_INDICADORES}>
        {linhas.map(([rotulo, valor, cor = COR.normal]) => (
          <li key={rotulo} className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)]/70 pb-1.5 last:border-0 last:pb-0">
            <span className="font-semibold text-[var(--pp-text-muted)]">{rotulo}</span>
            <span className={`font-semibold tabular-nums ${cor}`}>{valor}</span>
          </li>
        ))}
      </ul>
    </Quadro>
  );
  return desenho;
}

const corDoSelo = (externo) => (externo ? "bg-[#E0F0F4] text-[#012E46]" : "bg-[#FCE8D4] text-[#012E46]");

/** Linha de conta (aberta ou paga): selos, título, detalhe e valor à direita. */
function LinhaDeConta({ selos, titulo, detalhe, valor, corValor = COR.normal }) {
  return (
    <li className={ESTILO.linha}>
      <div className={CLASSE_CORPO_DA_CONTA}>
        <div className="flex flex-wrap items-center gap-1.5">
          {selos}
          <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{titulo}</p>
        </div>
        <p className="truncate text-xs font-semibold text-[var(--pp-text-muted)]">{detalhe}</p>
      </div>
      <span className={`shrink-0 text-sm font-semibold tabular-nums ${corValor}`}>{valor}</span>
    </li>
  );
}

const Selo = ({ cor, children }) => <span className={`${ESTILO.selo} ${cor}`}>{children}</span>;

function tipoDaConta({ mesa, externo }) {
  const nome = mesa || "";
  if (/entreg/i.test(nome)) return "Entrega";
  if (/retir/i.test(nome)) return "Retirada";
  return externo ? "Delivery" : "Mesa";
}

function situacaoDaConta({ solicitada, pendentePreparo }) {
  if (solicitada) return "Pagamento solicitado";
  return pendentePreparo ? "Em preparo" : "Em consumo";
}

function ContaAberta({ conta }) {
  const comandas = (conta.comandas || []).filter(Boolean).join(", ");
  const titulo = conta.externo && comandas ? `#${comandas}` : conta.mesa;
  const detalhe = [
    conta.cliente || "Cliente não identificado",
    !conta.externo && comandas,
    conta.telefone,
    situacaoDaConta(conta),
  ].filter(Boolean).join(" · ");
  const selos = (
    <>
      <Selo cor={corDoSelo(conta.externo)}>{tipoDaConta(conta)}</Selo>
      {conta.solicitada && <Selo cor="bg-[#FBEFC4] text-[#012E46]">Conta pedida</Selo>}
    </>
  );
  return <LinhaDeConta selos={selos} titulo={titulo} detalhe={detalhe} valor={formatCurrency(conta.total)} />;
}

function CabecalhoDoGrupo({ titulo, Icone, quantidade }) {
  const desenho = (
    <div className={CLASSE_CABECALHO_GRUPO}>
      <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text)]">
        <Icone size={13} className={COR.destaque} aria-hidden="true" />{titulo}
      </p>
      <span className="rounded-full border border-[var(--pp-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pp-text-body)]">{quantidade}</span>
    </div>
  );
  return desenho;
}

function GrupoDeContas({ titulo, Icone, contas, vazio }) {
  const corpo = contas.length === 0
    ? <Vazio className="py-3 text-xs">{vazio}</Vazio>
    : <ul className="space-y-2">{contas.map((c) => <ContaAberta key={c.key} conta={c} />)}</ul>;
  return (
    <div>
      <CabecalhoDoGrupo titulo={titulo} Icone={Icone} quantidade={contas.length} />
      {corpo}
    </div>
  );
}

function ContasAbertas({ mesas, delivery }) {
  const total = mesas.length + delivery.length;
  const desenho = (
    <Secao titulo={`Contas em aberto (${total})`}>
      {total === 0 ? <Vazio>Nenhuma conta aberta no momento.</Vazio> : (
        <div className="space-y-4">
          <GrupoDeContas titulo="Mesas" Icone={UtensilsCrossed} contas={mesas} vazio="Nenhuma mesa com conta aberta." />
          <GrupoDeContas titulo="Delivery" Icone={Bike} contas={delivery} vazio="Nenhum pedido delivery em aberto." />
        </div>
      )}
    </Secao>
  );
  return desenho;
}

function PagamentoFeito({ pedido, taxaPct }) {
  const externo = ehPedidoExterno(pedido);
  const detalhe = [pedido.customer || "Cliente", rotuloNumeroPedido(pedido), pedido.pagamentoForma].filter(Boolean).join(" · ");
  return (
    <LinhaDeConta
      corValor={COR.verde}
      detalhe={detalhe}
      selos={<Selo cor={corDoSelo(externo)}>{externo ? "Delivery" : "Mesa"}</Selo>}
      titulo={rotuloMesa(pedido.table) || rotuloComanda(pedido.command)}
      valor={formatCurrency(resumoDosPedidos([pedido], taxaPct).total)}
    />
  );
}

function PagamentosDeHoje({ pedidos, taxaPct }) {
  const recentes = pedidos.slice(0, PAGAMENTOS_NA_LISTA);
  return (
    <Secao titulo={`Pagamentos de hoje (${pedidos.length})`}>
      {pedidos.length === 0 ? <Vazio>Nenhum pagamento registrado hoje.</Vazio> : (
        <ul className="space-y-2">{recentes.map((o) => <PagamentoFeito key={o.id} pedido={o} taxaPct={taxaPct} />)}</ul>
      )}
    </Secao>
  );
}
