import { useState } from "react";
import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { formatCurrency } from "./pdvHelpers";

/**
 * Controle financeiro do turno, compacto: abertura, suprimentos, sangrias e dinheiro esperado.
 *
 * Conferência cega (F12): o total vendido por forma de pagamento É o esperado de cada forma, e o
 * dinheiro na gaveta é o esperado do dinheiro — os dois só o administrador vê aqui (na janela de
 * sangria, F11, a gaveta continua como sempre). Mesmo para ele a gaveta nasce escondida.
 *
 * `resumo` vem de resumoDoCaixa (lib/caixaResumo.js): a mesma conta da sangria e do fechamento.
 */
export default function PdvTurnoFinanceiro({ resumo, valorAbertura = 0, administrador = false, onAtualizar }) {
  const [aberto, setAberto] = useState(false);
  const [gavetaVisivel, setGavetaVisivel] = useState(false);
  const formas = Object.entries(resumo?.porForma || {});

  function alternarDetalhe() {
    if (!aberto) onAtualizar?.();
    setAberto(!aberto);
  }
  function alternarGaveta() {
    if (!gavetaVisivel) onAtualizar?.();
    setGavetaVisivel(!gavetaVisivel);
  }

  return (
    <section aria-label="Caixa do turno" data-testid="turno-financeiro" className="shrink-0 border-b border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 md:px-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={alternarDetalhe} aria-expanded={aberto} data-testid="turno-detalhar"
          className="flex min-h-11 shrink-0 items-center gap-1 text-[13px] font-semibold text-[#012E46]">
          Caixa do turno <ChevronDown size={14} aria-hidden="true" className={aberto ? "rotate-180" : ""} />
        </button>
        <dl className="hidden min-w-0 flex-1 flex-wrap items-center gap-x-4 lg:flex">
          <Valor rotulo="Abertura" valor={formatCurrency(valorAbertura)} />
          <Valor rotulo="Suprimentos" valor={formatCurrency(resumo?.suprimentos || 0)} />
          <Valor rotulo="Sangrias" valor={formatCurrency(resumo?.sangrias || 0)} />
        </dl>
        {administrador && (
        <button type="button" onClick={alternarGaveta} aria-pressed={gavetaVisivel} data-testid="turno-ver-gaveta"
          className="ml-auto flex min-h-11 min-w-0 items-center gap-1.5 text-[12px] font-semibold text-[var(--pp-text-muted)]">
          <span className="pp-cabe">Dinheiro na gaveta</span>
          <b className="shrink-0 tabular-nums text-[14px] text-[var(--pp-text)]" data-testid="turno-gaveta">{gavetaVisivel ? formatCurrency(resumo?.esperadoEmDinheiro || 0) : "R$ ••••"}</b>
          {gavetaVisivel ? <EyeOff size={15} aria-hidden="true" className="shrink-0" /> : <Eye size={15} aria-hidden="true" className="shrink-0" />}
        </button>
        )}
      </div>

      {aberto && (
        <div className="max-h-[30dvh] overflow-y-auto border-t border-[var(--pp-border)] py-2" data-testid="turno-detalhe">
          <dl className="flex flex-wrap gap-x-4 gap-y-1 lg:hidden">
            <Valor rotulo="Abertura" valor={formatCurrency(valorAbertura)} />
            <Valor rotulo="Suprimentos" valor={formatCurrency(resumo?.suprimentos || 0)} />
            <Valor rotulo="Sangrias" valor={formatCurrency(resumo?.sangrias || 0)} />
          </dl>
          {administrador ? (
            <div data-testid="turno-vendas">
              <p className="mt-1 text-[12px] font-semibold text-[var(--pp-text-muted)]">Vendas por forma de pagamento</p>
              {formas.length === 0 ? <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhuma venda neste caixa ainda.</p> : (
                <dl className="flex flex-wrap gap-x-4 gap-y-1">
                  {formas.map(([forma, valor]) => <Valor key={forma} rotulo={forma} valor={formatCurrency(valor)} />)}
                </dl>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]" data-testid="turno-vendas-ocultas">Vendas por forma aparecem na fita do fechamento (conferência cega).</p>
          )}
        </div>
      )}
    </section>
  );
}

function Valor({ rotulo, valor }) {
  return (
    <div className="flex items-baseline gap-1.5 text-[12px]">
      <dt className="font-semibold text-[var(--pp-text-muted)]">{rotulo}</dt>
      <dd className="font-semibold tabular-nums text-[var(--pp-text)]">{valor}</dd>
    </div>
  );
}
