import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { numeroParaMoeda, formatCurrency } from "./pdvHelpers";
import { emCentavos, limiteEmReais, textoDoLimite } from "../../lib/parametrosCaixa";

// ════════════════════════════════════════════════════════════════════════
//  Desconto (F5) — mockup do usuário, 04/12/2026. "Aplicar sobre" tem 3
//  opções (Conta/Item/Parte) mas o sistema hoje só guarda UM desconto por
//  conta inteira — nada por item nem por parte da divisão. Por decisão
//  explícita (nesta tarefa): a tela já mostra os 3 botões, mas só "Conta"
//  aplica de verdade; Item/Parte ficam visíveis e escolhíveis, avisando que
//  ainda não têm efeito, até existir a lógica de cálculo/fiscal certa para
//  cada um (reduzir só uma linha, ou só a parte de um pagamento dividido).
// ════════════════════════════════════════════════════════════════════════

const MOTIVOS = [
  "Item com demora na entrega",
  "Reclamação do cliente",
  "Erro no pedido",
  "Cortesia da casa",
  "Cliente fidelizado",
  "Outro (digitar motivo)",
];

const VALORES_RAPIDOS = [2, 5, 10, 20];

// textoDoLimite já devolve "até X% da compra" quando a empresa não configurou limite
// (só nesse caso) — sem este guard, "até {textoDoLimite(...)}" duplicava o "até".
function textoLimiteComAte(limite) {
  const t = textoDoLimite(limite);
  return t.startsWith("até") ? t : `até ${t}`;
}
const PERCENTUAIS_RAPIDOS = [5, 10, 15, 20];

export default function PdvDesconto({
  mesa = "",
  pedidoRef = "",
  itens = [],
  subtotal = 0,
  taxaValor = 0,
  acrescimo = 0,
  descontoAtual = 0,
  motivoAtual = "",
  limite = null,
  cupom = null,
  totalAntes = 0,
  processando = false,
  onAplicar,
  onRemover,
  onFechar,
  onPedirAutorizacaoSupervisor,
}) {
  const [aplicarSobre, setAplicarSobre] = useState("conta");
  const [tipo, setTipo] = useState("valor");
  const [itemSelecionado, setItemSelecionado] = useState(itens[0]?.key || "");
  const [digitos, setDigitos] = useState(descontoAtual > 0 ? String(Math.round(descontoAtual * 100)) : "");
  const [motivo, setMotivo] = useState(MOTIVOS.includes(motivoAtual) ? motivoAtual : motivoAtual ? "Outro (digitar motivo)" : "");
  const [motivoCustom, setMotivoCustom] = useState(MOTIVOS.includes(motivoAtual) ? "" : motivoAtual);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select?.(); }, [tipo]);

  const ehConta = aplicarSobre === "conta";
  const digitado = Number(digitos || 0) / 100;
  const valor = tipo === "percentual" ? Math.floor((emCentavos(subtotal) * Math.round(digitado * 100)) / 10000) / 100 : digitado;
  const maximo = limiteEmReais(limite, subtotal);
  const passouLimite = valor > maximo + 0.0001;
  const motivoFinal = motivo === "Outro (digitar motivo)" ? motivoCustom.trim() : motivo;
  const faltaMotivo = motivoFinal.length < 3;
  const pode = ehConta && valor > 0 && !passouLimite && !faltaMotivo;

  const novoTotalSel = ehConta ? Math.max(0, emCentavos(subtotal) + emCentavos(taxaValor) + emCentavos(acrescimo) - emCentavos(valor)) / 100 : null;
  const novoDescontoCupom = ehConta && cupom ? Math.min(Number(cupom.desconto) || 0, novoTotalSel) : Number(cupom?.desconto) || 0;
  const novoTotal = ehConta ? Math.max(0, emCentavos(novoTotalSel) - emCentavos(novoDescontoCupom)) / 100 : totalAntes;

  function aplicarValorRapido(v) {
    setDigitos(tipo === "percentual" ? String(Math.round(v * 100)) : String(Math.round(v * 100)));
  }

  function confirmar(e) {
    e?.preventDefault();
    if (!pode || processando) return;
    onAplicar?.(valor, motivoFinal);
  }

  const item = itens.find((it) => it.key === itemSelecionado) || itens[0] || null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}
    >
      <form
        onSubmit={confirmar}
        role="dialog"
        aria-modal="true"
        aria-labelledby="desconto-titulo"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-2xl"
        data-testid="modal-desconto"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 id="desconto-titulo" className="text-base font-semibold text-[var(--pp-text)]">Desconto</h2>
            <kbd className="rounded-md bg-[var(--pp-primary-text)] px-2 py-0.5 text-[11px] font-semibold text-white">F5</kbd>
          </div>
          {(mesa || pedidoRef) && (
            <p className="pt-1 text-sm font-semibold text-[var(--pp-text-muted)]">
              {[mesa, pedidoRef ? `Pedido #${pedidoRef}` : null].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">Aplicar sobre</p>
            <div className="grid grid-cols-3 gap-2">
              {[["conta", "Conta"], ["item", "Item"], ["parte", "Parte"]].map(([v, rotulo]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAplicarSobre(v)}
                  className={`min-h-11 rounded-xl border text-sm font-semibold transition ${aplicarSobre === v ? "border-[var(--pp-primary-text)] bg-[var(--pp-primary-text)] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">Tipo</p>
            <div className="grid grid-cols-2 gap-2">
              {[["percentual", "Percentual %"], ["valor", "Valor R$"]].map(([v, rotulo]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => { setTipo(v); setDigitos(""); }}
                  className={`min-h-11 rounded-xl border text-sm font-semibold transition ${tipo === v ? "border-[var(--pp-primary-text)] bg-[var(--pp-primary-text)] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </div>
        </div>

        {aplicarSobre === "item" && (
          <div className="mt-4">
            {itens.length > 1 && (
              <select
                value={itemSelecionado}
                onChange={(e) => setItemSelecionado(e.target.value)}
                aria-label="Trocar item selecionado"
                className="mb-2 min-h-10 w-full rounded-lg border border-[var(--pp-border)] bg-white px-2 text-xs font-semibold text-[var(--pp-text-body)] outline-none"
              >
                {itens.map((it) => <option key={it.key} value={it.key}>{it.name}</option>)}
              </select>
            )}
            <div className="flex items-center justify-between rounded-xl bg-[var(--pp-bg)] px-3 py-3">
              <span className="text-sm text-[var(--pp-text-body)]">
                Item selecionado: <b className="text-[var(--pp-text)]">{item ? item.name : "Nenhum item na conta"}</b>
              </span>
              {item && <span className="text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency((Number(item.price) || 0) * (Number(item.quantity) || 1))}</span>}
            </div>
          </div>
        )}
        {aplicarSobre === "parte" && (
          <p className="mt-4 rounded-xl bg-[var(--pp-bg)] px-3 py-3 text-sm font-semibold text-[var(--pp-text-body)]">
            Parte selecionada: — (divida a conta em "Dividir conta" · F8 primeiro)
          </p>
        )}
        {aplicarSobre !== "conta" && (
          <p className="mt-2 text-xs font-semibold text-[var(--pp-text-muted)]">
            Desconto por {aplicarSobre === "item" ? "item" : "parte"} ainda não está disponível — use "Conta" para aplicar de verdade.
          </p>
        )}

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">
            Valor do desconto
          </span>
          <div className="flex items-stretch gap-2">
            <div className="flex-1 rounded-xl border-2 border-[var(--pp-primary-text)] px-3 py-2">
              <input
                ref={inputRef}
                value={digitos === "" ? "" : (tipo === "percentual" ? digitado.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : numeroParaMoeda(digitado))}
                onChange={(e) => setDigitos(e.target.value.replace(/\D/g, "").slice(0, tipo === "percentual" ? 4 : 9))}
                inputMode="numeric"
                placeholder={tipo === "percentual" ? "0" : "0,00"}
                aria-label={`Valor do desconto${tipo === "percentual" ? " em percentual" : ""}`}
                data-testid="desconto-valor"
                className="w-full bg-transparent text-xl font-semibold tabular-nums text-[var(--pp-text)] outline-none"
              />
            </div>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {(tipo === "percentual" ? PERCENTUAIS_RAPIDOS : VALORES_RAPIDOS).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => aplicarValorRapido(v)}
                className="min-h-9 rounded-full border border-[var(--pp-border)] bg-white text-sm font-bold text-[var(--pp-text-body)]"
              >
                {tipo === "percentual" ? `${v}%` : `R$ ${v}`}
              </button>
            ))}
          </div>
        </label>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">
            Motivo (obrigatório, sai no relatório)
          </span>
          <select
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            data-testid="desconto-motivo"
            className="min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary-text)]"
          >
            <option value="" disabled>Selecione o motivo…</option>
            {MOTIVOS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          {motivo === "Outro (digitar motivo)" && (
            <input
              value={motivoCustom}
              onChange={(e) => setMotivoCustom(e.target.value.slice(0, 120))}
              placeholder="Descreva o motivo"
              autoComplete="off"
              className="mt-2 min-h-11 w-full rounded-xl border border-[var(--pp-border)] px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary-text)]"
            />
          )}
        </label>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2.5">
          <Lock size={16} className="mt-0.5 shrink-0 text-[#8A5200]" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#8A5200]">
            Seu limite como operador: <b>{textoLimiteComAte(limite)}</b>. Acima disso, o sistema pede a senha do supervisor.
          </p>
        </div>

        {passouLimite && typeof onPedirAutorizacaoSupervisor === "function" && (
          <button
            type="button"
            data-testid="desconto-pedir-autorizacao"
            onClick={() => onPedirAutorizacaoSupervisor(valor, motivoFinal)}
            className="mt-2 w-full rounded-xl border border-[var(--pp-primary-text)]/30 bg-[var(--pp-primary-text)]/5 px-3 py-2 text-xs font-semibold text-[var(--pp-primary-text)]"
          >
            Acima do limite — pedir autorização do supervisor (PIN)
          </button>
        )}

        <div className="mt-4 space-y-1.5 border-t border-dashed border-[var(--pp-border)] pt-3 text-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">Descontos já na conta</p>
          {cupom && (
            <div className="flex items-center justify-between">
              <span className="text-[var(--pp-text-body)]">Cupom {cupom.codigo}</span>
              <span className="font-bold text-[var(--pp-text-body)]">– {formatCurrency(Number(cupom.desconto) || 0)}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-[var(--pp-text-body)]">Este desconto</span>
            <span className="font-semibold text-[var(--pp-laranja)]">{valor > 0 ? `– ${formatCurrency(valor)}` : "—"}</span>
          </div>
          <div className="flex items-end justify-between pt-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
              Novo total <span className="font-semibold normal-case">(antes {formatCurrency(totalAntes)} · cupom e taxa recalculados)</span>
            </span>
            <span className="text-2xl font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(novoTotal)}</span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onFechar} className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
            Cancelar <kbd className="rounded bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold">Esc</kbd>
          </button>
          <button
            type="submit"
            disabled={!pode || processando}
            data-testid="desconto-confirmar"
            style={{ backgroundColor: "#F38525" }}
            className="flex min-h-11 items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-[#012E46] disabled:opacity-50"
          >
            {processando ? "Aplicando…" : "Aplicar desconto"} <kbd className="rounded bg-black/10 px-1.5 py-0.5 text-[10px] font-semibold">Enter</kbd>
          </button>
        </div>
        {descontoAtual > 0 && onRemover && (
          <button type="button" onClick={onRemover} className="mt-3 w-full text-center text-xs font-bold text-[var(--pp-danger)] underline">
            Remover desconto atual
          </button>
        )}
      </form>
    </div>
  );
}
