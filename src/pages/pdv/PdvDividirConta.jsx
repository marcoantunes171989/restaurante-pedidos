import { useMemo, useState } from "react";
import { ClipboardList, Coins, Minus, Percent, Plus, Users, UtensilsCrossed, X } from "lucide-react";
import { cotaPorPessoa, formatCurrency, numeroParaMoeda } from "./pdvHelpers";

const MODOS_BASE = [
  { id: "pessoas", label: "Por pessoa", Icon: Users },
  { id: "percentual", label: "Percentual", Icon: Percent },
  { id: "produtos", label: "Por produto", Icon: UtensilsCrossed },
  { id: "valorInformado", label: "Valor informado", Icon: Coins },
];
const MODO_COMANDA = { id: "comanda", label: "Por comanda", Icon: ClipboardList };

const PERCENTUAIS = [10, 20, 25, 50, 75, 100];

/**
 * Calculadora de divisão da conta — resolve as três formas que aparecem no
 * balcão: rachar por pessoa, cobrar um percentual e dividir produto a produto
 * (a garrafa de 1L entre 3, o rodízio inteiro entre 2…). O resultado vira o
 * valor do teclado, que pode então ser recebido em qualquer forma.
 * `progresso` ({ pessoas, cotasPagas }): o que já foi combinado/recebido da
 * divisão por pessoa nesta visita ao caixa (guardado por conta em
 * CashierPdv) — reabrir o modal pra receber a próxima pessoa já parte do
 * total de pessoas combinado, em vez de perguntar tudo de novo do zero.
 */
export default function ModalDividirConta({ total = 0, restante = 0, itens = [], comandas = [], progresso = null, onAplicar, onFechar }) {
  const [modo, setModo] = useState("pessoas");
  const [pessoas, setPessoas] = useState(progresso?.pessoas || 2);
  const [cotas, setCotas] = useState(1);
  const [percentual, setPercentual] = useState(50);
  const [divisores, setDivisores] = useState({});
  const [divisorPersonalizado, setDivisorPersonalizado] = useState(null); // key do item com "Outro" aberto
  // Modo 4 (valor informado): quantas pessoas no total, quanto a 1ª declara, e qual das
  // duas partes ("declarante" ou "demais") é o valor a receber agora.
  const [pessoasValorInformado, setPessoasValorInformado] = useState(2);
  const [valorDeclaradoTxt, setValorDeclaradoTxt] = useState("");
  const [receberDe, setReceberDe] = useState("declarante");
  // Modo 7 (por comanda): quais comandas desta conta entram nesta cobrança.
  const [comandasSel, setComandasSel] = useState(() => new Set());

  // Cota arredondada para cima: a última pessoa paga o que falta e a conta não sobra com centavos em aberto.
  const porPessoa = cotaPorPessoa(total, pessoas);
  const valorPessoas = Math.min(Math.round(porPessoa * 100) * Math.min(cotas, pessoas), Math.round(total * 100)) / 100;
  const valorPercentual = (total * percentual) / 100;

  const valorProdutos = useMemo(
    () => itens.reduce((soma, it) => {
      const d = divisores[it.key];
      if (!d) return soma;
      return soma + (it.total || 0) / d;
    }, 0),
    [itens, divisores],
  );

  const valorDeclarado = Math.min(Number(valorDeclaradoTxt || 0) / 100, total);
  const demais = Math.max(0, pessoasValorInformado - 1);
  const saldoApósDeclarante = Math.max(0, total - valorDeclarado);
  const cotaDosDemais = demais > 0 ? cotaPorPessoa(saldoApósDeclarante, demais) : 0;
  const valorValorInformado = receberDe === "declarante" ? valorDeclarado : cotaDosDemais;

  const valorComanda = useMemo(
    () => comandas.filter((c) => comandasSel.has(c.comanda)).reduce((soma, c) => soma + (Number(c.total) || 0), 0),
    [comandas, comandasSel],
  );

  const valor = modo === "pessoas" ? valorPessoas
    : modo === "percentual" ? valorPercentual
      : modo === "produtos" ? valorProdutos
        : modo === "valorInformado" ? valorValorInformado
          : valorComanda;
  const excede = valor > restante + 0.001;
  const MODOS = comandas.length > 1 ? [...MODOS_BASE, MODO_COMANDA] : MODOS_BASE;

  return (
    <div className="fixed inset-0 z-[118] flex items-end justify-center bg-black/45 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Dividir a conta"
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] shadow-2xl sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--pp-text)]">Dividir a conta</h2>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">
              Total {formatCurrency(total)} · falta {formatCurrency(restante)}
            </p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]">
            <X size={16} />
          </button>
        </div>

        <div className="shrink-0 px-4 pt-3">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] p-0.5 sm:grid-cols-3">
            {MODOS.map(({ id, label, Icon }) => {
              const on = modo === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setModo(id)}
                  aria-pressed={on}
                  className={`flex h-9 items-center justify-center gap-1 rounded-md px-1 text-[11px] font-semibold transition ${
                    on ? "btn-laranja text-[#012E46]" : "text-[var(--pp-text-body)] hover:bg-[var(--pp-surface)]"
                  }`}
                >
                  <Icon size={13} aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {modo === "pessoas" && (
            <div className="space-y-3">
              <Stepper
                rotulo="Quantas pessoas dividem a conta"
                valor={pessoas}
                min={1}
                max={30}
                onChange={(n) => {
                  setPessoas(n);
                  setCotas((c) => Math.min(c, n));
                }}
              />
              <Stepper rotulo="Quantas cotas receber agora" valor={cotas} min={1} max={pessoas} onChange={setCotas} />
              <p className="rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-[11px] font-semibold text-[var(--pp-text-body)]">
                {formatCurrency(porPessoa)} por pessoa · {cotas} de {pessoas} {cotas === 1 ? "cota" : "cotas"}
              </p>
              {progresso?.cotasPagas > 0 && (
                <p className="rounded-lg border border-[var(--pp-primary)]/30 bg-[var(--pp-primary-soft)] px-3 py-2 text-[11px] font-semibold text-[var(--pp-primary-text)]">
                  Já recebidas {progresso.cotasPagas} de {pessoas} {progresso.cotasPagas === 1 ? "cota" : "cotas"} nesta conta — falta{progresso.cotasPagas === pessoas - 1 ? "" : "m"} {pessoas - progresso.cotasPagas}.
                </p>
              )}
            </div>
          )}

          {modo === "percentual" && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-1.5">
                {PERCENTUAIS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPercentual(p)}
                    aria-pressed={percentual === p}
                    className={`h-10 rounded-lg border text-[12px] font-semibold transition ${
                      percentual === p
                        ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]"
                        : "border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] hover:border-[var(--pp-primary)]"
                    }`}
                  >
                    {p}%
                  </button>
                ))}
              </div>
              <Stepper rotulo="Percentual da conta" valor={percentual} min={1} max={100} passo={5} sufixo="%" onChange={setPercentual} />
            </div>
          )}

          {modo === "produtos" && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">
                Escolha em quantas pessoas cada produto será dividido. Os produtos marcados somam no valor final.
              </p>
              {itens.length === 0 && (
                <p className="rounded-lg border border-dashed border-[var(--pp-border)] px-3 py-4 text-center text-[11px] text-[var(--pp-text-muted)]">
                  Nenhum produto lançado nesta conta.
                </p>
              )}
              {itens.map((it) => {
                const d = divisores[it.key] || 0;
                return (
                  <div key={it.key} className={`rounded-lg border px-2.5 py-2 transition ${
                    d ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : "border-[var(--pp-border)] bg-[var(--pp-bg)]"
                  }`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 truncate text-[12px] font-bold text-[var(--pp-text)]">
                        {it.quantity}x {it.name}
                      </p>
                      <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">
                        {formatCurrency(it.total)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">Dividir por</span>
                      {[0, 2, 3, 4, 5, 1].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => { setDivisores((cur) => ({ ...cur, [it.key]: n })); setDivisorPersonalizado((p) => (p === it.key ? null : p)); }}
                          aria-pressed={d === n && divisorPersonalizado !== it.key}
                          className={`h-7 min-w-8 rounded-md border px-1.5 text-[10px] font-semibold transition ${
                            d === n && divisorPersonalizado !== it.key
                              ? "border-[var(--pp-primary)] bg-[var(--pp-surface)] text-[var(--pp-primary-text)]"
                              : "border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-muted)] hover:border-[var(--pp-primary)]"
                          }`}
                        >
                          {n === 0 ? "—" : n === 1 ? "Todo" : n}
                        </button>
                      ))}
                      <button
                        type="button"
                        data-testid={`dividir-outro-${it.key}`}
                        onClick={() => setDivisorPersonalizado((p) => (p === it.key ? null : it.key))}
                        aria-pressed={divisorPersonalizado === it.key}
                        className={`h-7 min-w-8 rounded-md border px-1.5 text-[10px] font-semibold transition ${
                          divisorPersonalizado === it.key
                            ? "border-[var(--pp-primary)] bg-[var(--pp-surface)] text-[var(--pp-primary-text)]"
                            : "border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-muted)] hover:border-[var(--pp-primary)]"
                        }`}
                      >
                        Outro
                      </button>
                      {divisorPersonalizado === it.key && (
                        <input
                          type="number"
                          inputMode="numeric"
                          min={2}
                          max={99}
                          autoFocus
                          placeholder="Ex.: 8"
                          data-testid={`dividir-outro-input-${it.key}`}
                          aria-label={`Dividir ${it.name} entre quantas pessoas`}
                          onChange={(e) => {
                            const n = Math.max(2, Math.min(99, Number(e.target.value) || 0));
                            setDivisores((cur) => ({ ...cur, [it.key]: n > 1 ? n : 0 }));
                          }}
                          className="h-7 w-16 rounded-md border border-[var(--pp-primary)] bg-[var(--pp-surface)] px-1.5 text-[11px] font-semibold text-[var(--pp-text)] outline-none"
                        />
                      )}
                      {d > 1 && (
                        <span className="ml-auto text-[10px] font-semibold tabular-nums text-[var(--pp-primary-text)]">
                          {formatCurrency(it.total / d)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {modo === "valorInformado" && (
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">
                Uma pessoa declara quanto vai pagar; o restante é dividido igualmente entre as demais.
              </p>
              <Stepper
                rotulo="Quantas pessoas no total"
                valor={pessoasValorInformado}
                min={2}
                max={30}
                onChange={setPessoasValorInformado}
              />
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-[var(--pp-text-body)]">Valor que a 1ª pessoa vai pagar</span>
                <input
                  value={valorDeclaradoTxt === "" ? "" : numeroParaMoeda(valorDeclarado)}
                  onChange={(e) => setValorDeclaradoTxt(e.target.value.replace(/\D/g, "").slice(0, 9))}
                  inputMode="numeric"
                  placeholder="0,00"
                  aria-label="Valor que a 1ª pessoa vai pagar"
                  className="h-11 w-full rounded-lg border-2 border-[#012E46] px-3 text-right text-lg font-semibold tabular-nums text-[var(--pp-text)] outline-none"
                />
              </label>
              <p className="rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-[11px] font-semibold text-[var(--pp-text-body)]">
                {demais > 0
                  ? `As outras ${demais} pessoa${demais === 1 ? " paga" : "s pagam"} ${formatCurrency(cotaDosDemais)} cada.`
                  : "Informe ao menos 2 pessoas para ratear o restante."}
              </p>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] p-0.5">
                {[["declarante", "Receber da 1ª pessoa"], ["demais", "Receber de um dos demais"]].map(([id, rotulo]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setReceberDe(id)}
                    aria-pressed={receberDe === id}
                    disabled={id === "demais" && demais <= 0}
                    className={`h-9 rounded-md px-1 text-[10px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      receberDe === id ? "border border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]" : "text-[var(--pp-text-body)] hover:bg-[var(--pp-surface)]"
                    }`}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
            </div>
          )}

          {modo === "comanda" && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">
                Marque as comandas desta conta que entram nesta cobrança.
              </p>
              {comandas.map((c) => {
                const marcada = comandasSel.has(c.comanda);
                return (
                  <button
                    key={c.comanda}
                    type="button"
                    onClick={() => setComandasSel((cur) => {
                      const novo = new Set(cur);
                      if (novo.has(c.comanda)) novo.delete(c.comanda); else novo.add(c.comanda);
                      return novo;
                    })}
                    aria-pressed={marcada}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
                      marcada ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : "border-[var(--pp-border)] bg-[var(--pp-bg)]"
                    }`}
                  >
                    <span className="truncate text-[12px] font-bold text-[var(--pp-text)]">{c.comanda}</span>
                    <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(c.total)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-[var(--pp-border)] px-4 py-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">Valor a receber</span>
            <span className="text-lg font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(valor)}</span>
          </div>
          {excede && (
            <p className="rounded-lg border border-[#F5DFA3] bg-[#FFFBEB] px-2.5 py-1.5 text-[10px] font-semibold text-[#012E46]">
              O valor passa do que falta receber. Será lançado {formatCurrency(restante)}.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onFechar} className="h-10 rounded-lg border border-[var(--pp-border)] text-[12px] font-semibold text-[var(--pp-text-body)]">
              Cancelar
            </button>
            <button
              type="button"
              disabled={!(valor > 0)}
              onClick={() => onAplicar?.(Math.min(valor, restante), modo === "pessoas" ? { pessoas, cotas } : null)}
              className="btn-laranja h-10 rounded-lg text-[12px] font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Usar este valor
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stepper({ rotulo, valor, min = 1, max = 99, passo = 1, sufixo = "", onChange }) {
  const ajustar = (delta) => onChange?.(Math.min(max, Math.max(min, valor + delta)));
  return (
    <div>
      <p className="mb-1 text-[11px] font-bold text-[var(--pp-text-body)]">{rotulo}</p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => ajustar(-passo)}
          disabled={valor <= min}
          aria-label="Diminuir"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] disabled:opacity-40"
        >
          <Minus size={15} />
        </button>
        <span className="flex h-10 min-w-0 flex-1 items-center justify-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[15px] font-semibold tabular-nums text-[var(--pp-text)]">
          {valor}{sufixo}
        </span>
        <button
          type="button"
          onClick={() => ajustar(passo)}
          disabled={valor >= max}
          aria-label="Aumentar"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] disabled:opacity-40"
        >
          <Plus size={15} />
        </button>
      </div>
    </div>
  );
}
