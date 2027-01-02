/** Histórico das correções de forma de pagamento: de, para, valor, motivo, quem e quando. */
import { formatCurrency } from "../../../lib/formatCurrency.js";

const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function ListaDeCorrecoes({ correcoes }) {
  return (
    <ul className="divide-y divide-[var(--pp-border)]">
      {correcoes.map((k) => (
        <li key={k.id} data-testid="correcao" className="px-4 py-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0 break-words font-semibold text-[var(--pp-text)]">
              <span className="line-through decoration-[var(--pp-danger)]">{k.de}</span> <span aria-hidden="true">→</span><span className="sr-only">passou para</span> {k.para}
            </p>
            <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(k.valor)}</span>
          </div>
          <p className="mt-0.5 break-words text-[var(--pp-text-body)]">{k.motivo}</p>
          <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{[quando(k.quando), k.por, k.referencia, k.mesa, k.comNota && "venda com nota fiscal"].filter(Boolean).join(" · ")}</p>
        </li>
      ))}
    </ul>
  );
}
