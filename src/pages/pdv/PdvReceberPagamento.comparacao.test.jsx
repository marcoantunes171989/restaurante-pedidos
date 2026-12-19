// @vitest-environment jsdom
// Compara a tela Receber pagamento nova com a versão antiga (referência reescrita ao final deste arquivo; a tela gerada
// tem de continuar idêntica à do componente original).
import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Nova from "./PdvReceberPagamento.jsx";
import { achar, clicar, digitar, limpar, montarPar, tecla } from "../../lib/testing/compararAntigoNovo.jsx";
// Importações usadas pela referência do código antigo (no fim do arquivo).
import { BadgeCheck, Gift, SplitSquareHorizontal, UserPlus } from "lucide-react";
import { formatCurrency, numeroParaMoeda, rotuloFormaCurto } from "./pdvHelpers";
import PdvSeloFiscal from "./PdvSeloFiscal";
import CampoDocumentoFiscal from "../../components/CampoDocumentoFiscal";

afterEach(limpar);

// ---------------------------------------------------------------- Cenários de comparação
const FORMAS_DE_PAGAMENTO = [
  { id: 1, nome: "Dinheiro" },
  { id: 2, nome: "PIX" },
  { id: 3, nome: "Cartão de Crédito" },
  { nome: "Vale refeição especial extra" },
  { id: 5, nome: "  " },
  { id: 6, nome: "Inativa", active: false },
  { id: 7, nome: "Pontos" },
];
const PAGAMENTOS_LANCADOS = [
  { id: "a", forma: "PIX", valor: 20, pagador: "Ana" },
  { id: "b", forma: "Pontos", valor: 5, pontos: true, pontosQtd: 500 },
  { id: "c", forma: "Cartão de Crédito", valor: 10.5 },
];
const PROPRIEDADES_BASE = { mesa: "Mesa 03", operadorNome: "Zé", caixaNumero: "2", totalCobrar: 100, recebido: 35.5, restante: 64.5, troco: 0, formas: undefined };

const CENARIOS = [
  { totalCobrar: 50 },
  {
    ...PROPRIEDADES_BASE, formasPagamento: FORMAS_DE_PAGAMENTO, pagamentos: PAGAMENTOS_LANCADOS, formaSelecionada: FORMAS_DE_PAGAMENTO[1],
    cliente: { nome: "Maria", telefone: "11999" }, saldoPontos: 120, pontosGanhar: 10, fidelidadeAtiva: true, bufferEntrada: "1250", permiteTroco: true,
    troco: 3.2, emiteNota: true, cpfNota: "123", seloFiscal: { estado: "pronta", pendencias: ["a"] },
  },
  {
    ...PROPRIEDADES_BASE, formasPagamento: FORMAS_DE_PAGAMENTO, formaSelecionada: FORMAS_DE_PAGAMENTO[3], cliente: { telefone: "11999" }, fidelidadeAtiva: true,
    mensagemCliente: "Cliente sem cadastro", dividirDesabilitado: true, finalizarDesabilitado: true, confirmarDesabilitado: true, recebido: 100, restante: 0,
  },
  { ...PROPRIEDADES_BASE, formasPagamento: [], pagamentos: [], cliente: null, fidelidadeAtiva: false },
  {
    ...PROPRIEDADES_BASE, formasPagamento: FORMAS_DE_PAGAMENTO, formaSelecionada: { nome: "PIX" }, saldoPontos: 0, pontosGanhar: 5, fidelidadeAtiva: true,
    mesa: "", operadorNome: "", caixaNumero: "",
  },
];
const CENARIO_COMPLETO = CENARIOS[1];

// Cria o contexto de cada montagem: um registro de chamadas e as propriedades que alimentam a tela.
function criarFabricaDeContexto(extras = {}) {
  return () => {
    const registro = [];
    const registrar = (nome) => (...argumentos) => {
      registro.push([nome, ...argumentos.map((argumento) => (argumento && argumento.nativeEvent ? "evento" : argumento))]);
    };
    return {
      log: () => registro,
      props: {
        ...CENARIO_COMPLETO, ...extras,
        onSelecionarForma: registrar("forma"), onRemoverPagamento: registrar("estornar"), onDividir: registrar("dividir"),
        onIdentificarCliente: registrar("ident"), onResolverConvenio: registrar("conv"), onDefinirValor: registrar("valor"),
        onValorTotal: registrar("total"), onConfirmar: registrar("confirmar"), onCpfChange: registrar("cpf"), onFinalizar: registrar("finalizar"),
        onImprimirPreConta: registrar("pre"), onDeixarEmAberto: registrar("aberto"), onVoltar: registrar("voltar"),
      },
    };
  };
}

describe("PdvReceberPagamento: versão nova × antiga", () => {
  it("o HTML estático é igual em vários estados", () => {
    for (const cenario of CENARIOS) expect(renderToStaticMarkup(<Nova {...cenario} />)).toBe(renderToStaticMarkup(<Antiga {...cenario} />));
    const comDividir = { ...CENARIO_COMPLETO, onDividir: () => {} };
    expect(renderToStaticMarkup(<Nova {...comDividir} />)).toBe(renderToStaticMarkup(<Antiga {...comDividir} />));
    expect(renderToStaticMarkup(<Nova {...comDividir} dividirDesabilitado />)).toBe(renderToStaticMarkup(<Antiga {...comDividir} dividirDesabilitado />));
  });

  it("cliques e digitação chamam as mesmas propriedades", async () => {
    const par = await montarPar(Antiga, Nova, criarFabricaDeContexto());
    for (const forma of ["Dinheiro", "PIX", "Crédito", "Vale refeição"]) await par.passo(`forma ${forma}`, (el) => clicar(achar(el, "button", forma)));
    await par.passo("valor", (el) => digitar(achar(el, "input[data-testid=receber-pagamento-valor]"), "12,50"));
    await par.passo("lançar", (el) => clicar(achar(el, "button[type=submit]")));
    await par.passo("dividir", (el) => clicar(achar(el, "button", "Dividir conta")));
    await par.passo("estornar", (el) => clicar(achar(el, "button", "estornar")));
    await par.passo("voltar", (el) => clicar(achar(el, "button", "Voltar")));
    await par.passo("esc", (el) => tecla(achar(el, "input[data-testid=receber-pagamento-valor]"), "Escape"));
    const textosDosBotoes = [...par.a.el.querySelectorAll("button")].map((botao) => botao.textContent.trim()).filter(Boolean);
    for (const textoDoBotao of textosDosBotoes) {
      await par.passo(`botão ${textoDoBotao}`, (el) => {
        const botao = [...el.querySelectorAll("button")].find((candidato) => candidato.textContent.trim() === textoDoBotao);
        if (botao && !botao.disabled) botao.click();
      });
    }
    expect(par.b.ctx.log().length).toBeGreaterThan(8);
  });

  it("sem manipuladores nada quebra", async () => {
    const par = await montarPar(Antiga, Nova, () => ({ props: { ...CENARIO_COMPLETO, onDividir: undefined } }));
    for (const botao of [...par.a.el.querySelectorAll("button")]) {
      const texto = botao.textContent.trim();
      await par.passo(`sem manipulador ${texto}`, (el) => {
        const alvo = [...el.querySelectorAll("button")].find((candidato) => candidato.textContent.trim() === texto);
        alvo?.click();
      });
    }
  });
});

// ---- Referência do código antigo (comportamento do HEAD antes da reescrita), usada só para comparação ----

// Receber pagamento (passo 1 do fechamento), conforme o mockup de 04/12/2026: o campo de valor comum substitui o teclado
// numérico do painel antigo; "Lançar" chama o MESMO onConfirmar de sempre, mudando apenas como o valor chega até ele.

const LIMITE_DE_RESTANTE_ZERADO = 0.001; // abaixo disso o restante conta como zero

function Antiga({
  // Identificação do atendimento
  mesa = "", operadorNome = "", caixaNumero = "",
  // Valores da conta
  totalCobrar = 0, recebido = 0, restante = 0, troco = 0, permiteTroco = false,
  // Pagamentos e formas
  pagamentos = [], formasPagamento = [], formaSelecionada, bufferEntrada = "",
  // Cliente e fidelidade
  cliente = null, saldoPontos = 0, pontosGanhar = 0, fidelidadeAtiva = false, mensagemCliente = null,
  // Nota fiscal
  seloFiscal = null, cpfNota = "", emiteNota = false,
  // Botões desabilitados
  confirmarDesabilitado = false, dividirDesabilitado = false, finalizarDesabilitado = false,
  // Ações
  onSelecionarForma, onRemoverPagamento, onDividir, onIdentificarCliente, onResolverConvenio, onDefinirValor,
  onValorTotal, onConfirmar, onCpfChange, onFinalizar, onImprimirPreConta, onDeixarEmAberto, onVoltar,
}) {
  const formasAtivas = formasPagamento.filter((forma) => forma.active !== false && (forma.nome || "").trim());
  const valorDoCampo = Number(bufferEntrada || 0) / 100;
  const rotuloDaForma = formaSelecionada?.nome ? rotuloFormaCurto(formaSelecionada.nome) : "";
  const clienteIdentificado = !!(cliente?.nome || cliente?.telefone);
  const percentualPago = totalCobrar > 0 ? Math.min(100, Math.round((recebido / totalCobrar) * 100)) : 0;
  const contaQuitada = restante <= LIMITE_DE_RESTANTE_ZERADO && totalCobrar > 0;

  // Sem foco automático no campo de propósito: a tela abre com o atalho 1–9 (escolher a forma pela posição) pronto
  // para usar; se o campo já viesse focado, digitar "1".."9" cairia direto no valor em vez de escolher a forma.
  function aoDigitarValor(evento) {
    onDefinirValor?.(evento.target.value);
  }

  function lancarPagamento(evento) {
    evento?.preventDefault();
    onConfirmar?.();
  }

  const aoPressionarTecla = (evento) => {
    if (evento.key === "Escape") {
      evento.stopPropagation();
      onVoltar?.();
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--pp-bg)]" onKeyDown={aoPressionarTecla}>
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-[var(--pp-primary-text)] px-3 py-2 text-white sm:px-4"
      >
        <button
          type="button"
          onClick={onVoltar}
          data-testid="receber-pagamento-voltar"
          className="flex min-h-9 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold"
        >
          ← Voltar <kbd className="hidden rounded bg-black/20 px-1.5 sm:inline py-0.5 text-[10px]">Esc</kbd>
        </button>
        <h2
          className="min-w-0 truncate text-sm font-semibold sm:text-base"
        >
          Receber pagamento{mesa ? ` · ${mesa}` : ""}
        </h2>
        <div
          className="flex items-center gap-3"
        >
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
            <p
              className="hidden text-xs font-semibold text-white/80 sm:block"
            >
              Operador: <b className="text-white">{operadorNome}</b>{caixaNumero ? ` · Caixa ${caixaNumero}` : ""}
            </p>
          )}
        </div>
      </div>

      <PdvSeloFiscal selo={seloFiscal} />

      <div
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div
          className="flex flex-col gap-3 p-3 sm:p-4 lg:flex-row"
        >
          <div
            className="min-w-0 flex-1 space-y-2"
          >
            {/* Resumo em uma faixa só: total · já pago · falta. */}
            <div
              className="grid grid-cols-3 gap-2"
            >
              <div
                className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2"
              >
                <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Total da conta</p>
                <p className="text-base font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(totalCobrar)}</p>
              </div>
              <div
                className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2"
              >
                <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Já pago</p>
                <p className="text-base font-semibold tabular-nums text-[#1F7A3D]">{formatCurrency(recebido)}</p>
              </div>
              <div
                className="rounded-xl bg-[var(--pp-primary-text)] px-3 py-2"
              >
                <p className="text-[11px] font-semibold text-[#F38525]">{contaQuitada ? "Conta quitada" : "Falta pagar"}</p>
                <p className="text-base font-semibold tabular-nums text-white">{formatCurrency(restante)}</p>
              </div>
            </div>
            <div
              className="h-1 w-full overflow-hidden rounded-full bg-[var(--pp-border)]"
            >
              <div className="h-full rounded-full bg-[#1F7A3D] transition-all" style={{ width: `${percentualPago}%` }} />
            </div>

            {(onIdentificarCliente || mensagemCliente) && (
              <div
                className="flex flex-wrap items-center gap-2"
              >
                {onIdentificarCliente && (
                  <button
                    type="button"
                    onClick={onIdentificarCliente}
                    className={`flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${clienteIdentificado ? "border-[#BFE3CB] bg-[#F2FBF5] text-[#1F7A3D]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}
                  >
                    {clienteIdentificado ? <BadgeCheck size={14} aria-hidden="true" /> : <UserPlus size={14} aria-hidden="true" />}
                    {clienteIdentificado ? (cliente.nome || cliente.telefone) : "Identificar cliente"}
                    {clienteIdentificado && saldoPontos > 0 && <span className="font-semibold">· {saldoPontos} pts</span>}
                  </button>
                )}
                {fidelidadeAtiva && pontosGanhar > 0 && (
                  <span
                    className="flex items-center gap-1 text-xs font-semibold text-[#1F7A3D]"
                  >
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
              {formasAtivas.length === 0 ? (
                <p
                  className="rounded-xl border border-dashed border-[var(--pp-border)] bg-white px-3 py-4 text-center text-sm font-semibold text-[var(--pp-text-muted)]"
                >
                  Nenhuma forma cadastrada. Cadastre em Administrativo → Pagamento.
                </p>
              ) : (
                <div
                  className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(auto-fit,minmax(112px,1fr))]"
                >
                  {formasAtivas.map((forma, posicao) => {
                    const selecionada = !!formaSelecionada && (formaSelecionada.id === forma.id || formaSelecionada.nome === forma.nome);
                    const classeDoBotao = selecionada
                      ? "border-[var(--pp-primary-text)] bg-[var(--pp-primary-text)] text-white"
                      : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:border-[var(--pp-primary)]";
                    const classeDoNumero = selecionada ? "bg-[#F38525] text-[#012E46]" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]";
                    return (
                      <button
                        key={forma.id ?? forma.nome}
                        type="button"
                        onClick={() => onSelecionarForma?.(forma)}
                        aria-pressed={selecionada}
                        className={`flex min-h-11 items-center gap-2 rounded-lg border px-2.5 text-left text-[13px] font-semibold transition ${classeDoBotao}`}
                      >
                        {/* O número vem de ::before (CSS), não de um nó de texto: assim o nome do botão continua
                            igual a forma.nome (testes clicam o botão pelo texto "Dinheiro" puro). */}
                        <span
                          aria-hidden="true"
                          data-num={posicao + 1}
                          className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold before:content-[attr(data-num)] ${classeDoNumero}`}
                        />
                        {rotuloFormaCurto(forma.nome)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <form onSubmit={lancarPagamento}>
              <h3 className="sr-only">Valor a pagar</h3>
              <div
                className="flex flex-col gap-2 sm:flex-row"
              >
                <label
                  className="min-w-0 flex-1 rounded-lg border-2 border-[var(--pp-primary-text)] bg-white px-3 py-1.5"
                >
                  <span
                    className="block text-xs font-semibold text-[var(--pp-text-muted)]"
                  >
                    {rotuloDaForma ? `Valor recebido em ${rotuloDaForma}` : "Escolha a forma de pagamento acima"}
                  </span>
                  <input
                    value={valorDoCampo === 0 ? "" : numeroParaMoeda(valorDoCampo)}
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
              <div
                className="mt-1.5 flex flex-wrap gap-1.5"
              >
                {restante > LIMITE_DE_RESTANTE_ZERADO && (
                  <ChipDeValor onClick={onValorTotal}>Valor que falta</ChipDeValor>
                )}
                {[50, 100, 200].map((reais) => (
                  <ChipDeValor key={reais} onClick={() => onDefinirValor?.(String(Math.round(reais * 100)))}>{`R$ ${reais}`}</ChipDeValor>
                ))}
              </div>
            </form>

            {permiteTroco && troco > 0 && (
              <div
                className="flex items-center justify-between rounded-lg border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2"
              >
                <span className="text-sm font-semibold text-[#8A5200]">Troco a devolver</span>
                <span className="text-xl font-semibold tabular-nums text-[#8A5200]">{formatCurrency(troco)}</span>
              </div>
            )}
          </div>

          <div
            className="w-full shrink-0 space-y-2 lg:w-[340px]"
          >
            <div
              className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2"
            >
              <h3
                className="mb-1 text-[12px] font-semibold text-[var(--pp-text-muted)]"
              >
                Pagamentos lançados {pagamentos.length > 0 && <span className="text-[var(--pp-text-body)]">({pagamentos.length})</span>}
              </h3>
              {pagamentos.length === 0 ? (
                <p
                  className="text-xs font-semibold text-[var(--pp-text-muted)]"
                >
                  Nenhum pagamento ainda.
                </p>
              ) : (
                <ul
                  className="space-y-1.5"
                >
                  {pagamentos.map((pagamento) => (
                    <li key={pagamento.id} className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] pb-1.5 last:border-0 last:pb-0">
                      <span
                        className="min-w-0 flex-1"
                      >
                        <span
                          className="flex items-center gap-1.5 text-sm font-semibold text-[var(--pp-text)]"
                        >
                          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#F2FBF5] text-[#1F7A3D]">✓</span>
                          {rotuloFormaCurto(pagamento.forma)}
                        </span>
                        {pagamento.pagador && (
                          <span className="block break-words pl-6 text-xs font-semibold text-[var(--pp-text-muted)]">{pagamento.pagador}</span>
                        )}
                        {pagamento.pontos && pagamento.pontosQtd > 0 && (
                          <span className="block pl-6 text-xs font-semibold text-[var(--pp-text-muted)]">{pagamento.pontosQtd} pts</span>
                        )}
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(pagamento.valor)}</span>
                      <button
                        type="button"
                        onClick={() => onRemoverPagamento?.(pagamento.id)}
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

function ChipDeValor({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="min-h-9 rounded-full border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text-body)]">
      {children}
    </button>
  );
}
