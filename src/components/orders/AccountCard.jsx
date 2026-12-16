import { useState } from "react";
import { Check, CreditCard, Loader2, Phone, User } from "lucide-react";
import { pontosPor, reaisDosPontos } from "../../lib/fidelidade";
import { formatCurrency } from "../../lib/formatCurrency";
import { taxaEntregaDoPedido, textoDoPercentual } from "../../lib/parametrosCaixa";
import { cobraTaxaServico } from "../../lib/taxaServico";
import AccountStatusBadge from "./AccountStatusBadge";
import OrderOriginBadge from "./OrderOriginBadge";
import { CATEGORIA_ACCENT } from "./accountStatusColors";
import { usePagamentoConta } from "./checkout/usePagamentoConta";

const FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const BOTAO_VERDE = `rounded-xl btn-verde bg-[var(--pp-success)] text-sm font-semibold text-white transition-colors duration-150 ${FOCO} focus-visible:outline-[var(--pp-primary-hover)] disabled:cursor-not-allowed`;
const soDigitos = (v) => String(v || "").replace(/\D/g, "");

/** Saldo do cliente identificado, quanto ele cobre desta conta e o que ela vai render em pontos. */
function fidelidadeDaConta(o, fidCaixa, total, entrega) {
  const ativo = !!(fidCaixa?.ativo && o.clienteTelefone);
  const saldoPontos = ativo ? (fidCaixa.saldoPorTelefone?.[o.clienteTelefone] || 0) : 0;
  const emReais = reaisDosPontos(saldoPontos, Number(fidCaixa?.pontosPorReal) || 100);
  const valorPorPonto = Number(fidCaixa?.valorPorPonto) || 0;
  return {
    saldo: saldoPontos,
    emReais,
    maximo: Math.min(total, emReais),
    // A taxa de entrega não gera pontos.
    aGanhar: ativo && valorPorPonto > 0 ? pontosPor(Math.max(0, total - entrega), valorPorPonto) : 0,
  };
}

/** Convênio (migration 258) exige cliente cadastrado e vinculado a uma empresa: avisa antes do servidor recusar. */
function avisoDeConvenio(o, linhas, formasConvenioNomes, clientes) {
  const usaConvenio = !!formasConvenioNomes && linhas.some((l) => formasConvenioNomes.has(String(l.forma || "").trim().toLowerCase()));
  if (!usaConvenio) return "";
  const telefone = soDigitos(o.clienteTelefone);
  const cliente = telefone ? clientes.find((c) => soDigitos(c.telefone) === telefone) : null;
  if (!cliente) return "Identifique o cliente desta conta para usar Convênio.";
  return cliente.empresaConvenioId ? "" : "Este cliente não está vinculado a uma empresa conveniada.";
}

/**
 * Card de conta do Caixa (tema claro). O pagamento aceita várias formas e a soma tem de bater
 * exatamente com o total (sem troco). "Detalhes" abre dentro do próprio card.
 */
export default function AccountCard({
  o, categoria, totalCom, haTxt, numeroPedido, telMascarado, opcoes,
  pagando, onFinalizar, retirando, onRetirar, onAbrirCheckout, destacado = false, cardRef, fidCaixa = null,
  taxaPercentual = null, // taxa de serviço da empresa para esta conta
  clientes = [], formasConvenioNomes = null,
}) {
  const [aberto, setAberto] = useState(false);
  const total = totalCom(o);
  // Taxa de entrega guardada no pedido (migration 291): já está no total.
  const entrega = taxaEntregaDoPedido(o);
  const percentual = cobraTaxaServico(o.table) ? (taxaPercentual ?? 10) : 0;
  const pago = categoria === "pago";
  const fidelidade = fidelidadeDaConta(o, fidCaixa, total, entrega);
  const pagamento = usePagamentoConta(total, { formaPontos: "Pontos", maxReais: fidelidade.maximo, percentual, entrega });
  const telefone = telMascarado(o.clienteTelefone);

  return (
    <article ref={cardRef} className={`relative overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 shadow-[0_1px_2px_rgba(43,35,32,0.04),0_2px_10px_rgba(43,35,32,0.05)] transition-shadow duration-200 hover:shadow-[0_4px_18px_rgba(43,35,32,0.09)] ${destacado ? "pp-order-destaque" : ""}`}>
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ background: CATEGORIA_ACCENT[categoria] }} />

      <div className="mb-3 flex items-center justify-between gap-2 pl-2">
        <AccountStatusBadge categoria={categoria} />
        <OrderOriginBadge origem={origemDaConta(o)} tempoTexto={haTxt(o)} />
      </div>

      <div className="pl-2">
        <div className="flex items-center gap-2 text-sm">
          <User aria-hidden="true" size={14} className="shrink-0 text-[var(--pp-text-muted)]" />
          <h4 className="min-w-0 flex-1 truncate text-base font-semibold leading-tight text-[var(--pp-text)]">
            Pedido Nº {numeroPedido[o.id] ?? "—"} <span className="font-semibold text-[var(--pp-text-body)]">· {o.customer || "Cliente"}</span>
          </h4>
        </div>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{localDaConta(o)}</p>
        {telefone && (
          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--pp-text-body)]">
            <Phone aria-hidden="true" size={11} /> {telefone}
          </p>
        )}
      </div>

      <ResumoDosItens itens={o.items || []} />

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 pl-2">
        <span className="shrink-0 text-xs text-[var(--pp-text-muted)]">Total</span>
        <span className="min-w-0 break-words text-right text-[22px] font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(total)}</span>
      </div>

      <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 pl-2 min-[380px]:grid-cols-2">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          className={`flex min-h-[44px] min-w-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-sm font-semibold text-[var(--pp-text-body)] transition-colors duration-150 hover:bg-[var(--pp-bg)] ${FOCO} focus-visible:outline-[var(--pp-primary)]`}
        >
          Detalhes
        </button>
        {pago ? (
          <button type="button" onClick={() => onRetirar(o)} disabled={retirando} className={`flex min-h-[44px] min-w-0 items-center justify-center gap-2 ${BOTAO_VERDE} disabled:opacity-70`}>
            {retirando ? <><Loader2 aria-hidden="true" size={15} className="animate-spin" /> Confirmando…</> : <><Check aria-hidden="true" size={15} /> Retirada</>}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => (onAbrirCheckout ? onAbrirCheckout(o) : setAberto(true))}
            className={`btn-laranja flex min-h-[44px] min-w-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#012E46] transition-colors duration-150 ${FOCO} focus-visible:outline-[var(--pp-primary-hover)]`}
          >
            <CreditCard aria-hidden="true" size={15} /> Receber
          </button>
        )}
      </div>

      {aberto && (
        <div className="mt-3 space-y-2 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3">
          <Valores itens={o.items || []} sub={pagamento.sub} entrega={entrega} percentual={percentual} taxa={pagamento.taxa} total={total} />
          {!pago && <AvisosDePontos fidelidade={fidelidade} pediuPontos={/pontos/i.test(o.pagamentoForma || "")} />}
          {!pago && (
            <Pagamento
              opcoes={fidelidade.maximo > 0 ? [...opcoes, "Pontos"] : opcoes}
              pagamento={pagamento}
              total={total}
              aviso={avisoDeConvenio(o, pagamento.linhas, formasConvenioNomes, clientes)}
              pagando={pagando}
              onFinalizar={() => onFinalizar(o, pagamento.linhas, total)}
            />
          )}
        </div>
      )}
    </article>
  );
}

const ehExterno = (o) => o.table === "Externo" || /^EXT-/.test(o.command || "");
const origemDaConta = (o) => ({ l: ehExterno(o) ? "Delivery" : "Mesa / QR" });

function localDaConta(o) {
  const [mesa, complemento] = String(o.table || "").split(" · ");
  return ehExterno(o) ? (complemento || "Delivery/retirada") : (mesa || o.table);
}

/** Os três primeiros itens; o resto vira "+ N itens". */
function ResumoDosItens({ itens }) {
  const visiveis = itens.slice(0, 3);
  const sobra = itens.length - visiveis.length;
  return (
    <div className="mt-3 space-y-1.5 border-y border-dashed border-[var(--pp-border)] py-2.5 pl-2">
      {visiveis.map((it, i) => (
        <div key={i} className="flex items-start gap-2 text-sm">
          <span className="shrink-0 font-semibold tabular-nums text-[var(--op-nav-accent)]">{it.quantity}×</span>
          <span className="min-w-0 flex-1 break-words text-[var(--pp-text-body)]">{it.name}</span>
        </div>
      ))}
      {sobra > 0 && <p className="text-xs font-semibold text-[var(--pp-text-muted)]">+ {sobra} {sobra === 1 ? "item" : "itens"}</p>}
    </div>
  );
}

const LinhaDeValor = ({ rotulo, valor }) => (
  <div className="flex flex-wrap justify-between gap-x-2 text-[var(--pp-text-muted)]"><span>{rotulo}</span><span className="tabular-nums text-[var(--pp-text)]">{formatCurrency(valor)}</span></div>
);

function Valores({ itens, sub, entrega, percentual, taxa, total }) {
  return (
    <>
      <div className="space-y-1">
        {itens.map((it, i) => (
          <div key={i} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
            <span className="min-w-0 flex-1 break-words text-[var(--pp-text-body)]">{it.quantity}× {it.name}</span>
            <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(it.price * it.quantity)}</span>
          </div>
        ))}
      </div>
      <div className="space-y-0.5 border-t border-[var(--pp-border)] pt-2 text-xs">
        <LinhaDeValor rotulo="Subtotal" valor={sub} />
        {entrega > 0 && <LinhaDeValor rotulo="Taxa de entrega" valor={entrega} />}
        {percentual > 0 && <LinhaDeValor rotulo={`Taxa de serviço (${textoDoPercentual(percentual)}%)`} valor={taxa} />}
        <div className="flex flex-wrap justify-between gap-x-2 text-sm font-semibold"><span className="text-[var(--pp-text)]">Total</span><span className="tabular-nums text-[var(--pp-success-text)]">{formatCurrency(total)}</span></div>
      </div>
    </>
  );
}

function AvisosDePontos({ fidelidade, pediuPontos }) {
  const { saldo, emReais, aGanhar } = fidelidade;
  return (
    <>
      {saldo > 0 && (
        <div className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${pediuPontos ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : "border-[var(--pp-info-border,var(--pp-border))] bg-[var(--pp-bg)]"}`}>
          <span className="font-semibold text-[var(--pp-text-body)]">⭐ Saldo: {saldo.toLocaleString("pt-BR")} pts <span className="text-[var(--pp-text-muted)]">(≈ {formatCurrency(emReais)})</span></span>
          {pediuPontos && <span className="shrink-0 font-semibold text-[var(--pp-primary-text)]">Pediu pagar com pontos</span>}
        </div>
      )}
      {aGanhar > 0 && (
        <div className="flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--pp-success-text)]">
          ⭐ Cliente ganhará até {aGanhar.toLocaleString("pt-BR")} pontos com esta compra.
        </div>
      )}
    </>
  );
}

/** Quanto falta ou sobra, com a cor do estado. */
function situacaoDoValor(restante) {
  if (Math.abs(restante) < 0.01) return { texto: "Valor confere ✓", cor: "text-[var(--pp-success-text)]" };
  if (restante > 0) return { texto: `Falta ${formatCurrency(restante)}`, cor: "text-[var(--pp-warning-text)]" };
  return { texto: `Excede ${formatCurrency(-restante)}`, cor: "text-[var(--pp-danger)]" };
}

function rotuloDeFinalizar(pagando, linhas, valido) {
  if (pagando) return "Registrando…";
  if (linhas.length === 0) return "Selecione a forma de pagamento";
  return valido ? "Finalizar pagamento" : "Confirme o valor";
}

function Pagamento({ opcoes, pagamento, total, aviso, pagando, onFinalizar }) {
  const { linhas, soma, restante, valido, fmtMoeda, toggleForma, editarValor } = pagamento;
  const situacao = situacaoDoValor(restante);
  return (
    <>
      <p className="pt-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Forma(s) de pagamento</p>
      <div className="grid grid-cols-2 gap-1.5">
        {opcoes.map((forma) => (
          <BotaoDeForma key={forma} forma={forma} marcada={linhas.some((l) => l.forma === forma)} onClick={() => toggleForma(forma)} />
        ))}
      </div>
      {linhas.length > 0 && (
        <div className="space-y-1.5">
          {linhas.map((l) => (
            <div key={l.forma} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-words text-xs font-semibold text-[var(--op-nav-accent)]">{l.forma}</span>
              <span className="shrink-0 text-xs text-[var(--pp-text-muted)]">R$</span>
              <input
                inputMode="numeric"
                value={fmtMoeda(l.valor)}
                onChange={(e) => editarValor(l.forma, e.target.value)}
                aria-label={`Valor pago em ${l.forma}`}
                className="w-28 shrink-0 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] px-2 py-1 text-right text-sm font-semibold tabular-nums text-[var(--pp-text)] outline-none transition-colors duration-150 focus:border-[var(--pp-primary)] focus:ring-[3px] focus:ring-[var(--pp-primary-soft)]"
              />
            </div>
          ))}
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[11px]">
            <span className={`min-w-0 break-words font-semibold ${situacao.cor}`}>{situacao.texto}</span>
            <span className="min-w-0 break-words tabular-nums text-[var(--pp-text-muted)]">Pago {formatCurrency(soma)} / {formatCurrency(total)}</span>
          </div>
        </div>
      )}
      {aviso && (
        <p className="rounded-xl border border-[var(--pp-warning)] bg-[var(--pp-warning-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pp-warning-text)]">
          ⚠️ {aviso}
        </p>
      )}
      <button
        type="button"
        onClick={onFinalizar}
        disabled={!valido || pagando || !!aviso}
        className={`mt-1 flex min-h-[44px] w-full items-center justify-center gap-2 ${BOTAO_VERDE} disabled:bg-[var(--pp-bg)] disabled:text-[var(--pp-text-muted)]`}
      >
        {pagando && <Loader2 aria-hidden="true" size={15} className="animate-spin" />}
        {rotuloDeFinalizar(pagando, linhas, valido)}
      </button>
    </>
  );
}

const BotaoDeForma = ({ forma, marcada, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={marcada}
    className={`flex min-h-[40px] items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-center text-xs font-semibold transition-colors duration-150 ${
      marcada ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]" : "border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"
    }`}
  >
    {marcada && <Check aria-hidden="true" size={13} className="shrink-0" />}<span className="min-w-0 break-words">{forma}</span>
  </button>
);
