import { Star } from "lucide-react";
import { formatCurrency } from "../../../lib/formatCurrency";
import { textoDoPercentual } from "../../../lib/parametrosCaixa";

/** Os três primeiros itens; o resto vira "+ N itens". */
export function PrimeirosItens({ itens }) {
  const mostrados = itens.slice(0, 3);
  const restantes = itens.length - mostrados.length;
  return (
    <div
      className="mt-3 space-y-1.5 border-y border-dashed border-[var(--pp-border)] py-2.5 pl-2"
    >
      {mostrados.map((it, i) => (
        <div key={i} className="flex items-start gap-2 text-sm">
          <span className="shrink-0 font-semibold tabular-nums text-[var(--op-nav-accent)]">{it.quantity}×</span>
          <span className="min-w-0 flex-1 break-words text-[var(--pp-text-body)]">
            {it.name}
          </span>
        </div>
      ))}
      {restantes > 0 && <p className="text-xs font-semibold text-[var(--pp-text-muted)]">+ {restantes} {restantes === 1 ? "item" : "itens"}</p>}
    </div>
  );
}

function LinhaDoResumo({ rotulo, valor }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-2 text-[var(--pp-text-muted)]">
      <span>{rotulo}</span>
      <span className="tabular-nums text-[var(--pp-text)]">{formatCurrency(valor)}</span>
    </div>
  );
}

function ItemDetalhado({ item }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
      <span className="min-w-0 flex-1 break-words text-[var(--pp-text-body)]">{item.quantity}× {item.name}</span>
      <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(item.price * item.quantity)}</span>
    </div>
  );
}

// Detalhes que abrem dentro do card: itens, subtotal, taxas e total.
export function DetalhesDosValores({ itens, sub, entrega, percentual, taxa, total }) {
  return (
    <>
      <div className="space-y-1">
        {itens.map((item, i) => <ItemDetalhado key={i} item={item} />)}
      </div>
      <div className="space-y-0.5 border-t border-[var(--pp-border)] pt-2 text-xs">
        <LinhaDoResumo rotulo="Subtotal" valor={sub} />
        {entrega > 0 && <LinhaDoResumo rotulo="Taxa de entrega" valor={entrega} />}
        {percentual > 0 && <LinhaDoResumo rotulo={`Taxa de serviço (${textoDoPercentual(percentual)}%)`} valor={taxa} />}
        <div className="flex flex-wrap justify-between gap-x-2 text-sm font-semibold"><span className="text-[var(--pp-text)]">Total</span><span className="tabular-nums text-[var(--pp-success-text)]">{formatCurrency(total)}</span></div>
      </div>
    </>
  );
}

export function AvisosDeFidelidade({ fidelidade, pediuPontos }) {
  const { saldo, emReais, aGanhar } = fidelidade;
  const classeDoSaldo = pediuPontos
    ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]"
    : "border-[var(--pp-info-border,var(--pp-border))] bg-[var(--pp-bg)]";
  return (
    <>
      {saldo > 0 && (
        <div className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${classeDoSaldo}`}>
          <span className="font-semibold text-[var(--pp-text-body)]"><Star size={14} className="mr-1 inline align-text-bottom" aria-hidden="true" />Saldo: {saldo.toLocaleString("pt-BR")} pts <span className="text-[var(--pp-text-muted)]">(≈ {formatCurrency(emReais)})</span></span>
          {pediuPontos && <span className="shrink-0 font-semibold text-[var(--pp-primary-text)]">Pediu pagar com pontos</span>}
        </div>
      )}
      {aGanhar > 0 && (
        <div className="flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--pp-success-text)]">
          <Star size={14} className="shrink-0" aria-hidden="true" /> Cliente ganhará até {aGanhar.toLocaleString("pt-BR")} pontos com esta compra.
        </div>
      )}
    </>
  );
}
