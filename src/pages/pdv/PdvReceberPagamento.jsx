import { BadgeCheck, Gift, SplitSquareHorizontal, UserPlus } from "lucide-react";
import { formatCurrency, numeroParaMoeda, rotuloFormaCurto } from "./pdvHelpers";
import PdvSeloFiscal from "./PdvSeloFiscal";

// ════════════════════════════════════════════════════════════════════════
//  Receber pagamento (passo 1 do fechamento) — mockup do usuário, 04/12/2026.
//  Substitui o antigo PdvPaymentPanel (coluna estreita + teclado numérico):
//  decisão explícita do usuário foi ir 100% pelo mockup, trocando o teclado
//  por um campo de valor comum — "Lançar" chama o MESMO onConfirmar de
//  sempre (registrarPagamentoParcial), só muda como o valor chega até ele
//  (tecladoDefinir, que aplica a mesma trava de teto que o teclado antigo).
// ════════════════════════════════════════════════════════════════════════

export default function PdvReceberPagamento({
  mesa = "",
  operadorNome = "",
  caixaNumero = "",
  totalCobrar = 0,
  recebido = 0,
  restante = 0,
  troco = 0,
  permiteTroco = false,
  pagamentos = [],
  formasPagamento = [],
  formaSelecionada,
  cliente = null,
  saldoPontos = 0,
  pontosGanhar = 0,
  fidelidadeAtiva = false,
  mensagemCliente = null,
  seloFiscal = null,
  cpfNota = "",
  emiteNota = false,
  bufferEntrada = "",
  confirmarDesabilitado = false,
  dividirDesabilitado = false,
  finalizarDesabilitado = false,
  onSelecionarForma,
  onRemoverPagamento,
  onDividir,
  onIdentificarCliente,
  onResolverConvenio,
  onDefinirValor,
  onValorTotal,
  onConfirmar,
  onCpfChange,
  onFinalizar,
  onImprimirPreConta,
  onVoltar,
}) {
  const formas = formasPagamento.filter((f) => f.active !== false && (f.nome || "").trim());
  const valorCampo = Number(bufferEntrada || 0) / 100;
  const formaLabel = formaSelecionada?.nome ? rotuloFormaCurto(formaSelecionada.nome) : "";
  const identificado = !!(cliente?.nome || cliente?.telefone);
  const pct = totalCobrar > 0 ? Math.min(100, Math.round((recebido / totalCobrar) * 100)) : 0;
  const quitado = restante <= 0.001 && totalCobrar > 0;

  // Sem foco automático no campo de propósito: a tela abre com o atalho 1–9 (escolher a
  // forma pela posição, seção 4.2 da V3) pronto pra usar — se o campo já viesse focado,
  // digitar "1".."9" cairia direto no valor em vez de selecionar a forma.
  function aoDigitarValor(e) {
    onDefinirValor?.(e.target.value);
  }

  function lancar(e) {
    e?.preventDefault();
    onConfirmar?.();
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--pp-bg)]"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onVoltar?.(); } }}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-[var(--pp-primary-text)] px-4 py-2.5 text-white">
        <button
          type="button"
          onClick={onVoltar}
          data-testid="receber-pagamento-voltar"
          className="flex min-h-9 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-black"
        >
          ← Voltar <kbd className="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">Esc</kbd>
        </button>
        <h2 className="text-base font-black uppercase tracking-wide">
          Receber pagamento{mesa ? ` · ${mesa.toUpperCase()}` : ""}
        </h2>
        <div className="flex items-center gap-3">
          {typeof onDividir === "function" && (
            <button
              type="button"
              onClick={onDividir}
              disabled={dividirDesabilitado}
              className="flex min-h-9 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-black disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SplitSquareHorizontal size={14} aria-hidden="true" /> Dividir conta <kbd className="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">F8</kbd>
            </button>
          )}
          {(operadorNome || caixaNumero) && (
            <p className="hidden text-xs font-semibold text-white/80 sm:block">
              Operador: <b className="text-white">{operadorNome}</b>{caixaNumero ? ` · Caixa ${caixaNumero}` : ""}
            </p>
          )}
        </div>
      </div>

      <PdvSeloFiscal selo={seloFiscal} />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-4 p-4 lg:flex-row">
          <div className="min-w-0 flex-1 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
                <p className="text-xs font-semibold text-[var(--pp-text-muted)]">Total da conta</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-[var(--pp-text)]">{formatCurrency(totalCobrar)}</p>
              </div>
              <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
                <p className="text-xs font-semibold text-[var(--pp-text-muted)]">Já pago · {pagamentos.length} pagamento{pagamentos.length === 1 ? "" : "s"}</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-[#1F7A3D]">{formatCurrency(recebido)}</p>
              </div>
              <div className="rounded-2xl bg-[var(--pp-primary-text)] p-4">
                <p className="text-xs font-black uppercase tracking-wide text-[#F38525]">{quitado ? "Conta quitada" : "Falta pagar"}</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-white">{formatCurrency(restante)}</p>
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--pp-border)]">
              <div className="h-full rounded-full bg-[#1F7A3D] transition-all" style={{ width: `${pct}%` }} />
            </div>

            {(onIdentificarCliente || mensagemCliente) && (
              <div className="flex flex-wrap items-center gap-2">
                {onIdentificarCliente && (
                  <button
                    type="button"
                    onClick={onIdentificarCliente}
                    className={`flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-black ${identificado ? "border-[#BFE3CB] bg-[#F2FBF5] text-[#1F7A3D]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}
                  >
                    {identificado ? <BadgeCheck size={14} aria-hidden="true" /> : <UserPlus size={14} aria-hidden="true" />}
                    {identificado ? (cliente.nome || cliente.telefone) : "Identificar cliente"}
                    {identificado && saldoPontos > 0 && <span className="font-semibold">· {saldoPontos} pts</span>}
                  </button>
                )}
                {fidelidadeAtiva && pontosGanhar > 0 && (
                  <span className="flex items-center gap-1 text-xs font-bold text-[#1F7A3D]">
                    <Gift size={13} aria-hidden="true" /> Ganha {pontosGanhar} {pontosGanhar === 1 ? "ponto" : "pontos"}
                  </span>
                )}
                {mensagemCliente && (
                  <span className={`flex items-center gap-1.5 text-xs font-bold ${mensagemCliente.tom || "text-[var(--pp-text-muted)]"}`}>
                    {mensagemCliente.texto}
                    {mensagemCliente.acao === "convenio" && onResolverConvenio && (
                      <button type="button" onClick={onResolverConvenio} className="rounded-md border border-current px-1.5 py-0.5 text-[10px] font-black">
                        Cadastrar/vincular
                      </button>
                    )}
                  </span>
                )}
              </div>
            )}

            <div>
              <h3 className="mb-2 text-sm font-black text-[var(--pp-text)]">1. Forma de pagamento</h3>
              {formas.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--pp-border)] bg-white px-3 py-4 text-center text-sm font-semibold text-[var(--pp-text-muted)]">
                  Nenhuma forma cadastrada. Cadastre em Administrativo → Pagamento.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {formas.map((forma, i) => {
                    const on = !!formaSelecionada && (formaSelecionada.id === forma.id || formaSelecionada.nome === forma.nome);
                    return (
                      <button
                        key={forma.id ?? forma.nome}
                        type="button"
                        onClick={() => onSelecionarForma?.(forma)}
                        aria-pressed={on}
                        className={`flex min-h-14 items-center gap-2.5 rounded-xl border px-3 text-left text-sm font-black transition ${on ? "border-[var(--pp-primary-text)] bg-[var(--pp-primary-text)] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:border-[var(--pp-primary)]"}`}
                      >
                        {/* Número vem de ::before (CSS), não de um nó de texto — senão o
                            nome do botão deixa de bater exatamente com forma.nome (ex.:
                            testes que clicam o botão pelo texto "Dinheiro" puro). */}
                        <span
                          aria-hidden="true"
                          data-num={i + 1}
                          className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-black before:content-[attr(data-num)] ${on ? "bg-[#F38525] text-[#012E46]" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"}`}
                        />
                        {rotuloFormaCurto(forma.nome)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <form onSubmit={lancar}>
              <h3 className="mb-2 text-sm font-black text-[var(--pp-text)]">2. Valor a pagar</h3>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="min-w-0 flex-1 rounded-xl border-2 border-[var(--pp-primary-text)] bg-white px-3 py-2">
                  <span className="block text-xs font-semibold text-[var(--pp-text-muted)]">
                    {formaLabel ? `Valor recebido em ${formaLabel}` : "Escolha a forma de pagamento acima"}
                  </span>
                  <input
                    value={valorCampo === 0 ? "" : numeroParaMoeda(valorCampo)}
                    onChange={aoDigitarValor}
                    inputMode="numeric"
                    placeholder="0,00"
                    aria-label="Valor a pagar"
                    data-testid="receber-pagamento-valor"
                    className="w-full bg-transparent text-2xl font-black tabular-nums text-[var(--pp-text)] outline-none"
                  />
                </label>
                <button
                  type="submit"
                  disabled={confirmarDesabilitado}
                  data-testid="receber-pagamento-lancar"
                  style={{ backgroundColor: "#F38525" }}
                  className="flex min-h-[52px] shrink-0 items-center justify-center gap-2 rounded-xl px-6 text-sm font-black text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Lançar <kbd className="rounded bg-black/10 px-1.5 py-0.5 text-[10px] font-black">Enter</kbd>
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {restante > 0.001 && (
                  <ChipValor onClick={onValorTotal}>{`Valor que falta (${formatCurrency(restante)})`}</ChipValor>
                )}
                {[50, 100, 200].map((v) => (
                  <ChipValor key={v} onClick={() => onDefinirValor?.(String(Math.round(v * 100)))}>{`R$ ${v}`}</ChipValor>
                ))}
              </div>
            </form>

            {permiteTroco && troco > 0 && (
              <div className="flex items-center justify-between rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-4 py-3">
                <span className="text-sm font-black text-[#8A5200]">Troco a devolver</span>
                <span className="text-xl font-black tabular-nums text-[#8A5200]">{formatCurrency(troco)}</span>
              </div>
            )}
          </div>

          <div className="w-full shrink-0 space-y-3 lg:w-[360px]">
            <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
              <h3 className="mb-2 text-sm font-black text-[var(--pp-text)]">
                Pagamentos lançados {pagamentos.length > 0 && <span className="text-[var(--pp-text-body)]">({pagamentos.length})</span>}
              </h3>
              {pagamentos.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--pp-border)] px-3 py-6 text-center text-xs font-semibold text-[var(--pp-text-muted)]">
                  Nenhum pagamento lançado ainda.
                </p>
              ) : (
                <ul className="space-y-2">
                  {pagamentos.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] pb-2 last:border-0 last:pb-0">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-black text-[var(--pp-text)]">
                          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#F2FBF5] text-[#1F7A3D]">✓</span>
                          {rotuloFormaCurto(p.forma)}
                        </span>
                        {p.pontos && p.pontosQtd > 0 && (
                          <span className="block pl-6 text-xs font-semibold text-[var(--pp-text-muted)]">{p.pontosQtd} pts</span>
                        )}
                      </span>
                      <span className="shrink-0 text-sm font-black tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
                      <button
                        type="button"
                        onClick={() => onRemoverPagamento?.(p.id)}
                        className="shrink-0 text-xs font-bold text-[var(--pp-text-muted)] underline"
                      >
                        estornar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {emiteNota && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]">CPF/CNPJ na NFC-e (opcional)</span>
                <input
                  value={cpfNota}
                  onChange={(e) => onCpfChange?.(e.target.value)}
                  placeholder="000.000.000-00"
                  inputMode="numeric"
                  data-testid="campo-cpf-nota"
                  className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
                />
              </label>
            )}

            <button
              type="button"
              onClick={onFinalizar}
              disabled={finalizarDesabilitado}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--pp-border)] text-sm font-black text-[var(--pp-text-muted)] transition enabled:bg-[var(--pp-primary-text)] enabled:text-white disabled:cursor-not-allowed"
            >
              {restante > 0.001 ? `Finalizar · falta ${formatCurrency(restante)}` : "Finalizar"}
            </button>
            {typeof onImprimirPreConta === "function" && (
              <button
                type="button"
                onClick={onImprimirPreConta}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-[var(--pp-primary-text)] text-sm font-black text-[var(--pp-primary-text)]"
              >
                Imprimir pré-conta <kbd className="rounded bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-black">F10</kbd>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ChipValor({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="min-h-9 rounded-full border border-[var(--pp-border)] bg-white px-3 text-sm font-bold text-[var(--pp-text-body)]">
      {children}
    </button>
  );
}
