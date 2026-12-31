// Pacotes externos
import { Printer } from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import { Tecla } from "../../components/caixa/ui.jsx";
import CampoDocumentoFiscal from "../../components/CampoDocumentoFiscal";

// Módulos do PDV
import { formatCurrency } from "./pdvHelpers";

/**
 * Coluna da direita, "total e recebimento": subtotal, desconto,
 * acréscimo e taxa (com liga/desliga), o TOTAL em destaque, os botões de ajuste
 * (Desconto/Acréscimo/Cupom), o CPF/CNPJ da nota e os botões Dividir conta / Receber pagamento.
 * Antes essa parte dividia o componente PdvMesaDetail com a grade de itens; agora é uma coluna própria.
 *
 * O CPF/CNPJ escreve no mesmo estado (`notaCaixa.documento`, por `onCpfChange`) que o Fechamento
 * usa para emitir a NFC-e. Não é enfeite: é o dado que `montarDestinatario` e
 * `emitirNotaDaVenda` recebem ao fechar a venda (ver notaCaixa/setNotaCaixa em CashierPdv.jsx).
 */
export default function PdvVendaResumo({
  itensCount = 0,
  total = 0,
  subtotal = 0,
  acrescimo = 0,
  descontoManual = 0,
  descontoCupom = 0,
  cupomCodigo = "",
  taxaServico = 0,
  taxaEntrega = 0,
  taxaPct = 0,
  taxaRemovida = false,
  onAlternarTaxa,
  restante = null,
  onFinalizar,
  nomeDoCaixa = "",
  teclaConcluir = "F9",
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
  const podeReceber = restante != null && typeof onFinalizar === "function";
  // Duas faixas: o detalhe (rola) e o rodapé fixo com o total e o "Receber". No celular o painel
  // usa `contents`: o rodapé gruda no fim da área que rola e continua à vista.
  return (
    <aside className={`flex w-full flex-col bg-[var(--pp-surface)] max-md:contents md:min-h-0 md:overflow-hidden md:border-l md:border-[var(--pp-border)] ${className}`}>
      <div className="shrink-0 space-y-3 px-3 py-3 md:min-h-0 md:flex-1 md:shrink md:overflow-y-auto">
        <div className="space-y-1">
          {temAjuste && <LinhaResumo label={`Subtotal · ${rotuloItens}`} valor={formatCurrency(subtotal)} />}
          {descontoTotal > 0 && (
            <LinhaResumo label="Desconto" tag={cupomCodigo ? `Cupom ${cupomCodigo}` : null} valor={`− ${formatCurrency(descontoTotal)}`} />
          )}
          {acrescimo > 0 && <LinhaResumo label="Acréscimo" valor={`+ ${formatCurrency(acrescimo)}`} />}

          {taxaPct > 0 ? (
            <div className="flex min-h-11 items-center justify-between gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={!taxaRemovida}
                aria-label={`Taxa de serviço ${taxaPct}%`}
                data-testid="toggle-taxa-servico"
                onClick={onAlternarTaxa}
                title="Liga/desliga a taxa de serviço (Ctrl+T)"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${taxaRemovida ? "bg-[var(--pp-border)]" : "bg-[var(--pp-primary)]"}`}
              >
                <span className="inline-block h-5 w-5 rounded-full bg-white transition" style={{ transform: taxaRemovida ? "translateX(2px)" : "translateX(22px)" }} />
              </button>
              <span className="pp-cabe min-w-0 flex-1 text-[12px] font-semibold text-[var(--pp-text-muted)]">Taxa de serviço {taxaPct}%</span>
              <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[var(--pp-text)]">{taxaRemovida ? formatCurrency(0) : `+ ${formatCurrency(taxaServico)}`}</span>
            </div>
          ) : null}

          {/* Taxa de entrega guardada no pedido (migration 291) — fora do cupom e dos limites de desconto. */}
          {taxaEntrega > 0 ? <LinhaResumo label="Taxa de entrega" valor={`+ ${formatCurrency(taxaEntrega)}`} /> : null}
          {pago > 0 && <LinhaResumo label="Total da conta" valor={formatCurrency(total)} />}
        </div>

        <div className="grid grid-cols-3 gap-1.5 md:max-lg:grid-cols-1">
          <BotaoAjuste label="Desconto" tecla="F5" onClick={onAbrirDesconto} />
          <BotaoAjuste label="Acréscimo" tecla="F6" onClick={onAbrirAcrescimo} />
          <BotaoAjuste label="Cupom" tecla="F7" onClick={onAbrirCupom} />
        </div>

        {emiteNota && (
          <CampoDocumentoFiscal
            id="pdv-cpf-nota"
            label="CPF/CNPJ na NFC-e (opcional)"
            labelClassName="mb-0.5 block text-[12px] font-semibold text-[var(--pp-text-muted)]"
            testId="campo-cpf-nota"
            value={cpfNota}
            onChange={onCpfChange}
            className="h-11 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-[14px] font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
          />
        )}

        <div className="grid grid-cols-2 gap-1.5 md:max-lg:grid-cols-1">
          {typeof onDividirConta === "function" && (
            <button type="button" onClick={onDividirConta} data-testid="btn-dividir-conta-resumo" className={BOTAO_SECUNDARIO}>
              Dividir conta <kbd className={TECLA}>F8</kbd>
            </button>
          )}
          {typeof onPagamentoParcial === "function" && (
            <button type="button" onClick={onPagamentoParcial} data-testid="btn-pagamento-parcial" className={BOTAO_SECUNDARIO}>
              Pagar parte
            </button>
          )}
          {typeof onPreConta === "function" && (
            <button type="button" onClick={onPreConta} data-testid="btn-pre-conta-resumo" className={BOTAO_SECUNDARIO}>
              <Printer size={14} aria-hidden="true" /> Pré-conta <kbd className={TECLA}>F10</kbd>
            </button>
          )}
        </div>
      </div>

      <div data-testid="resumo-rodape" className={`sticky bottom-0 z-10 shrink-0 border-t border-[var(--pp-border)] bg-[var(--pp-surface)] px-3 py-2.5 ${pago > 0 ? "" : "max-md:flex max-md:items-center max-md:gap-3 max-md:py-2"}`}>
        {pago > 0 ? (
          <div data-testid="resumo-pago-aberto">
            <LinhaResumo label="Já pago" valor={formatCurrency(pago)} />
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-[#012E46]">Em aberto</span>
              <span className="ml-auto text-2xl font-semibold tabular-nums text-[#012E46]">{formatCurrency(Math.max(0, restante || 0))}</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 max-md:flex-col max-md:items-start">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Total{!temAjuste ? <span className="ml-1 normal-case tracking-normal"> · {rotuloItens}</span> : null}</span>
            <span data-testid="resumo-total" className="text-2xl font-semibold md:ml-auto md:text-[30px] leading-tight tabular-nums text-[#012E46]">{formatCurrency(total)}</span>
          </div>
        )}
        {podeReceber && (
          <button
            type="button"
            onClick={onFinalizar}
            disabled={finalizarDesabilitado}
            data-testid="btn-finalizar-f12"
            className={`btn-petroleo flex min-h-12 w-full ${pago > 0 ? "mt-1.5" : "max-md:flex-1 md:mt-1.5"} flex-wrap items-center justify-center gap-x-2 rounded-xl px-2 text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {nomeDoCaixa ? `Receber no ${nomeDoCaixa}` : "Receber pagamento"} <Tecla clara className="max-md:hidden">{teclaConcluir}</Tecla>
          </button>
        )}
      </div>
    </aside>
  );
}

const BOTAO_SECUNDARIO = "flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-x-1.5 rounded-xl border border-[var(--pp-border)] px-1.5 text-center text-[12px] font-semibold leading-tight text-[#012E46] transition hover:border-[#012E46]";
const TECLA = "rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1 text-[12px]";

function LinhaResumo({ label, valor, tag }) {
  return (
    <div className="flex min-h-6 items-center justify-between gap-2">
      <span className="flex min-w-0 shrink flex-wrap items-center gap-1.5 text-[12px] font-semibold text-[var(--pp-text-muted)]">
        <span className="pp-cabe">{label}</span>
        {tag && <span className="shrink-0 rounded bg-[var(--pp-primary-soft)] px-1.5 py-0.5 text-[12px] font-semibold uppercase text-[var(--pp-primary-text)]">{tag}</span>}
      </span>
      <span className="shrink-0 text-right text-[13px] font-semibold tabular-nums text-[var(--pp-text)]">{valor}</span>
    </div>
  );
}

function BotaoAjuste({ label, tecla, onClick }) {
  if (typeof onClick !== "function") return null;
  return (
    <button type="button" onClick={onClick} className={BOTAO_SECUNDARIO}>
      {label} <kbd className={TECLA}>{tecla}</kbd>
    </button>
  );
}
