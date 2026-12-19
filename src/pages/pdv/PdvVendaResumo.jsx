// Pacotes externos
import { Printer } from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import CampoDocumentoFiscal from "../../components/CampoDocumentoFiscal";

// Módulos do PDV
import { formatCurrency } from "./pdvHelpers";

/**
 * Coluna direita "resumo e pagamento" (mockup enviado pelo usuário, 04/12/2026):
 * subtotal/desconto/acréscimo/taxa (com toggle) + TOTAL em destaque, os botões
 * de ajuste (Desconto/Acréscimo/Cupom), o campo de CPF/CNPJ na nota e os botões
 * de Dividir conta / Receber pagamento. Antes dividida com a grade de itens no
 * mesmo componente (PdvMesaDetail) — agora é a coluna própria do mockup.
 *
 * O campo de CPF/CNPJ grava no mesmo estado (`notaCaixa.documento`, via
 * `onCpfChange`) que a tela de Fechamento já usa para emitir a NFC-e — não é
 * um campo decorativo, é o dado real que `montarDestinatario`/`emitirNotaDaVenda`
 * recebem no fechamento (ver CashierPdv.jsx: notaCaixa/setNotaCaixa).
 */
export default function PdvVendaResumo({
  itensCount = 0,
  subtotal = 0,
  taxaServico = 0,
  taxaEntrega = 0,
  taxaPct = 0,
  taxaRemovida = false,
  onAlternarTaxa,
  acrescimo = 0,
  descontoManual = 0,
  descontoCupom = 0,
  cupomCodigo = "",
  total = 0,
  restante = null,
  onFinalizar,
  finalizarDesabilitado = false,
  onAbrirDesconto,
  onAbrirAcrescimo,
  onAbrirCupom,
  onDividirConta,
  cpfNota = "",
  onCpfChange,
  emiteNota = false,
  pago = 0,
  onPreConta,
  onPagamentoParcial,
  className = "",
}) {
  const descontoTotal = descontoManual + descontoCupom;
  const rotuloItens = `${itensCount} ${itensCount === 1 ? "item" : "itens"}`;
  const temAjuste = descontoTotal > 0 || acrescimo > 0 || taxaEntrega > 0 || (taxaPct > 0 && !taxaRemovida);
  return (
    <aside className={`flex w-full flex-col md:overflow-y-auto border-l border-[var(--pp-border)] bg-[var(--pp-surface)] px-3 py-2.5 ${className}`}>
      <div className="space-y-1">
        {/* Sem ajuste nenhum, Subtotal = Total: a linha repetida some e a contagem de itens
            passa para o rótulo do TOTAL. Desconto/Acréscimo só aparecem quando existem
            (os botões F5/F6/F7 abaixo continuam sendo a porta de entrada). */}
        {temAjuste && <LinhaResumo label={`Subtotal · ${rotuloItens}`} valor={formatCurrency(subtotal)} />}
        {descontoTotal > 0 && (
          <LinhaResumo label="Desconto" tag={cupomCodigo ? `Cupom ${cupomCodigo}` : null} valor={`− ${formatCurrency(descontoTotal)}`} />
        )}
        {acrescimo > 0 && <LinhaResumo label="Acréscimo" valor={`+ ${formatCurrency(acrescimo)}`} />}

        {taxaPct > 0 ? (
          <div className="flex h-7 items-center justify-between gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={!taxaRemovida}
              data-testid="toggle-taxa-servico"
              onClick={onAlternarTaxa}
              title="Liga/desliga a taxa de serviço (Ctrl+T)"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${taxaRemovida ? "bg-[var(--pp-border)]" : "bg-[var(--pp-primary)]"}`}
            >
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${taxaRemovida ? "translate-x-1" : "translate-x-4.5"}`} style={{ transform: taxaRemovida ? "translateX(2px)" : "translateX(18px)" }} />
            </button>
            <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-[var(--pp-text-muted)]">Taxa de serviço {taxaPct}%</span>
            <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[var(--pp-text)]">{taxaRemovida ? formatCurrency(0) : `+ ${formatCurrency(taxaServico)}`}</span>
          </div>
        ) : null}

        {/* Taxa de entrega guardada no pedido (migration 291) — fora do cupom e dos limites de desconto. */}
        {taxaEntrega > 0 ? <LinhaResumo label="Taxa de entrega" valor={`+ ${formatCurrency(taxaEntrega)}`} /> : null}

        <div className={`!mt-2 ${temAjuste || taxaPct > 0 ? "border-t border-[var(--pp-border)] pt-2" : ""}`}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Total{!temAjuste ? <span className="ml-1 normal-case tracking-normal"> · {rotuloItens}</span> : null}</span>
            <span className="text-2xl font-semibold leading-none tabular-nums text-[#012E46]">{formatCurrency(total)}</span>
          </div>
        </div>
        {pago > 0 && (
          <div data-testid="resumo-pago-aberto">
            <LinhaResumo label="Já pago" valor={formatCurrency(pago)} />
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#012E46]">Em aberto</span>
              <span className="text-lg font-semibold tabular-nums text-[#012E46]">{formatCurrency(Math.max(0, restante || 0))}</span>
            </div>
          </div>
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <BotaoAjuste label="Desconto" tecla="F5" onClick={onAbrirDesconto} />
        <BotaoAjuste label="Acréscimo" tecla="F6" onClick={onAbrirAcrescimo} />
        <BotaoAjuste label="Cupom" tecla="F7" onClick={onAbrirCupom} />
      </div>

      {emiteNota && (
        <div className="mt-2.5">
          <CampoDocumentoFiscal
            id="pdv-cpf-nota"
            label="CPF/CNPJ na NFC-e (opcional)"
            labelClassName="mb-0.5 block text-[10px] font-semibold text-[var(--pp-text-muted)]"
            testId="campo-cpf-nota"
            value={cpfNota}
            onChange={onCpfChange}
            className="h-9 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2.5 text-[12px] font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
          />
        </div>
      )}

      {(typeof onPreConta === "function" || typeof onPagamentoParcial === "function") && (
        <div className="mt-2.5 flex gap-1.5">
          {typeof onPreConta === "function" && (
            <button type="button" onClick={onPreConta} data-testid="btn-pre-conta-resumo" className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#012E46] text-[12px] font-semibold text-[#012E46]">
              <Printer size={14} aria-hidden="true" /> Pré-conta <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1 text-[9px]">F10</kbd>
            </button>
          )}
          {typeof onPagamentoParcial === "function" && (
            <button type="button" onClick={onPagamentoParcial} data-testid="btn-pagamento-parcial" className="flex h-10 flex-1 items-center justify-center rounded-xl border border-[#012E46] px-1 text-center text-[12px] font-semibold leading-tight text-[#012E46]">
              Pagar parte
            </button>
          )}
        </div>
      )}

      {typeof onDividirConta === "function" && (
        <button
          type="button"
          onClick={onDividirConta}
          data-testid="btn-dividir-conta-resumo"
          className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] text-[12px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]"
        >
          Dividir conta <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1 text-[9px]">F8</kbd>
        </button>
      )}

      {restante != null && typeof onFinalizar === "function" && (
        <button
          type="button"
          onClick={onFinalizar}
          disabled={finalizarDesabilitado}
          data-testid="btn-finalizar-f12"
          className="btn-laranja mt-1.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Receber pagamento <kbd className="rounded border border-[#012E46]/25 bg-white/60 px-1.5 text-[10px]">F9</kbd>
        </button>
      )}
    </aside>
  );
}

function LinhaResumo({ label, valor, tag }) {
  return (
    <div className="flex h-6 items-center justify-between gap-2">
      <span className="flex min-w-0 shrink items-center gap-1.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">
        <span className="truncate">{label}</span>
        {tag && <span className="shrink-0 rounded bg-[var(--pp-primary-soft)] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[var(--pp-primary-text)]">{tag}</span>}
      </span>
      <span className="shrink-0 text-right text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{valor}</span>
    </div>
  );
}

function BotaoAjuste({ label, tecla, onClick }) {
  if (typeof onClick !== "function") return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-9 flex-col items-center justify-center gap-0 rounded-lg border border-[var(--pp-border)] text-[11px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]"
    >
      {label}
      <kbd className="text-[9px] font-semibold text-[var(--pp-text-muted)]">{tecla}</kbd>
    </button>
  );
}
