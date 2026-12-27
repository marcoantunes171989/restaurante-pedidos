import { Check, Loader2, TriangleAlert } from "lucide-react";
import { formatCurrency } from "../../../lib/formatCurrency";

export const CLASSE_FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
export const CLASSE_BOTAO_VERDE = `rounded-xl btn-verde bg-[var(--pp-success)] text-sm font-semibold text-white transition-colors duration-150 ${CLASSE_FOCO} focus-visible:outline-[var(--pp-primary-hover)] disabled:cursor-not-allowed`;

/** Quanto falta ou sobra, com a cor do estado. */
function descreverDiferenca(restante) {
  if (Math.abs(restante) < 0.01) return { texto: "Valor confere", confere: true, cor: "text-[var(--pp-success-text)]" };
  if (restante > 0) return { texto: `Falta ${formatCurrency(restante)}`, cor: "text-[var(--pp-warning-text)]" };
  return { texto: `Excede ${formatCurrency(-restante)}`, cor: "text-[var(--pp-danger)]" };
}

function textoDoBotaoFinal(pagando, linhas, valido) {
  if (pagando) return "Registrando…";
  if (!linhas.length) return "Selecione a forma de pagamento";
  return valido ? "Finalizar pagamento" : "Confirme o valor";
}

function BotaoDaForma({ forma, marcada, onClick }) {
  const classeDoEstado = marcada
    ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]"
    : "border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={marcada}
      className={`flex min-h-[40px] items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-center text-xs font-semibold transition-colors duration-150 ${classeDoEstado}`}
    >
      {marcada && <Check aria-hidden="true" size={13} className="shrink-0" />}<span className="min-w-0 break-words">{forma}</span>
    </button>
  );
}

function ValorDaForma({ linha, fmtMoeda, editarValor }) {
  const nomeDaForma = <span className="min-w-0 flex-1 break-words text-xs font-semibold text-[var(--op-nav-accent)]">{linha.forma}</span>;
  const simboloMoeda = <span className="shrink-0 text-xs text-[var(--pp-text-muted)]">R$</span>;
  const campoDoValor = (
    <input inputMode="numeric"
      value={fmtMoeda(linha.valor)}
      onChange={(e) => editarValor(linha.forma, e.target.value)}
      aria-label={`Valor pago em ${linha.forma}`}
      className="w-28 shrink-0 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] px-2 py-1 text-right text-sm font-semibold tabular-nums text-[var(--pp-text)] outline-none transition-colors duration-150 focus:border-[var(--pp-primary)] focus:ring-[3px] focus:ring-[var(--pp-primary-soft)]"
    />
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {nomeDaForma}
      {simboloMoeda}
      {campoDoValor}
    </div>
  );
}

function ConferenciaDosValores({ pagamento, total }) {
  const { linhas, soma, restante, fmtMoeda, editarValor } = pagamento;
  const diferenca = descreverDiferenca(restante);
  const situacaoDaDiferenca = <span className={`min-w-0 break-words font-semibold ${diferenca.cor}`}>{diferenca.texto}{diferenca.confere && <Check size={12} aria-hidden="true" className="ml-1 inline" />}</span>;
  return (
    <div className="space-y-1.5">
      {linhas.map((linha) => <ValorDaForma key={linha.forma} linha={linha} fmtMoeda={fmtMoeda} editarValor={editarValor} />)}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[11px]">
        {situacaoDaDiferenca}
        <span className="min-w-0 break-words tabular-nums text-[var(--pp-text-muted)]">Pago {formatCurrency(soma)} / {formatCurrency(total)}</span>
      </div>
    </div>
  );
}

export function PagamentoNoCard({ opcoes, pagamento, total, aviso, pagando, onFinalizar }) {
  const { linhas, valido, toggleForma } = pagamento;
  const tituloDasFormas = <p className="pt-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Forma(s) de pagamento</p>;
  const avisoDoPagamento = aviso ? (
    <p className="flex items-start gap-1.5 rounded-xl border border-[var(--pp-warning)] bg-[var(--pp-warning-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pp-warning-text)]">
      <TriangleAlert size={14} aria-hidden="true" className="mt-px shrink-0" /> <span className="min-w-0">{aviso}</span>
    </p>
  ) : null;
  return (
    <>
      {tituloDasFormas}
      <div className="grid grid-cols-2 gap-1.5">
        {opcoes.map((forma) => (
          <BotaoDaForma key={forma} forma={forma} marcada={linhas.some((l) => l.forma === forma)} onClick={() => toggleForma(forma)} />
        ))}
      </div>
      {linhas.length > 0 && <ConferenciaDosValores pagamento={pagamento} total={total} />}
      {avisoDoPagamento}
      <button type="button"
        onClick={onFinalizar}
        disabled={!valido || pagando || !!aviso}
        className={`mt-1 flex min-h-[44px] w-full items-center justify-center gap-2 ${CLASSE_BOTAO_VERDE} disabled:bg-[var(--pp-bg)] disabled:text-[var(--pp-text-muted)]`}>
        {pagando && <Loader2 aria-hidden="true" size={15} className="animate-spin" />}
        {textoDoBotaoFinal(pagando, linhas, valido)}
      </button>
    </>
  );
}
