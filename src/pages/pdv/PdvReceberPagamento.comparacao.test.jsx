// @vitest-environment jsdom
// Compara a tela Receber pagamento nova com a versão antiga (cópia textual no fim deste arquivo).
import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Nova from "./PdvReceberPagamento.jsx";
import { achar, clicar, digitar, limpar, montarPar, tecla } from "../../lib/testing/compararAntigoNovo.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { BadgeCheck, Gift, SplitSquareHorizontal, UserPlus } from "lucide-react";
import { formatCurrency, numeroParaMoeda, rotuloFormaCurto } from "./pdvHelpers";
import PdvSeloFiscal from "./PdvSeloFiscal";
import CampoDocumentoFiscal from "../../components/CampoDocumentoFiscal";

afterEach(limpar);

const formas = [
  { id: 1, nome: "Dinheiro" }, { id: 2, nome: "PIX" }, { id: 3, nome: "Cartão de Crédito" }, { nome: "Vale refeição especial extra" },
  { id: 5, nome: "  " }, { id: 6, nome: "Inativa", active: false }, { id: 7, nome: "Pontos" },
];
const pagamentos = [
  { id: "a", forma: "PIX", valor: 20, pagador: "Ana" }, { id: "b", forma: "Pontos", valor: 5, pontos: true, pontosQtd: 500 },
  { id: "c", forma: "Cartão de Crédito", valor: 10.5 },
];
const base = { mesa: "Mesa 03", operadorNome: "Zé", caixaNumero: "2", totalCobrar: 100, recebido: 35.5, restante: 64.5, troco: 0, formas: undefined };
const combos = [
  { totalCobrar: 50 },
  { ...base, formasPagamento: formas, pagamentos, formaSelecionada: formas[1], cliente: { nome: "Maria", telefone: "11999" }, saldoPontos: 120, pontosGanhar: 10, fidelidadeAtiva: true, bufferEntrada: "1250", permiteTroco: true, troco: 3.2, emiteNota: true, cpfNota: "123", seloFiscal: { estado: "pronta", pendencias: ["a"] } },
  { ...base, formasPagamento: formas, formaSelecionada: formas[3], cliente: { telefone: "11999" }, fidelidadeAtiva: true, mensagemCliente: "Cliente sem cadastro", dividirDesabilitado: true, finalizarDesabilitado: true, confirmarDesabilitado: true, recebido: 100, restante: 0 },
  { ...base, formasPagamento: [], pagamentos: [], cliente: null, fidelidadeAtiva: false },
  { ...base, formasPagamento: formas, formaSelecionada: { nome: "PIX" }, saldoPontos: 0, pontosGanhar: 5, fidelidadeAtiva: true, mesa: "", operadorNome: "", caixaNumero: "" },
];

function fabrica(extra = {}) {
  return () => {
    const chamadas = [];
    const reg = (n) => (...a) => { chamadas.push([n, ...a.map((x) => (x && x.nativeEvent ? "evento" : x))]); };
    return {
      log: () => chamadas,
      props: {
        ...combos[1], ...extra,
        onSelecionarForma: reg("forma"), onRemoverPagamento: reg("estornar"), onDividir: reg("dividir"), onIdentificarCliente: reg("ident"),
        onResolverConvenio: reg("conv"), onDefinirValor: reg("valor"), onValorTotal: reg("total"), onConfirmar: reg("confirmar"), onCpfChange: reg("cpf"),
        onFinalizar: reg("finalizar"), onImprimirPreConta: reg("pre"), onDeixarEmAberto: reg("aberto"), onVoltar: reg("voltar"),
      },
    };
  };
}

describe("PdvReceberPagamento: novo × antigo", () => {
  it("HTML estático igual em vários estados", () => {
    for (const c of combos) expect(renderToStaticMarkup(<Nova {...c} />)).toBe(renderToStaticMarkup(<Antiga {...c} />));
    const comDividir = { ...combos[1], onDividir: () => {} };
    expect(renderToStaticMarkup(<Nova {...comDividir} />)).toBe(renderToStaticMarkup(<Antiga {...comDividir} />));
    expect(renderToStaticMarkup(<Nova {...comDividir} dividirDesabilitado />)).toBe(renderToStaticMarkup(<Antiga {...comDividir} dividirDesabilitado />));
  });

  it("cliques e digitação chamam as mesmas props", async () => {
    const par = await montarPar(Antiga, Nova, fabrica());
    for (const t of ["Dinheiro", "PIX", "Crédito", "Vale refeição"]) await par.passo(`forma ${t}`, (el) => clicar(achar(el, "button", t)));
    await par.passo("valor", (el) => digitar(achar(el, "input[data-testid=receber-pagamento-valor]"), "12,50"));
    await par.passo("lançar", (el) => clicar(achar(el, "button[type=submit]")));
    await par.passo("dividir", (el) => clicar(achar(el, "button", "Dividir conta")));
    await par.passo("estornar", (el) => clicar(achar(el, "button", "estornar")));
    await par.passo("voltar", (el) => clicar(achar(el, "button", "Voltar")));
    await par.passo("esc", (el) => tecla(achar(el, "input[data-testid=receber-pagamento-valor]"), "Escape"));
    for (const b of [...par.a.el.querySelectorAll("button")].map((n) => n.textContent.trim()).filter(Boolean)) {
      await par.passo(`botão ${b}`, (el) => { const n = [...el.querySelectorAll("button")].find((x) => x.textContent.trim() === b); if (n && !n.disabled) n.click(); });
    }
    expect(par.b.ctx.log().length).toBeGreaterThan(8);
  });

  it("sem handlers nada quebra", async () => {
    const par = await montarPar(Antiga, Nova, () => ({ props: { ...combos[1], onDividir: undefined } }));
    for (const b of [...par.a.el.querySelectorAll("button")]) {
      const t = b.textContent.trim();
      await par.passo(`sem handler ${t}`, (el) => { const n = [...el.querySelectorAll("button")].find((x) => x.textContent.trim() === t); n?.click(); });
    }
  });
});

// ---- Cópia textual do código antigo (HEAD antes da reescrita), usada só para comparação ----

// ════════════════════════════════════════════════════════════════════════
//  Receber pagamento (passo 1 do fechamento) — mockup do usuário, 04/12/2026.
//  Substitui o antigo PdvPaymentPanel (coluna estreita + teclado numérico):
//  decisão explícita do usuário foi ir 100% pelo mockup, trocando o teclado
//  por um campo de valor comum — "Lançar" chama o MESMO onConfirmar de
//  sempre (registrarPagamentoParcial), só muda como o valor chega até ele
//  (tecladoDefinir, que aplica a mesma trava de teto que o teclado antigo).
// ════════════════════════════════════════════════════════════════════════

function Antiga({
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
  onDeixarEmAberto,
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
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-[var(--pp-primary-text)] px-3 py-2 text-white sm:px-4">
        <button
          type="button"
          onClick={onVoltar}
          data-testid="receber-pagamento-voltar"
          className="flex min-h-9 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold"
        >
          ← Voltar <kbd className="hidden rounded bg-black/20 px-1.5 sm:inline py-0.5 text-[10px]">Esc</kbd>
        </button>
        <h2 className="min-w-0 truncate text-sm font-semibold sm:text-base">
          Receber pagamento{mesa ? ` · ${mesa}` : ""}
        </h2>
        <div className="flex items-center gap-3">
          {typeof onDividir === "function" && (
            <button
              type="button"
              onClick={onDividir}
              disabled={dividirDesabilitado}
              className="flex min-h-9 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SplitSquareHorizontal size={14} aria-hidden="true" /> Dividir conta <kbd className="hidden rounded bg-black/20 px-1.5 sm:inline py-0.5 text-[10px]">F8</kbd>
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
        <div className="flex flex-col gap-3 p-3 sm:p-4 lg:flex-row">
          <div className="min-w-0 flex-1 space-y-2">
            {/* Resumo em uma faixa só (antes eram 3 cartões altos + barra): total · já pago · falta. */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
                <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Total da conta</p>
                <p className="text-base font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(totalCobrar)}</p>
              </div>
              <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
                <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Já pago</p>
                <p className="text-base font-semibold tabular-nums text-[#1F7A3D]">{formatCurrency(recebido)}</p>
              </div>
              <div className="rounded-xl bg-[var(--pp-primary-text)] px-3 py-2">
                <p className="text-[11px] font-semibold text-[#F38525]">{quitado ? "Conta quitada" : "Falta pagar"}</p>
                <p className="text-base font-semibold tabular-nums text-white">{formatCurrency(restante)}</p>
              </div>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--pp-border)]">
              <div className="h-full rounded-full bg-[#1F7A3D] transition-all" style={{ width: `${pct}%` }} />
            </div>

            {(onIdentificarCliente || mensagemCliente) && (
              <div className="flex flex-wrap items-center gap-2">
                {onIdentificarCliente && (
                  <button
                    type="button"
                    onClick={onIdentificarCliente}
                    className={`flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${identificado ? "border-[#BFE3CB] bg-[#F2FBF5] text-[#1F7A3D]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}
                  >
                    {identificado ? <BadgeCheck size={14} aria-hidden="true" /> : <UserPlus size={14} aria-hidden="true" />}
                    {identificado ? (cliente.nome || cliente.telefone) : "Identificar cliente"}
                    {identificado && saldoPontos > 0 && <span className="font-semibold">· {saldoPontos} pts</span>}
                  </button>
                )}
                {fidelidadeAtiva && pontosGanhar > 0 && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-[#1F7A3D]">
                    <Gift size={13} aria-hidden="true" /> Ganha {pontosGanhar} {pontosGanhar === 1 ? "ponto" : "pontos"}
                  </span>
                )}
                {mensagemCliente && (
                  <span className={`flex items-center gap-1.5 text-xs font-semibold ${mensagemCliente.tom || "text-[var(--pp-text-muted)]"}`}>
                    {mensagemCliente.texto}
                    {mensagemCliente.acao === "convenio" && onResolverConvenio && (
                      <button type="button" onClick={onResolverConvenio} className="rounded-md border border-current px-1.5 py-0.5 text-[10px] font-semibold">
                        Cadastrar/vincular
                      </button>
                    )}
                  </span>
                )}
              </div>
            )}

            <div>
              <h3 className="sr-only">Forma de pagamento</h3>
              {formas.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--pp-border)] bg-white px-3 py-4 text-center text-sm font-semibold text-[var(--pp-text-muted)]">
                  Nenhuma forma cadastrada. Cadastre em Administrativo → Pagamento.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(auto-fit,minmax(112px,1fr))]">
                  {formas.map((forma, i) => {
                    const on = !!formaSelecionada && (formaSelecionada.id === forma.id || formaSelecionada.nome === forma.nome);
                    return (
                      <button
                        key={forma.id ?? forma.nome}
                        type="button"
                        onClick={() => onSelecionarForma?.(forma)}
                        aria-pressed={on}
                        className={`flex min-h-11 items-center gap-2 rounded-lg border px-2.5 text-left text-[13px] font-semibold transition ${on ? "border-[var(--pp-primary-text)] bg-[var(--pp-primary-text)] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:border-[var(--pp-primary)]"}`}
                      >
                        {/* Número vem de ::before (CSS), não de um nó de texto — senão o
                            nome do botão deixa de bater exatamente com forma.nome (ex.:
                            testes que clicam o botão pelo texto "Dinheiro" puro). */}
                        <span
                          aria-hidden="true"
                          data-num={i + 1}
                          className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold before:content-[attr(data-num)] ${on ? "bg-[#F38525] text-[#012E46]" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"}`}
                        />
                        {rotuloFormaCurto(forma.nome)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <form onSubmit={lancar}>
              <h3 className="sr-only">Valor a pagar</h3>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="min-w-0 flex-1 rounded-lg border-2 border-[var(--pp-primary-text)] bg-white px-3 py-1.5">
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
                    className="w-full bg-transparent text-xl font-semibold tabular-nums text-[var(--pp-text)] outline-none"
                  />
                </label>
                <button
                  type="submit"
                  disabled={confirmarDesabilitado}
                  data-testid="receber-pagamento-lancar"
                  style={{ backgroundColor: "#F38525" }}
                  className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-6 text-sm font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Lançar <kbd className="hidden rounded bg-black/10 px-1.5 sm:inline py-0.5 text-[10px] font-semibold">Enter</kbd>
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {restante > 0.001 && (
                  <ChipValor onClick={onValorTotal}>Valor que falta</ChipValor>
                )}
                {[50, 100, 200].map((v) => (
                  <ChipValor key={v} onClick={() => onDefinirValor?.(String(Math.round(v * 100)))}>{`R$ ${v}`}</ChipValor>
                ))}
              </div>
            </form>

            {permiteTroco && troco > 0 && (
              <div className="flex items-center justify-between rounded-lg border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2">
                <span className="text-sm font-semibold text-[#8A5200]">Troco a devolver</span>
                <span className="text-xl font-semibold tabular-nums text-[#8A5200]">{formatCurrency(troco)}</span>
              </div>
            )}
          </div>

          <div className="w-full shrink-0 space-y-2 lg:w-[340px]">
            <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
              <h3 className="mb-1 text-[12px] font-semibold text-[var(--pp-text-muted)]">
                Pagamentos lançados {pagamentos.length > 0 && <span className="text-[var(--pp-text-body)]">({pagamentos.length})</span>}
              </h3>
              {pagamentos.length === 0 ? (
                <p className="text-xs font-semibold text-[var(--pp-text-muted)]">
                  Nenhum pagamento ainda.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {pagamentos.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] pb-1.5 last:border-0 last:pb-0">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--pp-text)]">
                          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#F2FBF5] text-[#1F7A3D]">✓</span>
                          {rotuloFormaCurto(p.forma)}
                        </span>
                        {p.pagador && (
                          <span className="block break-words pl-6 text-xs font-semibold text-[var(--pp-text-muted)]">{p.pagador}</span>
                        )}
                        {p.pontos && p.pontosQtd > 0 && (
                          <span className="block pl-6 text-xs font-semibold text-[var(--pp-text-muted)]">{p.pontosQtd} pts</span>
                        )}
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
                      <button
                        type="button"
                        onClick={() => onRemoverPagamento?.(p.id)}
                        className="shrink-0 text-xs font-semibold text-[var(--pp-text-muted)] underline"
                      >
                        estornar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {emiteNota && (
              <CampoDocumentoFiscal
                testId="campo-cpf-nota"
                label="CPF/CNPJ na NFC-e (opcional)"
                value={cpfNota}
                onChange={onCpfChange}
                labelClassName="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]"
                className="min-h-10 w-full rounded-lg border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
              />
            )}

            <button
              type="button"
              onClick={onFinalizar}
              disabled={finalizarDesabilitado}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-muted)] transition enabled:bg-[var(--pp-primary-text)] enabled:text-white disabled:cursor-not-allowed"
            >
              Finalizar
            </button>
            {typeof onDeixarEmAberto === "function" && (
              <button
                type="button"
                onClick={onDeixarEmAberto}
                data-testid="guardar-parcial"
                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-[var(--pp-primary-text)] text-sm font-semibold text-[var(--pp-primary-text)]"
              >
                Guardar pagamento e manter a mesa aberta
              </button>
            )}
            {typeof onImprimirPreConta === "function" && (
              <button
                type="button"
                onClick={onImprimirPreConta}
                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-[var(--pp-primary-text)] text-sm font-semibold text-[var(--pp-primary-text)]"
              >
                Imprimir pré-conta <kbd className="hidden rounded bg-[var(--pp-bg)] px-1.5 sm:inline py-0.5 text-[10px] font-semibold">F10</kbd>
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
    <button type="button" onClick={onClick} className="min-h-9 rounded-full border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text-body)]">
      {children}
    </button>
  );
}
