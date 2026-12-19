// Pacotes externos
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Minus,
  Plus,
  X,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import {
  itensDaSelecao,
  rotuloFracao,
  valorDaSelecao,
} from "../../lib/contaParcial";
import { novaIdempotencyKey } from "../../lib/paymentService";

// Módulos do PDV
import {
  formatCurrency,
  numeroParaMoeda,
} from "./pdvHelpers";

const BOTAO_QTD = "h-9 min-w-9 rounded-lg border border-[var(--pp-border)] bg-white px-2 text-[12px] font-semibold text-[var(--pp-text-body)] disabled:opacity-40";

/**
 * Pagamento parcial: quem vai embora paga a sua parte e a mesa continua aberta.
 * O operador marca o que está sendo pago (inteiro, ½, ⅓ de uma porção...) ou,
 * sem marcar nada, digita um valor.
 */
export default function PdvPagamentoParcial({
  titulo = "",
  demonstrativo,
  subtotal = 0,
  totalSemEntrega = 0,
  total = 0,
  restante = 0,
  formasPagamento = [],
  onConfirmar,
  onFechar,
}) {
  const { abertos = [], totalPago = 0 } = demonstrativo || {};
  const formas = formasPagamento.filter((f) => !f.pontos && f.tipo !== "convenio");
  const [selecao, setSelecao] = useState({});
  const [valorTxt, setValorTxt] = useState("");
  const [recebidoTxt, setRecebidoTxt] = useState("");
  const [forma, setForma] = useState(null);
  const [pagador, setPagador] = useState("");
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  // Mesma chave enquanto a tela está aberta: repetir o clique (ou a rede cair) não cobra duas vezes.
  const chave = useRef(null);
  if (chave.current == null) chave.current = novaIdempotencyKey();

  useEffect(() => {
    function aoTecla(evento) { if (evento.key === "Escape") { evento.stopPropagation(); onFechar?.(); } }
    window.addEventListener("keydown", aoTecla, true);
    return () => window.removeEventListener("keydown", aoTecla, true);
  }, [onFechar]);

  const temItens = Object.values(selecao).some((q) => q > 0);
  const valorItens = useMemo(
    () => valorDaSelecao({ abertos, selecao, subtotal, totalSemEntrega, restante }),
    [abertos, selecao, subtotal, totalSemEntrega, restante],
  );
  const valor = temItens ? valorItens : Number(valorTxt || 0) / 100;
  const emDinheiro = !!forma && (forma.permiteTroco || /dinheiro/i.test(forma.nome));
  const recebido = Number(recebidoTxt || 0) / 100;
  const troco = emDinheiro && recebido > valor ? Math.round((recebido - valor) * 100) / 100 : 0;
  const acima = valor > restante + 0.001;
  const faltaDepois = Math.max(0, Math.round((restante - valor) * 100) / 100);
  const pode = !!forma && valor > 0 && !acima && !gravando && !(emDinheiro && recebidoTxt && recebido < valor - 0.001);

  function marcar(linha, q) {
    setSelecao((cur) => ({ ...cur, [linha.key]: Math.max(0, Math.min(linha.qtdAberta, q)) }));
    setValorTxt("");
    setErro("");
  }

  async function confirmar() {
    if (!pode) return;
    setGravando(true);
    setErro("");
    try {
      await onConfirmar({
        chave: chave.current,
        forma: forma.nome,
        valor,
        itens: temItens ? itensDaSelecao(abertos, selecao, valor) : [],
        pagador: pagador.trim(),
        troco,
      });
    } catch (evento) {
      setErro(evento?.message || "Não foi possível registrar o pagamento.");
      setGravando(false);
    }
  }

  return (
    <div className="pdv-toque fixed inset-0 z-[125] flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" aria-label="Pagamento parcial" data-testid="modal-pagamento-parcial" className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex items-center justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-2.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-[var(--pp-text)]">Pagamento parcial · {titulo}</h2>
            <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">A mesa continua aberta com o que sobrar.</p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-3 md:grid-cols-[1fr_280px]">
          <section className="min-w-0 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">O que está sendo pago</p>
            {abertos.length === 0 && <p className="rounded-lg border border-dashed border-[var(--pp-border)] px-3 py-4 text-center text-[12px] text-[var(--pp-text-muted)]">Todos os itens já foram marcados como pagos. Informe um valor ao lado.</p>}
            {abertos.map((l) => {
              const q = selecao[l.key] || 0;
              const passo = l.porPeso ? l.qtdAberta : 1;
              return (
                <div key={l.key} data-testid="parcial-item" className={`rounded-lg border px-3 py-2 ${q > 0 ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : "border-[var(--pp-border)]"}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-[13px] font-semibold text-[var(--pp-text)]">{l.nome}</span>
                    <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(l.valorAberto)}</span>
                  </div>
                  <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">
                    Em aberto: {l.porPeso ? `${rotuloFracao(l.qtdAberta)} kg` : rotuloFracao(l.qtdAberta)} · {formatCurrency(l.preco)} {l.porPeso ? "o kg" : "cada"}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <button type="button" className={BOTAO_QTD} disabled={q <= 0} onClick={() => marcar(l, q - passo)} aria-label={`Tirar ${l.nome}`}><Minus size={14} className="mx-auto" /></button>
                    <span data-testid="parcial-qtd" className="min-w-10 text-center text-[14px] font-semibold tabular-nums text-[var(--pp-text)]">{rotuloFracao(q)}</span>
                    <button type="button" className={BOTAO_QTD} disabled={q >= l.qtdAberta} onClick={() => marcar(l, q + passo)} aria-label={`Somar ${l.nome}`}><Plus size={14} className="mx-auto" /></button>
                    <button type="button" className={BOTAO_QTD} onClick={() => marcar(l, l.porPeso ? l.qtdAberta / 2 : 0.5)} aria-label={`Meia ${l.nome}`}>½</button>
                    <button type="button" className={BOTAO_QTD} onClick={() => marcar(l, l.porPeso ? l.qtdAberta / 3 : 1 / 3)} aria-label={`Um terço de ${l.nome}`}>⅓</button>
                    <button type="button" className={BOTAO_QTD} onClick={() => marcar(l, l.qtdAberta)} aria-label={`Tudo de ${l.nome}`}>Tudo</button>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="space-y-2.5">
            <div className="rounded-xl bg-[#012E46] p-3 text-white">
              <Linha rotulo="Total da conta" valor={formatCurrency(total)} />
              <Linha rotulo="Já pago" valor={formatCurrency(totalPago)} />
              <Linha rotulo="Em aberto" valor={formatCurrency(restante)} />
            </div>

            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-[var(--pp-text-muted)]">{temItens ? "Valor dos itens marcados (com taxa)" : "Ou digite um valor"}</span>
              <input
                data-testid="parcial-valor"
                value={temItens ? numeroParaMoeda(valorItens) : valorTxt === "" ? "" : numeroParaMoeda(Number(valorTxt) / 100)}
                onChange={(evento) => { setValorTxt(evento.target.value.replace(/\D/g, "").slice(0, 9)); setErro(""); }}
                readOnly={temItens}
                inputMode="numeric"
                placeholder="0,00"
                className="h-11 w-full rounded-lg border-2 border-[#012E46] px-3 text-right text-lg font-semibold tabular-nums outline-none read-only:bg-[var(--pp-bg)]"
              />
            </label>

            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Forma de pagamento">
              {formas.map((f) => (
                <button key={f.id ?? f.nome} type="button" onClick={() => setForma(f)} aria-pressed={forma?.nome === f.nome} className={`min-h-10 rounded-lg border px-1.5 text-[12px] font-semibold ${forma?.nome === f.nome ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] text-[var(--pp-text-body)]"}`}>
                  {f.nome}
                </button>
              ))}
            </div>

            {emDinheiro && (
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--pp-text-muted)]">Valor entregue (para o troco)</span>
                <input inputMode="numeric" placeholder="0,00" value={recebidoTxt === "" ? "" : numeroParaMoeda(recebido)} onChange={(evento) => setRecebidoTxt(evento.target.value.replace(/\D/g, "").slice(0, 9))} className="h-10 w-full rounded-lg border border-[var(--pp-border)] px-3 text-right text-[15px] font-semibold tabular-nums outline-none focus:border-[#012E46]" data-testid="parcial-recebido" />
                {troco > 0 && <span className="mt-1 block text-right text-[13px] font-semibold text-[#012E46]">Troco {formatCurrency(troco)}</span>}
              </label>
            )}

            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-[var(--pp-text-muted)]">Quem está pagando (opcional)</span>
              <input placeholder="Ex.: João" value={pagador} onChange={(evento) => setPagador(evento.target.value.slice(0, 60))} className="h-10 w-full rounded-lg border border-[var(--pp-border)] px-3 text-[13px] outline-none focus:border-[#012E46]" />
            </label>
          </section>
        </div>

        <div className="space-y-1.5 border-t border-[var(--pp-border)] p-3">
          {(erro || acima) && <p role="alert" className="text-center text-[12px] font-semibold text-[var(--pp-danger)]">{erro || `O valor passa do que está em aberto (${formatCurrency(restante)}).`}</p>}
          <button type="button" data-testid="parcial-confirmar" onClick={confirmar} disabled={!pode} className="btn-laranja flex min-h-11 w-full items-center justify-center rounded-xl px-3 text-[13px] font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50">
            {gravando ? "Gravando…" : valor > 0 && !acima ? `Receber ${formatCurrency(valor)} · fica em aberto ${formatCurrency(faltaDepois)}` : "Receber"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Linha({ rotulo, valor }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-[13px] font-semibold">
      <span className="text-white/70">{rotulo}</span>
      <span className="tabular-nums">{valor}</span>
    </div>
  );
}
