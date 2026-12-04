import { useEffect, useRef, useState } from "react";
import {
  Eraser, Delete, Check, Banknote, QrCode, CreditCard, Wallet, Ticket, Star, X,
  SplitSquareHorizontal, UserPlus, BadgeCheck, Gift, TicketPercent, MinusCircle, PlusCircle,
} from "lucide-react";
import { estiloFormaPagamento, formatCurrency, numeroParaMoeda, rotuloFormaCurto } from "./pdvHelpers";
import PdvSeloFiscal from "./PdvSeloFiscal";

const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

const ICONE_POR_TIPO = {
  dinheiro: Banknote,
  pix: QrCode,
  credito: CreditCard,
  debito: CreditCard,
  voucher: Ticket,
  pontos: Star,
  outro: Wallet,
};

/**
 * Coluna de pagamento — topo fixo (total, cliente, formas, teclado).
 * Abaixo: área com scroll próprio para recebimentos, acréscimo/desconto,
 * cupom e saldos — assim a tela não “pula” ao aplicar ajustes.
 */
export default function PdvPaymentPanel({
  totalCobrar = 0,
  subtotal = 0,
  taxaPct = 0,
  taxaRemovida = false,
  acrescimo = 0,
  descontoManual = 0,
  descontoCupom = 0,
  cupomAplicado = null,
  restante = 0,
  troco = 0,
  pagamentos = [],
  formasPagamento = [],
  formaSelecionada,
  permiteTroco = false,
  cliente = null,
  saldoPontos = 0,
  pontosGanhar = 0,
  fidelidadeAtiva = false,
  mensagemCliente = null,
  modoLimpo = false,
  onSelecionarForma,
  onRemoverPagamento,
  onDividir,
  onIdentificarCliente,
  onResolverConvenio,
  onAplicarCupom,
  onRemoverCupom,
  onPrevalidarCupom,
  cupomLegenda = null,
  onAlterarAcrescimo,
  onAlterarDescontoManual,
  onToggleTaxaServico,
  cupomProcessando = false,
  dividirDesabilitado,
  onDigito,
  onLimpar,
  onApagar,
  onValorTotal,
  onConfirmar,
  confirmarDesabilitado,
  bufferEntrada = "",
  className = "",
  seloFiscal = null,
}) {
  const [codigoCupom, setCodigoCupom] = useState("");
  const [acrescimoTxt, setAcrescimoTxt] = useState("");
  const [descontoTxt, setDescontoTxt] = useState("");
  const debounceCupomRef = useRef(null);
  const formas = formasPagamento.filter((f) => f.active !== false && (f.nome || "").trim());
  const cols = Math.min(4, Math.max(2, formas.length || 1));
  const valorCampo = Number(bufferEntrada || 0) / 100;
  const formaLabel = formaSelecionada?.nome ? rotuloFormaCurto(formaSelecionada.nome) : "—";
  const quitado = restante <= 0.001 && totalCobrar > 0;
  const identificado = !!(cliente?.nome || cliente?.telefone);
  const mostraTaxa = taxaPct > 0;

  useEffect(() => () => {
    if (debounceCupomRef.current) clearTimeout(debounceCupomRef.current);
  }, []);

  function aoDigitarCupom(valorBruto) {
    const valor = String(valorBruto || "").toUpperCase().replace(/\s/g, "");
    setCodigoCupom(valor);
    if (debounceCupomRef.current) clearTimeout(debounceCupomRef.current);
    debounceCupomRef.current = setTimeout(() => {
      onPrevalidarCupom?.(valor);
    }, 380);
  }

  const tomLegenda = {
    ok: "text-[#1F7A3D]",
    erro: "text-[var(--pp-danger)]",
    aviso: "text-[#012E46]",
    neutro: "text-[var(--pp-text-muted)]",
  };

  return (
    <aside className={`flex w-full min-w-0 flex-col overflow-hidden border-[var(--pp-border)] bg-[var(--pp-surface)] ${className}`}>
      {/* ── Topo fixo ───────────────────────────────────────── */}
      <div className="shrink-0 border-b border-[var(--pp-border)] px-2.5 py-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[9px] font-black uppercase tracking-[0.14em] text-[var(--pp-text-muted)]">Pagamento</h2>
          <p className="truncate text-[10px] font-semibold text-[var(--pp-text-muted)]">
            Total <span className="font-black tabular-nums text-[var(--pp-text)]">{formatCurrency(totalCobrar)}</span>
          </p>
        </div>
        <p className="truncate text-right text-xl font-black tabular-nums leading-tight text-[var(--op-nav-accent)]">
          R$ {numeroParaMoeda(valorCampo)}
        </p>
        <p className="h-3.5 truncate text-right text-[9px] font-semibold leading-[0.875rem] text-[var(--pp-text-muted)]">
          {quitado ? "Conta quitada" : `A receber em ${formaLabel}`}
        </p>
      </div>

      <button
        type="button"
        onClick={onIdentificarCliente}
        disabled={!onIdentificarCliente}
        className={`flex shrink-0 items-center gap-1.5 border-b border-[var(--pp-border)] px-2.5 py-1.5 text-left transition disabled:cursor-not-allowed ${
          identificado ? "bg-[#F2FBF5]" : "bg-[var(--pp-bg)]"
        } ${onIdentificarCliente ? "hover:brightness-[0.98]" : ""}`}
      >
        {identificado
          ? <BadgeCheck size={13} className="shrink-0 text-[#1F7A3D]" aria-hidden="true" />
          : <UserPlus size={13} className="shrink-0 text-[var(--pp-text-muted)]" aria-hidden="true" />}
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[10px] font-black ${identificado ? "text-[#1F7A3D]" : "text-[var(--pp-text-body)]"}`}>
            {identificado ? (cliente.nome || cliente.telefone) : "Cliente não identificado"}
          </span>
          <span className="block truncate text-[9px] font-semibold text-[var(--pp-text-muted)]">
            {identificado
              ? (saldoPontos > 0 ? `${saldoPontos} pontos disponíveis` : "Sem pontos acumulados")
              : "Identificar para ganhar pontos"}
          </span>
        </span>
        {onIdentificarCliente && (
          <span className="shrink-0 rounded-md border border-[var(--pp-border)] bg-[var(--pp-surface)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pp-text-body)]">
            {identificado ? "Trocar" : "Identificar"}
          </span>
        )}
      </button>

      <PdvSeloFiscal selo={seloFiscal} />

      <div className="shrink-0 border-b border-[var(--pp-border)] px-2.5 py-1.5">
        <div className="mb-1 flex items-center justify-between gap-1.5">
          <h3 className="truncate text-[9px] font-black uppercase tracking-[0.14em] text-[var(--pp-text-muted)]">Formas de pagamento</h3>
          <button
            type="button"
            onClick={onDividir}
            disabled={dividirDesabilitado}
            title="Dividir a conta por pessoa, percentual ou produto"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 text-[11px] font-black text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)] hover:text-[var(--pp-primary-text)] disabled:cursor-not-allowed disabled:opacity-45 lg:h-6 lg:px-1.5 lg:text-[9px]"
          >
            <SplitSquareHorizontal size={11} aria-hidden="true" /> Dividir
          </button>
        </div>
        {formas.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--pp-border)] px-2 py-2 text-center text-[10px] font-semibold text-[var(--pp-text-muted)]">
            Nenhuma forma cadastrada. Cadastre em Administrativo → Pagamento.
          </p>
        ) : (
          <div
            className="grid max-h-[104px] gap-1 overflow-y-auto overscroll-contain"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {formas.map((forma) => {
              const Icon = ICONE_POR_TIPO[estiloFormaPagamento(forma.nome)] || Wallet;
              const on = !!formaSelecionada && (formaSelecionada.id === forma.id || formaSelecionada.nome === forma.nome);
              return (
                <button
                  key={forma.id ?? forma.nome}
                  type="button"
                  onClick={() => onSelecionarForma?.(forma)}
                  aria-pressed={on}
                  title={forma.pontos ? `${forma.nome} · saldo ${formatCurrency(forma.maxValor || 0)}` : forma.nome}
                  className={`box-border flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-lg border px-0.5 text-center transition lg:h-[46px] ${
                    on
                      ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]"
                      : "border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] hover:border-[var(--pp-primary)]"
                  }`}
                >
                  <Icon size={17} className="shrink-0 lg:h-[13px] lg:w-[13px]" aria-hidden="true" />
                  <span className="line-clamp-2 w-full break-words px-0.5 text-[10px] font-bold leading-[1.1] lg:text-[8px]">
                    {rotuloFormaCurto(forma.nome)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="shrink-0 border-b border-[var(--pp-border)] px-2.5 py-1.5">
        <button
          type="button"
          onClick={onValorTotal}
          disabled={confirmarDesabilitado}
          title="Lançar o valor que falta receber"
          className="mb-1 flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-xs font-black text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)] hover:text-[var(--pp-primary-text)] disabled:cursor-not-allowed disabled:opacity-45 lg:h-7 lg:text-[10px]"
        >
          Valor total · {formatCurrency(restante)}
        </button>

        <div className="grid grid-cols-4 gap-1">
          <div className="col-span-3 grid auto-rows-[44px] grid-cols-3 gap-1 lg:auto-rows-[36px]">
            {TECLAS.map((t) => (
              <TeclaNum key={t} onClick={() => onDigito?.(t)}>{t}</TeclaNum>
            ))}
            <TeclaNum className="col-span-2" onClick={() => onDigito?.("0")}>0</TeclaNum>
            <TeclaNum onClick={() => onDigito?.("00")}>00</TeclaNum>
          </div>
          <div className="grid auto-rows-[44px] grid-rows-4 gap-1 lg:auto-rows-[36px]">
            <button type="button" onClick={onLimpar} className="grid place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]" title="Limpar valor">
              <Eraser size={16} className="lg:h-[13px] lg:w-[13px]" aria-hidden="true" />
            </button>
            <button type="button" onClick={onApagar} className="grid place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]" title="Apagar dígito">
              <Delete size={16} className="lg:h-[13px] lg:w-[13px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onConfirmar}
              disabled={confirmarDesabilitado}
              title="Registrar este valor na forma escolhida"
              className="btn-verde row-span-2 grid place-items-center gap-0.5 rounded-lg text-[11px] font-black text-white transition disabled:cursor-not-allowed disabled:opacity-45 lg:text-[9px]"
            >
              <Check size={16} className="lg:h-[14px] lg:w-[14px]" aria-hidden="true" /> OK
            </button>
          </div>
        </div>
      </div>

      {/* ── Área rolável: recebimentos + ajustes + cupom + saldos ─ */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="border-b border-[var(--pp-border)] px-2.5 py-1.5">
          <h3 className="mb-1 text-[9px] font-black uppercase tracking-[0.14em] text-[var(--pp-text-muted)]">
            Recebimentos {pagamentos.length > 0 && <span className="text-[var(--pp-text-body)]">({pagamentos.length})</span>}
          </h3>
          {pagamentos.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--pp-border)] px-2 py-1.5 text-center text-[9px] font-semibold text-[var(--pp-text-muted)]">
              Escolha a forma, digite o valor e toque em OK. Pode repetir a mesma forma ou combinar várias.
            </p>
          ) : (
            <ul className="space-y-1">
              {pagamentos.map((p) => (
                <li key={p.id} className="flex items-center gap-1.5 rounded-lg border border-[var(--pp-border)] bg-white px-1.5 py-1">
                  <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-[var(--pp-text)]">
                    {rotuloFormaCurto(p.forma)}
                    {p.pontos && p.pontosQtd > 0 && (
                      <span className="ml-1 font-semibold text-[var(--pp-text-muted)]">· {p.pontosQtd} pts</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[10px] font-black tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
                  <button
                    type="button"
                    onClick={() => onRemoverPagamento?.(p.id)}
                    aria-label={`Remover ${p.forma}`}
                    className="grid h-5 w-5 shrink-0 place-items-center rounded border border-[var(--pp-border)] bg-white text-[var(--pp-danger)]"
                  >
                    <X size={10} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {modoLimpo && (descontoManual > 0 || acrescimo > 0 || descontoCupom > 0 || taxaRemovida) && (
          <div className="flex flex-wrap gap-1 border-b border-[var(--pp-border)] px-2.5 py-1.5" data-testid="ajustes-aplicados">
            {descontoManual > 0 && <span className="rounded-md bg-[#FDECEF] px-1.5 py-0.5 text-[10px] font-black text-[#C81E4A]">Desconto −{formatCurrency(descontoManual)}</span>}
            {acrescimo > 0 && <span className="rounded-md bg-[#E6F4EA] px-1.5 py-0.5 text-[10px] font-black text-[#1F7A3D]">Acréscimo +{formatCurrency(acrescimo)}</span>}
            {descontoCupom > 0 && <span className="rounded-md bg-[#E6F4EA] px-1.5 py-0.5 text-[10px] font-black text-[#1F7A3D]">Cupom {cupomAplicado?.codigo || ""} −{formatCurrency(descontoCupom)}</span>}
            {taxaRemovida && <span className="rounded-md bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-black text-[var(--pp-text-body)]">Taxa de serviço removida</span>}
            <span className="text-[10px] text-[var(--pp-text-muted)]">Altere em Funções (<b>*</b>)</span>
          </div>
        )}
        {!modoLimpo && (
        <>
        <div className="space-y-1 border-b border-[var(--pp-border)] px-2.5 py-1.5">
          <div className="grid grid-cols-2 gap-1">
            <label className="min-w-0">
              <span className="mb-0.5 flex h-3.5 items-center gap-0.5 text-[8px] font-black uppercase tracking-wide text-[var(--pp-danger)]">
                <MinusCircle size={9} aria-hidden="true" /> Desconto
              </span>
              <input
                value={descontoTxt === ""
                  ? (descontoManual > 0 ? numeroParaMoeda(descontoManual) : "")
                  : numeroParaMoeda(Number(descontoTxt) / 100)}
                onFocus={() => setDescontoTxt(String(Math.round((descontoManual || 0) * 100)))}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
                  setDescontoTxt(digits);
                  onAlterarDescontoManual?.(Number(digits || 0) / 100);
                }}
                onBlur={() => setDescontoTxt("")}
                placeholder="0,00"
                inputMode="numeric"
                aria-label="Desconto manual"
                className="h-10 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-base font-bold tabular-nums text-[var(--pp-text)] outline-none placeholder:text-[var(--pp-text-muted)] focus:border-[var(--pp-primary)] lg:h-7 lg:text-[10px]"
              />
            </label>
            <label className="min-w-0">
              <span className="mb-0.5 flex h-3.5 items-center gap-0.5 text-[8px] font-black uppercase tracking-wide text-[#1F7A3D]">
                <PlusCircle size={9} aria-hidden="true" /> Acréscimo
              </span>
              <input
                value={acrescimoTxt === ""
                  ? (acrescimo > 0 ? numeroParaMoeda(acrescimo) : "")
                  : numeroParaMoeda(Number(acrescimoTxt) / 100)}
                onFocus={() => setAcrescimoTxt(String(Math.round((acrescimo || 0) * 100)))}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
                  setAcrescimoTxt(digits);
                  onAlterarAcrescimo?.(Number(digits || 0) / 100);
                }}
                onBlur={() => setAcrescimoTxt("")}
                placeholder="0,00"
                inputMode="numeric"
                aria-label="Acréscimo"
                className="h-10 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-base font-bold tabular-nums text-[var(--pp-text)] outline-none placeholder:text-[var(--pp-text-muted)] focus:border-[var(--pp-primary)] lg:h-7 lg:text-[10px]"
              />
            </label>
          </div>
          {mostraTaxa ? (
            <button
              type="button"
              onClick={onToggleTaxaServico}
              aria-pressed={taxaRemovida}
              className={`flex h-10 w-full items-center justify-between gap-1 rounded-lg border px-1.5 text-[11px] font-black transition lg:h-7 lg:text-[9px] ${
                taxaRemovida
                  ? "border-[#F5DFA3] bg-[#FFFBEB] text-[#012E46]"
                  : "border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] hover:border-[var(--pp-primary)]"
              }`}
            >
              <span className="truncate">
                {taxaRemovida
                  ? `Taxa ${taxaPct}% removida`
                  : `Taxa de serviço ${taxaPct}% · ${formatCurrency(subtotal * taxaPct / 100)}`}
              </span>
              <span className="shrink-0 underline decoration-dotted">
                {taxaRemovida ? "Restaurar" : "Remover"}
              </span>
            </button>
          ) : (
            <div className="h-10 lg:h-7" aria-hidden="true" />
          )}
        </div>

        <div className="border-b border-[var(--pp-border)] px-2.5 py-1.5">
          {cupomAplicado ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-[#BFE3CB] bg-[#F2FBF5] px-1.5 py-1">
              <TicketPercent size={12} className="shrink-0 text-[#1F7A3D]" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[10px] font-black uppercase text-[#1F7A3D]">{cupomAplicado.codigo}</span>
              <span className="shrink-0 text-[10px] font-black tabular-nums text-[#1F7A3D]">−{formatCurrency(descontoCupom)}</span>
              <button type="button" onClick={onRemoverCupom} aria-label="Remover cupom" className="grid h-5 w-5 shrink-0 place-items-center rounded border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-danger)]">
                <X size={10} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (codigoCupom.trim()) onAplicarCupom?.(codigoCupom.trim().toUpperCase(), () => setCodigoCupom(""));
              }}
            >
              <input
                value={codigoCupom}
                onChange={(e) => aoDigitarCupom(e.target.value)}
                placeholder="Código do cupom"
                aria-label="Código do cupom"
                autoCapitalize="characters"
                spellCheck={false}
                className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 text-base font-bold uppercase tracking-wide text-[var(--pp-text)] outline-none placeholder:font-semibold placeholder:normal-case placeholder:tracking-normal placeholder:text-[var(--pp-text-muted)] focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)] lg:h-7 lg:text-[10px]"
              />
              <button
                type="submit"
                disabled={!codigoCupom.trim() || cupomProcessando}
                className="h-10 shrink-0 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 text-xs font-black text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)] hover:text-[var(--pp-primary-text)] disabled:opacity-45 lg:h-7 lg:text-[10px]"
              >
                {cupomProcessando ? "…" : "Aplicar"}
              </button>
            </form>
          )}
          {/* Altura reservada — a legenda não empurra o restante do painel */}
          <p
            role="status"
            aria-live="polite"
            className={`mt-1 min-h-[14px] px-0.5 text-[9px] font-bold leading-[14px] ${tomLegenda[cupomLegenda?.tom] || tomLegenda.neutro}`}
          >
            {cupomLegenda?.texto || "\u00a0"}
          </p>
        </div>
        </>
        )}

        {/* Falta/Troco à direita — subtotal, taxa, desconto, acréscimo e recebido ficam na coluna da conta */}
        <div className="space-y-0.5 px-2.5 py-1.5">
          <LinhaSaldo
            label={quitado ? "Restante" : "Falta"}
            valor={formatCurrency(restante)}
            tom={quitado ? "text-[#1F7A3D]" : "text-[var(--pp-danger)]"}
            destaque
          />
          <div className="min-h-[14px]">
            {permiteTroco && troco > 0 && (
              <LinhaSaldo label="Troco" valor={formatCurrency(troco)} tom="text-[var(--pp-primary-text)]" />
            )}
          </div>
          <div className="min-h-[14px]">
            {fidelidadeAtiva && pontosGanhar > 0 && (
              <p className="flex items-center gap-1 pt-0.5 text-[9px] font-bold text-[#1F7A3D]">
                <Gift size={10} className="shrink-0" aria-hidden="true" />
                Cliente ganha {pontosGanhar} {pontosGanhar === 1 ? "ponto" : "pontos"} nesta compra
              </p>
            )}
          </div>
          <div className="min-h-[14px]">
            {mensagemCliente && (
              <p className={`flex items-center gap-1.5 truncate pt-0.5 text-[9px] font-bold ${mensagemCliente.tom || "text-[var(--pp-text-muted)]"}`}>
                <span className="truncate">{mensagemCliente.texto}</span>
                {mensagemCliente.acao === "convenio" && onResolverConvenio && (
                  <button
                    type="button"
                    onClick={onResolverConvenio}
                    className="ml-auto shrink-0 rounded-md border border-current px-1.5 py-0.5 text-[9px] font-black"
                  >
                    Cadastrar/vincular
                  </button>
                )}
              </p>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}

function TeclaNum({ children, onClick, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`grid place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-base font-black text-[var(--pp-text)] transition hover:border-[var(--pp-primary)] hover:bg-[var(--pp-surface)] active:bg-[var(--pp-bg)] lg:text-sm ${className}`}
    >
      {children}
    </button>
  );
}

function LinhaSaldo({ label, valor, tom = "text-[var(--pp-text)]", destaque }) {
  return (
    <div className="flex h-4 items-center justify-between gap-2">
      <span className="shrink-0 text-[9px] font-semibold text-[var(--pp-text-muted)]">{label}</span>
      <span className={`min-w-0 truncate text-right font-black tabular-nums ${tom} ${destaque ? "text-[13px]" : "text-[10px]"}`}>{valor}</span>
    </div>
  );
}
