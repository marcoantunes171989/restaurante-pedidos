// @vitest-environment jsdom
// Compara a faixa/resumo do turno nova com a versão antiga (cópia textual no fim deste arquivo).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Nova from "./PdvStatsBar.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { useState } from "react";
import {
  Bike, CheckCircle2, ChefHat, ChevronDown, DoorClosed, DoorOpen, Flame, Hourglass, PackageCheck,
  Percent, PieChart, Ticket, TrendingUp, UtensilsCrossed, Wallet,
} from "lucide-react";
import ModalCentral from "../../components/ModalCentral.jsx";
import { rotuloNumeroPedido, rotuloMesa, rotuloComanda } from "../../lib/numeroPedido";
import { resumoDosPedidos } from "../../lib/parametrosCaixa";
import { analisarTurno } from "./pdvAnaliseTurno";
import { ehPedidoExterno, formatCurrency } from "./pdvHelpers";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

const pago = (id, table, forma, price, ts, extra = {}) => ({
  id, table, pagamentoForma: forma, updatedAtISO: ts, taxaServico: 0, paymentStatus: "paid",
  customer: id % 2 ? "Ana" : "", items: [{ name: "X", price, quantity: 1 }], ...extra,
});
const agora = new Date("2026-12-16T15:30:00");
const cheio = {
  agora, mesasDisponiveis: 6, mesasOcupadas: 4, totalMesas: 10, pagamentoPendente: 2, pagamentoFinalizado: 7,
  faturamentoDia: 1234.5, ticketMedio: 61.7, taxaPct: 10, cozinha: { recebido: 1, preparando: 2, pronto: 3, retirado: 4 },
  contasAbertas: [
    { key: "a", mesa: "Mesa 01", externo: false, total: 55, cliente: "Zé", comandas: ["12", "13"], solicitada: true, telefone: "1199" },
    { key: "b", mesa: "Externo · Entrega", externo: true, total: 20, comandas: ["D-5"], pendentePreparo: true },
    { key: "c", mesa: "Externo · Retirada", externo: true, total: 30 },
    { key: "d", mesa: "Mesa 02", externo: false, total: 10, comandas: [null, ""] },
    { key: "e", mesa: "Externo", externo: true, total: 11 },
  ],
  pagosHoje: [
    pago(1, "Mesa 01", "PIX", 100, "2026-12-16T10:00:00Z"), pago(2, "Externo · Entrega", "PIX + Dinheiro", 50, "2026-12-16T12:00:00Z", { command: "D-9" }),
    pago(3, "", "", 20, "2026-12-16T11:00:00Z", { command: "C-7" }), pago(4, "Mesa 09", "Cartão", 33, "2026-12-16T09:00:00Z"),
  ],
};
const muitos = { ...cheio, pagosHoje: Array.from({ length: 40 }, (_, i) => pago(i + 10, `Mesa ${i}`, i % 3 ? "PIX" : "Crédito", 10 + i, `2026-12-16T${String(i % 24).padStart(2, "0")}:10:00Z`)) };
const vazio = { agora };
const casos = { cheio, muitos, vazio, soUm: { ...cheio, pagosHoje: [cheio.pagosHoje[0]], contasAbertas: [cheio.contasAbertas[0]] } };

async function capturar(Comp, props) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<Comp {...props} />); });
  const fechada = document.body.innerHTML;
  await act(async () => { el.querySelector("button").click(); });
  const aberta = document.body.innerHTML;
  await act(async () => { [...document.body.querySelectorAll("button")].find((b) => b.textContent === "Fechar resumo").click(); });
  const depois = document.body.innerHTML;
  await act(async () => root.unmount());
  el.remove(); document.body.innerHTML = "";
  return { fechada, aberta, depois };
}

describe("PdvStatsBar: novo × antigo", () => {
  it.each(Object.keys(casos))("faixa fechada, resumo aberto e fechamento iguais (%s)", async (nome) => {
    const antigo = await capturar(Antiga, casos[nome]);
    const novo = await capturar(Nova, casos[nome]);
    expect(antigo.aberta.length).toBeGreaterThan(antigo.fechada.length);
    expect(novo).toEqual(antigo);
  });

  it("HTML estático da faixa igual", () => {
    for (const p of Object.values(casos)) expect(renderToStaticMarkup(<Nova {...p} />)).toBe(renderToStaticMarkup(<Antiga {...p} />));
  });
});

// ---- Cópia textual do código antigo (HEAD antes da reescrita), usada só para comparação ----
// Faixa de resumo do turno do caixa: um botão que abre o detalhe na janela central do sistema.

const COZINHA_VAZIA = { recebido: 0, preparando: 0, pronto: 0, retirado: 0 };
const PAGAMENTOS_NA_LISTA = 30;

const TITULINHO = "text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const SELO = "rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase";
const LINHA = "flex items-center justify-between gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5";
const AZUL = "text-[#012E46]";
const VERDE = "text-[#1F7A3D]";
const DESTAQUE = "text-[var(--pp-primary-text)]";
const NORMAL = "text-[var(--pp-text)]";

function Antiga({ agora, ...resumo }) {
  const [aberto, setAberto] = useState(false);
  const { mesasDisponiveis = 0, pagamentoPendente = 0, faturamentoDia = 0 } = resumo;
  return (
    <section
      className="shrink-0 border-b border-[var(--pp-border)] bg-white px-3 py-2 sm:px-4 lg:px-4 lg:py-1.5"
      style={{ paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" }}
    >
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-1 text-left active:scale-[0.99] sm:justify-between lg:min-h-9"
      >
        {/* No celular a faixa de turno não mostra número nenhum: repete aqui. */}
        <span className="min-w-0 flex-1 sm:hidden">
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">
            <span className="tabular-nums">{formatCurrency(faturamentoDia)}</span>
            <span className={VERDE}>{mesasDisponiveis} livres</span>
            {pagamentoPendente > 0 && <span className={AZUL}>{pagamentoPendente} aguardando pagto.</span>}
          </span>
        </span>
        <span className="hidden shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)] sm:inline">Análise completa do turno</span>
        <span className="shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)] sm:hidden">ver resumo</span>
        <ChevronDown size={14} className="shrink-0 text-[var(--pp-text-muted)]" aria-hidden="true" />
      </button>
      {aberto && <ResumoDoTurno agora={agora} {...resumo} onFechar={() => setAberto(false)} />}
    </section>
  );
}

function ResumoDoTurno({
  agora, mesasDisponiveis = 0, mesasOcupadas = 0, totalMesas = 0, pagamentoPendente = 0, pagamentoFinalizado = 0,
  faturamentoDia = 0, ticketMedio = 0, cozinha = COZINHA_VAZIA, contasAbertas = [], pagosHoje = [], taxaPct = 0, onFechar,
}) {
  const analise = analisarTurno({ contasAbertas, pagosHoje, taxaPct, mesasDisponiveis, mesasOcupadas, totalMesas, faturamentoDia });
  const dia = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  const hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return (
    <ModalCentral
      ariaLabel="Resumo do turno"
      titulo="Resumo do turno"
      subtitulo={<span className="inline-block first-letter:uppercase">{dia} · {hora}</span>}
      camada="z-[120]"
      onFechar={onFechar}
      rodape={<button type="button" onClick={onFechar} className="btn-laranja min-h-12 w-full rounded-2xl text-sm font-semibold text-[#012E46]">Fechar resumo</button>}
    >
      <Grade colunas="sm:grid-cols-3" cartoes={[
        [DoorOpen, "Mesas disponíveis", mesasDisponiveis, VERDE],
        [DoorClosed, "Mesas ocupadas", mesasOcupadas, DESTAQUE],
        [Wallet, "Pag. pendente", pagamentoPendente, AZUL],
        [CheckCircle2, "Pag. finalizado", pagamentoFinalizado, VERDE],
        [TrendingUp, "Faturamento", formatCurrency(faturamentoDia), NORMAL],
        [Ticket, "Ticket médio", formatCurrency(ticketMedio), NORMAL],
      ]} />

      <Secao Icone={PieChart} titulo="Análise financeira do turno">
        <Grade colunas="sm:grid-cols-4" cartoes={[
          [Hourglass, "Em aberto", formatCurrency(analise.totalAberto), AZUL],
          [Percent, "Ocupação", `${analise.ocupacaoPct}%`, NORMAL],
          [UtensilsCrossed, "Mesas (pago)", formatCurrency(analise.fatMesa), NORMAL],
          [Bike, "Delivery", formatCurrency(analise.fatDelivery), NORMAL],
        ]} />
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <PorForma formas={analise.porForma} />
          <Indicadores analise={analise} />
        </div>
      </Secao>

      <Secao Icone={ChefHat} titulo="Status da cozinha">
        <Grade colunas="sm:grid-cols-4" cartoes={[
          [ChefHat, "Recebido", cozinha.recebido, AZUL],
          [Flame, "Em preparo", cozinha.preparando, DESTAQUE],
          [CheckCircle2, "Pronto", cozinha.pronto, VERDE],
          [PackageCheck, "Retirado", cozinha.retirado, "text-[var(--pp-text-body)]"],
        ]} />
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

/** Cartões de número: cada um é [ícone, rótulo, valor, cor do valor]. */
function Grade({ colunas, cartoes }) {
  return (
    <div className={`grid grid-cols-2 gap-2 ${colunas}`}>
      {cartoes.map(([Icone, rotulo, valor, cor]) => (
        <div key={rotulo} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5">
          <div className="mb-1 flex items-center gap-1.5 text-[var(--pp-text-muted)]">
            <Icone size={14} aria-hidden="true" />
            <p className="text-[10px] font-semibold uppercase tracking-wide">{rotulo}</p>
          </div>
          <p className={`truncate text-lg font-semibold tabular-nums ${cor}`}>{valor}</p>
        </div>
      ))}
    </div>
  );
}

const Vazio = ({ children, className = "py-4 text-sm" }) => (
  <p className={`rounded-xl border border-dashed border-[var(--pp-border)] px-3 text-center text-[var(--pp-text-muted)] ${className}`}>{children}</p>
);

const Quadro = ({ titulo, children }) => (
  <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5">
    <p className={TITULINHO}>{titulo}</p>
    {children}
  </div>
);

function PorForma({ formas }) {
  return (
    <Quadro titulo="Por forma de pagamento">
      {formas.length === 0 ? (
        <p className="mt-2 text-xs font-semibold text-[var(--pp-text-muted)]">Nenhum pagamento registrado hoje.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {formas.map((f) => (
            <li key={f.nome}>
              <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-semibold text-[var(--pp-text)]">{f.nome}</span>
                <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(f.valor)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#FFFFFF]">
                <div className="h-full rounded-full bg-[var(--pp-primary)]" style={{ width: `${Math.max(4, f.pct)}%` }} />
              </div>
              <p className="mt-0.5 text-[9px] font-semibold text-[var(--pp-text-muted)]">{f.pct}% · {f.qtd} {f.qtd === 1 ? "pagamento" : "pagamentos"}</p>
            </li>
          ))}
        </ul>
      )}
    </Quadro>
  );
}

function Indicadores({ analise }) {
  const linhas = [
    ["Pedidos pagos", analise.qtdPagos],
    ["Contas em aberto", analise.qtdAberto],
    ["Abertas · mesa", analise.contasMesa.length],
    ["Abertas · delivery", analise.contasDelivery.length],
    ["Ticket médio mesa", formatCurrency(analise.ticketMesa)],
    ["Ticket médio delivery", formatCurrency(analise.ticketDelivery)],
    ["Maior venda", formatCurrency(analise.maiorVenda)],
    ["Potencial do aberto", formatCurrency(analise.totalAberto), DESTAQUE],
  ];
  return (
    <Quadro titulo="Indicadores do dia">
      <ul className="mt-2 space-y-2 text-[11px]">
        {linhas.map(([rotulo, valor, cor = NORMAL]) => (
          <li key={rotulo} className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)]/70 pb-1.5 last:border-0 last:pb-0">
            <span className="font-semibold text-[var(--pp-text-muted)]">{rotulo}</span>
            <span className={`font-semibold tabular-nums ${cor}`}>{valor}</span>
          </li>
        ))}
      </ul>
    </Quadro>
  );
}

const corDoCanal = (externo) => (externo ? "bg-[#E0F0F4] text-[#012E46]" : "bg-[#FCE8D4] text-[#012E46]");

function tipoDaConta(conta) {
  if (/entreg/i.test(conta.mesa || "")) return "Entrega";
  if (/retir/i.test(conta.mesa || "")) return "Retirada";
  return conta.externo ? "Delivery" : "Mesa";
}

function situacaoDaConta(conta) {
  if (conta.solicitada) return "Pagamento solicitado";
  return conta.pendentePreparo ? "Em preparo" : "Em consumo";
}

function ContaAberta({ conta }) {
  const comandas = (conta.comandas || []).filter(Boolean).join(", ");
  const nome = conta.externo && comandas ? `#${comandas}` : conta.mesa;
  const detalhe = [
    conta.cliente || "Cliente não identificado",
    !conta.externo && comandas,
    conta.telefone,
    situacaoDaConta(conta),
  ].filter(Boolean).join(" · ");
  return (
    <li className={LINHA}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`${SELO} ${corDoCanal(conta.externo)}`}>{tipoDaConta(conta)}</span>
          {conta.solicitada && <span className={`${SELO} bg-[#FBEFC4] text-[#012E46]`}>Conta pedida</span>}
          <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{nome}</p>
        </div>
        <p className="truncate text-xs font-semibold text-[var(--pp-text-muted)]">{detalhe}</p>
      </div>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(conta.total)}</span>
    </li>
  );
}

function GrupoDeContas({ titulo, Icone, contas, vazio }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text)]">
          <Icone size={13} className={DESTAQUE} aria-hidden="true" />
          {titulo}
        </p>
        <span className="rounded-full border border-[var(--pp-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pp-text-body)]">{contas.length}</span>
      </div>
      {contas.length === 0 ? <Vazio className="py-3 text-xs">{vazio}</Vazio> : (
        <ul className="space-y-2">{contas.map((c) => <ContaAberta key={c.key} conta={c} />)}</ul>
      )}
    </div>
  );
}

function ContasAbertas({ mesas, delivery }) {
  const total = mesas.length + delivery.length;
  return (
    <Secao titulo={`Contas em aberto (${total})`}>
      {total === 0 ? <Vazio>Nenhuma conta aberta no momento.</Vazio> : (
        <div className="space-y-4">
          <GrupoDeContas titulo="Mesas" Icone={UtensilsCrossed} contas={mesas} vazio="Nenhuma mesa com conta aberta." />
          <GrupoDeContas titulo="Delivery" Icone={Bike} contas={delivery} vazio="Nenhum pedido delivery em aberto." />
        </div>
      )}
    </Secao>
  );
}

function PagamentoFeito({ pedido, taxaPct }) {
  const externo = ehPedidoExterno(pedido);
  return (
    <li className={LINHA}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`${SELO} ${corDoCanal(externo)}`}>{externo ? "Delivery" : "Mesa"}</span>
          <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{rotuloMesa(pedido.table) || rotuloComanda(pedido.command)}</p>
        </div>
        <p className="truncate text-xs font-semibold text-[var(--pp-text-muted)]">
          {[pedido.customer || "Cliente", rotuloNumeroPedido(pedido), pedido.pagamentoForma].filter(Boolean).join(" · ")}
        </p>
      </div>
      <span className={`shrink-0 text-sm font-semibold tabular-nums ${VERDE}`}>{formatCurrency(resumoDosPedidos([pedido], taxaPct).total)}</span>
    </li>
  );
}

function PagamentosDeHoje({ pedidos, taxaPct }) {
  return (
    <Secao titulo={`Pagamentos de hoje (${pedidos.length})`}>
      {pedidos.length === 0 ? <Vazio>Nenhum pagamento registrado hoje.</Vazio> : (
        <ul className="space-y-2">
          {pedidos.slice(0, PAGAMENTOS_NA_LISTA).map((o) => <PagamentoFeito key={o.id} pedido={o} taxaPct={taxaPct} />)}
        </ul>
      )}
    </Secao>
  );
}
