import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { numeroParaMoeda, formatCurrency } from "./pdvHelpers";

//  Sangria e suprimento (F11) — mockup da sangria do usuário, 05/12/2026.
//  Sangria retira dinheiro da gaveta (limitada ao que há nela); suprimento
//  reforça (sem limite). Os dois gravam no caixa aberto, entram no esperado
//  em dinheiro (resumoDoCaixa), pedem o PIN quando a loja exige e imprimem
//  comprovante em 2 vias — ver CashierPdv.jsx (autorizacaoPendente).
// ════════════════════════════════════════════════════════════════════════

const OUTRO = "Outro (descrever)";

const TIPOS = {
  sangria: {
    nome: "Sangria", titulo: "Sangria de caixa", rotuloValor: "Valor a retirar em dinheiro", hoje: "Sangrias de hoje", nesta: "Esta sangria", sinal: "–",
    motivos: ["Recolhimento para o cofre", "Pagamento a fornecedor", "Depósito bancário", OUTRO],
    exemplo: "Ex.: entregue ao gerente Paulo",
  },
  suprimento: {
    nome: "Suprimento", titulo: "Suprimento de caixa", rotuloValor: "Valor a colocar em dinheiro", hoje: "Suprimentos de hoje", nesta: "Este suprimento", sinal: "+",
    motivos: ["Reforço de troco", "Dinheiro trazido do cofre", "Aporte do proprietário", OUTRO],
    exemplo: "Ex.: notas de 2 e de 5 para troco",
  },
};

const VALORES_RAPIDOS = [100, 200, 500];

export default function PdvSangria({
  exigePin = true, // parâmetro "Exigir PIN de supervisor" (migration 357)
  caixaNumero = "",
  operadorNome = "",
  dinheiroNaGaveta = 0,
  fundoCaixa = 0,
  sangriasHojeQtd = 0,
  sangriasHojeTotal = 0,
  sangriasHojeUltimaHora = "",
  suprimentosHojeQtd = 0,
  suprimentosHojeTotal = 0,
  suprimentosHojeUltimaHora = "",
  processando = false,
  onConfirmar,
  onFechar,
}) {
  const [tipo, setTipo] = useState("sangria");
  const t = TIPOS[tipo];
  const ehSangria = tipo === "sangria";
  const [digitos, setDigitos] = useState("");
  const [motivo, setMotivo] = useState(TIPOS.sangria.motivos[0]);
  const [motivoCustom, setMotivoCustom] = useState("");
  const [observacao, setObservacao] = useState("");
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select?.(); }, []);

  const valor = Number(digitos || 0) / 100;
  const motivoFinal = motivo === OUTRO ? motivoCustom.trim() : motivo;
  const faltaMotivo = motivoFinal.length < 3;
  const passouGaveta = ehSangria && valor > dinheiroNaGaveta + 0.0001;
  const pode = valor > 0 && !passouGaveta && !faltaMotivo;
  const ficaNaGaveta = Math.max(0, Math.round((dinheiroNaGaveta + (ehSangria ? -valor : valor)) * 100) / 100);
  const hoje = ehSangria
    ? { qtd: sangriasHojeQtd, total: sangriasHojeTotal, hora: sangriasHojeUltimaHora }
    : { qtd: suprimentosHojeQtd, total: suprimentosHojeTotal, hora: suprimentosHojeUltimaHora };

  // Trocar de tipo zera o que foi preenchido: o valor de uma sangria não vira suprimento por engano.
  function trocarTipo(novo) {
    if (novo === tipo) return;
    setTipo(novo);
    setDigitos("");
    setMotivo(TIPOS[novo].motivos[0]);
    setMotivoCustom("");
    setObservacao("");
    inputRef.current?.focus();
  }

  function aplicarValorRapido(v) {
    setDigitos(String(Math.round(v * 100)));
  }
  function deixarSoFundo() {
    const retirar = Math.max(0, Math.round((dinheiroNaGaveta - fundoCaixa) * 100) / 100);
    setDigitos(String(Math.round(retirar * 100)));
  }

  function confirmar(e) {
    e?.preventDefault();
    if (!pode || processando) return;
    onConfirmar?.(valor, motivoFinal, observacao.trim(), tipo);
  }

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}
    >
      <form
        onSubmit={confirmar}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sangria-titulo"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[var(--pp-border)] bg-white p-5 shadow-2xl sm:p-6"
        data-testid="modal-sangria"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 id="sangria-titulo" className="text-2xl font-semibold uppercase tracking-tight text-[var(--pp-text)]">{t.titulo}</h2>
            <kbd className="rounded-md bg-[var(--pp-primary-text)] px-2 py-0.5 text-[11px] font-semibold text-white">F11</kbd>
          </div>
          <p className="pt-1 text-sm font-semibold text-[var(--pp-text-muted)]">
            {[caixaNumero ? `Caixa ${caixaNumero}` : null, operadorNome ? `Operador ${operadorNome}` : null].filter(Boolean).join(" · ")}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[var(--pp-bg)] p-1" role="group" aria-label="Tipo de movimento">
          {Object.entries(TIPOS).map(([id, opcao]) => (
            <button key={id} type="button" aria-pressed={tipo === id} onClick={() => trocarTipo(id)} data-testid={`movimento-${id}`}
              className={`min-h-11 rounded-lg text-sm font-semibold ${tipo === id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)]"}`}>
              {opcao.nome}
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl bg-[var(--pp-bg)] px-3 py-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Forma</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[var(--pp-text)]"><Lock size={14} aria-hidden="true" /> Dinheiro</p>
            <p className="text-xs text-[var(--pp-text-muted)]">fixo, não pode alterar</p>
          </div>
          <div className="rounded-xl bg-[var(--pp-bg)] px-3 py-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Dinheiro na gaveta agora</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(dinheiroNaGaveta)}</p>
            <p className="text-xs text-[var(--pp-text-muted)]">fundo + vendas + suprimentos – sangrias</p>
          </div>
          <div className="rounded-xl bg-[var(--pp-bg)] px-3 py-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{t.hoje}</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-[var(--pp-text)]">{hoje.qtd} · {formatCurrency(hoje.total)}</p>
            <p className="text-xs text-[var(--pp-text-muted)]">{hoje.hora ? `${ehSangria ? "última" : "último"} às ${hoje.hora}` : ehSangria ? "nenhuma ainda" : "nenhum ainda"}</p>
          </div>
        </div>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
            {t.rotuloValor}
          </span>
          <div className="flex items-start gap-2">
            <div className="flex-1 rounded-xl border-2 border-[var(--pp-primary-text)] px-3 py-2">
              <input
                ref={inputRef}
                value={digitos === "" ? "" : numeroParaMoeda(valor)}
                onChange={(e) => setDigitos(e.target.value.replace(/\D/g, "").slice(0, 9))}
                inputMode="numeric"
                placeholder="0,00"
                aria-label={t.rotuloValor}
                data-testid="sangria-valor"
                className="w-full bg-transparent text-2xl font-semibold tabular-nums text-[var(--pp-text)] outline-none"
              />
            </div>
            <div className="grid w-40 shrink-0 grid-cols-2 gap-2">
              {VALORES_RAPIDOS.map((v) => (
                <button key={v} type="button" onClick={() => aplicarValorRapido(v)} className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white text-sm font-semibold text-[var(--pp-text-body)]">
                  R$ {v}
                </button>
              ))}
              {ehSangria && (
                <button type="button" onClick={deixarSoFundo} data-testid="sangria-so-fundo" className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white px-1 text-xs font-semibold leading-tight text-[var(--pp-text-body)]">
                  Deixar só o fundo
                </button>
              )}
            </div>
          </div>
        </label>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
            Motivo (obrigatório, sai no relatório do caixa)
          </span>
          <div className="flex flex-wrap gap-2">
            {t.motivos.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMotivo(m)}
                className={`min-h-10 rounded-full border px-3 text-sm font-semibold transition ${motivo === m ? "border-[var(--pp-primary-text)] text-[var(--pp-primary-text)]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}
              >
                {m}
              </button>
            ))}
          </div>
          {motivo === OUTRO && (
            <input
              value={motivoCustom}
              onChange={(e) => setMotivoCustom(e.target.value.slice(0, 120))}
              placeholder="Descreva o motivo"
              autoComplete="off"
              aria-label="Descreva o motivo"
              className="mt-2 min-h-11 w-full rounded-xl border border-[var(--pp-border)] px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary-text)]"
            />
          )}
        </label>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
            Observação (opcional)
          </span>
          <input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value.slice(0, 160))}
            placeholder={t.exemplo}
            autoComplete="off"
            aria-label="Observação (opcional)"
            className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary-text)]"
          />
        </label>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2.5">
          <Lock size={16} className="mt-0.5 shrink-0 text-[#8A5200]" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#8A5200]">
            {ehSangria ? "Não é possível retirar mais do que há na gaveta. " : "O suprimento soma no dinheiro esperado do fechamento. "}{t.nome} {exigePin ? <>pede a <b>senha do supervisor</b> e </> : ""}imprime o comprovante em 2 vias para assinatura.
          </p>
        </div>

        {passouGaveta && (
          <p role="alert" className="mt-2 text-xs font-semibold text-[var(--pp-danger)]">
            Valor maior do que o dinheiro na gaveta ({formatCurrency(dinheiroNaGaveta)}).
          </p>
        )}

        <div className="mt-4 space-y-1.5 border-t border-dashed border-[var(--pp-border)] pt-3 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-[var(--pp-text-body)]">Dinheiro na gaveta</span>
            <span className="font-semibold text-[var(--pp-text-body)]">{formatCurrency(dinheiroNaGaveta)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--pp-text-body)]">{t.nesta}</span>
            <span className="font-semibold text-[var(--pp-laranja)]">{valor > 0 ? `${t.sinal} ${formatCurrency(valor)}` : "—"}</span>
          </div>
          <div className="flex items-end justify-between border-t border-dashed border-[var(--pp-border)] pt-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text)]">Fica na gaveta</span>
            <span className="text-2xl font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(ficaNaGaveta)}</span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={onFechar} className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
            Cancelar <kbd className="rounded bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold">Esc</kbd>
          </button>
          <button
            type="submit"
            disabled={!pode || processando}
            data-testid="sangria-confirmar"
            style={{ backgroundColor: "#F38525" }}
            className="flex min-h-11 flex-wrap items-center justify-center gap-x-2 rounded-2xl text-sm font-semibold text-[#012E46] disabled:opacity-50"
          >
            {processando ? "Confirmando…" : `Confirmar ${t.nome.toLowerCase()}`} <kbd className="rounded bg-black/10 px-1.5 py-0.5 text-[10px] font-semibold">Enter</kbd>
          </button>
        </div>
      </form>
    </div>
  );
}
