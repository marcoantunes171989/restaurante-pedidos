import { useMemo, useState } from "react";
import {
  ChevronDown, X, DoorClosed, DoorOpen, Wallet, CheckCircle2, TrendingUp, Ticket,
  ChefHat, Flame, PackageCheck, PieChart, Hourglass, Bike, UtensilsCrossed, Percent,
} from "lucide-react";
import { rotuloNumeroPedido, rotuloMesa, rotuloComanda } from "../../lib/numeroPedido";
import { ehPedidoExterno, formatCurrency } from "./pdvHelpers";
import { resumoDosPedidos } from "../../lib/parametrosCaixa";

/**
 * Faixa de resumo do turno — botão abre detalhe (métricas + análise financeira).
 * Padrão clean/branco alinhado ao restante do PDV Pedido Prime.
 */
export default function PdvStatsBar({
  agora,
  mesasDisponiveis = 0,
  mesasOcupadas = 0,
  totalMesas = 0,
  pagamentoPendente = 0,
  pagamentoFinalizado = 0,
  faturamentoDia = 0,
  ticketMedio = 0,
  cozinha = { recebido: 0, preparando: 0, pronto: 0, retirado: 0 },
  contasAbertas = [],
  pagosHoje = [],
  taxaPct = 0,
}) {
  const [modalAberto, setModalAberto] = useState(false);
  const horaTurno = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dataCompleta = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });

  return (
    <section
      className="shrink-0 border-b border-[var(--pp-border)] bg-white px-3 py-2 sm:px-4 lg:px-4 lg:py-1.5"
      style={{ paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" }}
    >
      {/* Uma linha só, poucos números — o detalhe completo (cozinha, financeiro,
          contas) fica no "ver resumo do turno", a um toque de distância. */}
      <button
        type="button"
        onClick={() => setModalAberto(true)}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-1 text-left active:scale-[0.99] sm:justify-between lg:min-h-9"
      >
        {/* Abaixo de sm, a faixa de turno (PdvFaixaTurno) não mostra número nenhum
            (só "Venda PDV"): repete aqui. De sm pra cima ela já mostra turno,
            faturamento, ticket médio, mesas livres e pendentes — não repetir. */}
        <span className="min-w-0 flex-1 sm:hidden">
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">
            <span className="tabular-nums">{formatCurrency(faturamentoDia)}</span>
            <span className="text-[#1F7A3D]">{mesasDisponiveis} livres</span>
            {pagamentoPendente > 0 && <span className="text-[#012E46]">{pagamentoPendente} aguardando pagto.</span>}
          </span>
        </span>
        <span className="hidden shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)] sm:inline">Análise completa do turno</span>
        <span className="shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)] sm:hidden">ver resumo</span>
        <ChevronDown size={14} className="shrink-0 text-[var(--pp-text-muted)]" aria-hidden="true" />
      </button>

      {modalAberto && (
        <ModalResumoTurno
          dataCompleta={dataCompleta}
          horaTurno={horaTurno}
          mesasDisponiveis={mesasDisponiveis}
          mesasOcupadas={mesasOcupadas}
          totalMesas={totalMesas}
          pagamentoPendente={pagamentoPendente}
          pagamentoFinalizado={pagamentoFinalizado}
          faturamentoDia={faturamentoDia}
          ticketMedio={ticketMedio}
          cozinha={cozinha}
          contasAbertas={contasAbertas}
          pagosHoje={pagosHoje}
          taxaPct={taxaPct}
          onFechar={() => setModalAberto(false)}
        />
      )}
    </section>
  );
}

function ModalResumoTurno({
  dataCompleta,
  horaTurno,
  mesasDisponiveis,
  mesasOcupadas,
  totalMesas = 0,
  pagamentoPendente,
  pagamentoFinalizado,
  faturamentoDia,
  ticketMedio,
  cozinha = { recebido: 0, preparando: 0, pronto: 0, retirado: 0 },
  contasAbertas,
  pagosHoje,
  taxaPct = 0,
  onFechar,
}) {
  const analise = useMemo(
    () => montarAnaliseFinanceira({ contasAbertas, pagosHoje, taxaPct, mesasDisponiveis, mesasOcupadas, totalMesas, faturamentoDia }),
    [contasAbertas, pagosHoje, taxaPct, mesasDisponiveis, mesasOcupadas, totalMesas, faturamentoDia],
  );

  const abertasMesa = analise.contasMesa;
  const abertasDelivery = analise.contasDelivery;
  const totalAbertas = abertasMesa.length + abertasDelivery.length;
  const pagos = analise.pagosOrdenados;

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/45 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Resumo do turno"
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-3xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--pp-border)] bg-white px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--pp-primary-text)]">Pedido Prime</p>
            <h2 className="text-base font-semibold text-[var(--pp-text)] sm:text-lg">Resumo do turno</h2>
            <p className="mt-0.5 text-sm capitalize text-[var(--pp-text-muted)]">{dataCompleta} · {horaTurno}</p>
          </div>
          <button type="button" onClick={onFechar} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] bg-white" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain bg-white px-4 py-4 sm:px-5">
          {/* KPIs principais */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <CardMetrica Icon={DoorOpen} label="Mesas disponíveis" valor={mesasDisponiveis} tom="text-[#1F7A3D]" />
            <CardMetrica Icon={DoorClosed} label="Mesas ocupadas" valor={mesasOcupadas} tom="text-[var(--pp-primary-text)]" />
            <CardMetrica Icon={Wallet} label="Pag. pendente" valor={pagamentoPendente} tom="text-[#012E46]" />
            <CardMetrica Icon={CheckCircle2} label="Pag. finalizado" valor={pagamentoFinalizado} tom="text-[#1F7A3D]" />
            <CardMetrica Icon={TrendingUp} label="Faturamento" valor={formatCurrency(faturamentoDia)} tom="text-[var(--pp-text)]" />
            <CardMetrica Icon={Ticket} label="Ticket médio" valor={formatCurrency(ticketMedio)} tom="text-[var(--pp-text)]" />
          </div>

          {/* Análise financeira */}
          <section>
            <SecaoTitulo Icon={PieChart} titulo="Análise financeira do turno" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <CardMetrica Icon={Hourglass} label="Em aberto" valor={formatCurrency(analise.totalAberto)} tom="text-[#012E46]" />
              <CardMetrica Icon={Percent} label="Ocupação" valor={`${analise.ocupacaoPct}%`} tom="text-[var(--pp-text)]" />
              <CardMetrica Icon={UtensilsCrossed} label="Mesas (pago)" valor={formatCurrency(analise.fatMesa)} tom="text-[var(--pp-text)]" />
              <CardMetrica Icon={Bike} label="Delivery" valor={formatCurrency(analise.fatDelivery)} tom="text-[var(--pp-text)]" />
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Por forma de pagamento</p>
                {analise.porForma.length === 0 ? (
                  <p className="mt-2 text-xs font-semibold text-[var(--pp-text-muted)]">Nenhum pagamento registrado hoje.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {analise.porForma.map((f) => (
                      <li key={f.nome}>
                        <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate font-semibold text-[var(--pp-text)]">{f.nome}</span>
                          <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(f.valor)}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[#FFFFFF]">
                          <div
                            className="h-full rounded-full bg-[var(--pp-primary)]"
                            style={{ width: `${Math.max(4, f.pct)}%` }}
                          />
                        </div>
                        <p className="mt-0.5 text-[9px] font-semibold text-[var(--pp-text-muted)]">{f.pct}% · {f.qtd} {f.qtd === 1 ? "pagamento" : "pagamentos"}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Indicadores do dia</p>
                <ul className="mt-2 space-y-2 text-[11px]">
                  <IndicadorLinha label="Pedidos pagos" valor={String(analise.qtdPagos)} />
                  <IndicadorLinha label="Contas em aberto" valor={String(analise.qtdAberto)} />
                  <IndicadorLinha label="Abertas · mesa" valor={String(abertasMesa.length)} />
                  <IndicadorLinha label="Abertas · delivery" valor={String(abertasDelivery.length)} />
                  <IndicadorLinha label="Ticket médio mesa" valor={formatCurrency(analise.ticketMesa)} />
                  <IndicadorLinha label="Ticket médio delivery" valor={formatCurrency(analise.ticketDelivery)} />
                  <IndicadorLinha label="Maior venda" valor={formatCurrency(analise.maiorVenda)} />
                  <IndicadorLinha label="Potencial do aberto" valor={formatCurrency(analise.totalAberto)} destaque />
                </ul>
              </div>
            </div>
          </section>

          <section>
            <SecaoTitulo Icon={ChefHat} titulo="Status da cozinha" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <CardMetrica Icon={ChefHat} label="Recebido" valor={cozinha.recebido} tom="text-[#012E46]" />
              <CardMetrica Icon={Flame} label="Em preparo" valor={cozinha.preparando} tom="text-[var(--pp-primary-text)]" />
              <CardMetrica Icon={CheckCircle2} label="Pronto" valor={cozinha.pronto} tom="text-[#1F7A3D]" />
              <CardMetrica Icon={PackageCheck} label="Retirado" valor={cozinha.retirado} tom="text-[var(--pp-text-body)]" />
            </div>
          </section>

          <section>
            <SecaoTitulo titulo={`Contas em aberto (${totalAbertas})`} />
            {totalAbertas === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--pp-border)] px-3 py-4 text-center text-sm text-[var(--pp-text-muted)]">
                Nenhuma conta aberta no momento.
              </p>
            ) : (
              <div className="space-y-4">
                <GrupoContasAbertas
                  titulo="Mesas"
                  Icon={UtensilsCrossed}
                  contas={abertasMesa}
                  vazio="Nenhuma mesa com conta aberta."
                />
                <GrupoContasAbertas
                  titulo="Delivery"
                  Icon={Bike}
                  contas={abertasDelivery}
                  vazio="Nenhum pedido delivery em aberto."
                />
              </div>
            )}
          </section>

          <section>
            <SecaoTitulo titulo={`Pagamentos de hoje (${pagos.length})`} />
            {pagos.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--pp-border)] px-3 py-4 text-center text-sm text-[var(--pp-text-muted)]">Nenhum pagamento registrado hoje.</p>
            ) : (
              <ul className="space-y-2">
                {pagos.slice(0, 30).map((o) => {
                  const tot = resumoDosPedidos([o], taxaPct).total;
                  const externo = ehPedidoExterno(o);
                  return (
                    <li key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                            externo ? "bg-[#E0F0F4] text-[#012E46]" : "bg-[#FCE8D4] text-[#012E46]"
                          }`}>
                            {externo ? "Delivery" : "Mesa"}
                          </span>
                          <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{rotuloMesa(o.table) || rotuloComanda(o.command)}</p>
                        </div>
                        <p className="truncate text-xs font-semibold text-[var(--pp-text-muted)]">
                          {o.customer || "Cliente"} · {rotuloNumeroPedido(o)}
                          {o.pagamentoForma ? ` · ${o.pagamentoForma}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[#1F7A3D]">{formatCurrency(tot)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="shrink-0 border-t border-[var(--pp-border)] bg-white px-4 py-3 sm:px-5">
          <button type="button" onClick={onFechar} className="btn-laranja min-h-12 w-full rounded-2xl text-sm font-semibold text-[#012E46]">
            Fechar resumo
          </button>
        </div>
      </div>
    </div>
  );
}

function montarAnaliseFinanceira({
  contasAbertas = [],
  pagosHoje = [],
  taxaPct = 0,
  mesasDisponiveis = 0,
  mesasOcupadas = 0,
  totalMesas = 0,
  faturamentoDia = 0,
}) {
  const contasMesa = (contasAbertas || []).filter((c) => !c.externo);
  const contasDelivery = (contasAbertas || []).filter((c) => c.externo);
  const totalAberto = (contasAbertas || []).reduce((s, c) => s + (Number(c.total) || 0), 0);

  const pagos = pagosHoje || [];
  let fatMesa = 0;
  let fatDelivery = 0;
  let qtdMesa = 0;
  let qtdDelivery = 0;
  let maiorVenda = 0;
  const mapaForma = {};

  pagos.forEach((o) => {
    const tot = resumoDosPedidos([o], taxaPct).total;
    maiorVenda = Math.max(maiorVenda, tot);
    if (ehPedidoExterno(o)) {
      fatDelivery += tot;
      qtdDelivery += 1;
    } else {
      fatMesa += tot;
      qtdMesa += 1;
    }
    const formas = String(o.pagamentoForma || "Não informado")
      .split(/\s*\+\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const lista = formas.length ? formas : ["Não informado"];
    const parte = tot / lista.length;
    lista.forEach((nome) => {
      if (!mapaForma[nome]) mapaForma[nome] = { nome, valor: 0, qtd: 0 };
      mapaForma[nome].valor += parte;
      mapaForma[nome].qtd += 1;
    });
  });

  const baseFat = faturamentoDia > 0 ? faturamentoDia : fatMesa + fatDelivery;
  const porForma = Object.values(mapaForma)
    .map((f) => ({
      ...f,
      pct: baseFat > 0 ? Math.round((f.valor / baseFat) * 100) : 0,
    }))
    .sort((a, b) => b.valor - a.valor);

  const mesasBase = totalMesas > 0 ? totalMesas : mesasDisponiveis + mesasOcupadas;
  const ocupacaoPct = mesasBase > 0 ? Math.round((mesasOcupadas / mesasBase) * 100) : 0;

  const pagosOrdenados = [...pagos].sort(
    (a, b) => new Date(b.updatedAtISO || b.createdAtISO || 0) - new Date(a.updatedAtISO || a.createdAtISO || 0),
  );

  return {
    contasMesa,
    contasDelivery,
    totalAberto,
    fatMesa,
    fatDelivery,
    ticketMesa: qtdMesa ? fatMesa / qtdMesa : 0,
    ticketDelivery: qtdDelivery ? fatDelivery / qtdDelivery : 0,
    maiorVenda,
    porForma,
    ocupacaoPct,
    qtdPagos: pagos.length,
    qtdAberto: (contasAbertas || []).length,
    pagosOrdenados,
  };
}

function SecaoTitulo({ Icon, titulo }) {
  return (
    <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
      {Icon && <Icon size={13} aria-hidden="true" />}
      {titulo}
    </h3>
  );
}

function IndicadorLinha({ label, valor, destaque }) {
  return (
    <li className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)]/70 pb-1.5 last:border-0 last:pb-0">
      <span className="font-semibold text-[var(--pp-text-muted)]">{label}</span>
      <span className={`font-semibold tabular-nums ${destaque ? "text-[var(--pp-primary-text)]" : "text-[var(--pp-text)]"}`}>{valor}</span>
    </li>
  );
}

function CardMetrica({ Icon, label, valor, tom, className = "" }) {
  return (
    <div className={`rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 ${className}`}>
      <div className="mb-1 flex items-center gap-1.5 text-[var(--pp-text-muted)]">
        <Icon size={14} aria-hidden="true" />
        <p className="text-[10px] font-semibold uppercase tracking-wide">{label}</p>
      </div>
      <p className={`truncate text-lg font-semibold tabular-nums ${tom}`}>{valor}</p>
    </div>
  );
}

function GrupoContasAbertas({ titulo, Icon, contas = [], vazio }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text)]">
          {Icon && <Icon size={13} className="text-[var(--pp-primary-text)]" aria-hidden="true" />}
          {titulo}
        </p>
        <span className="rounded-full border border-[var(--pp-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pp-text-body)]">
          {contas.length}
        </span>
      </div>
      {contas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--pp-border)] px-3 py-3 text-center text-xs text-[var(--pp-text-muted)]">
          {vazio}
        </p>
      ) : (
        <ul className="space-y-2">
          {contas.map((c) => {
            const tipoEntrega = /entreg/i.test(c.mesa || "")
              ? "Entrega"
              : /retir/i.test(c.mesa || "")
                ? "Retirada"
                : c.externo
                  ? "Delivery"
                  : "Mesa";
            const comandas = (c.comandas || []).filter(Boolean).join(", ");
            const statusLabel = c.solicitada
              ? "Pagamento solicitado"
              : c.pendentePreparo
                ? "Em preparo"
                : "Em consumo";
            return (
              <li
                key={c.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                      c.externo ? "bg-[#E0F0F4] text-[#012E46]" : "bg-[#FCE8D4] text-[#012E46]"
                    }`}>
                      {tipoEntrega}
                    </span>
                    {c.solicitada && (
                      <span className="rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase bg-[#FBEFC4] text-[#012E46]">
                        Conta pedida
                      </span>
                    )}
                    <p className="truncate text-sm font-semibold text-[var(--pp-text)]">
                      {c.externo ? (comandas ? `#${comandas}` : c.mesa) : c.mesa}
                    </p>
                  </div>
                  <p className="truncate text-xs font-semibold text-[var(--pp-text-muted)]">
                    {c.cliente || "Cliente não identificado"}
                    {!c.externo && comandas ? ` · ${comandas}` : ""}
                    {c.telefone ? ` · ${c.telefone}` : ""}
                    {` · ${statusLabel}`}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">
                  {formatCurrency(c.total)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
