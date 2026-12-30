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
} from "lucide-react";
import { Cartao, Cedulas, FormasDePagamento, Janela, ResumoDaConta, Troco } from "../../components/caixa/ui.jsx";
import { botao, CAMPO, ROTULO } from "../../components/caixa/estilos.js";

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

const BOTAO_QTD = botao("secundario", "compacto", "min-w-11 !px-2 lg:min-w-9");
const CAMPO_DINHEIRO = `${CAMPO} text-right !text-lg tabular-nums`;
const soDigitos = (texto) => texto.replace(/\D/g, "").slice(0, 9);

/** Um item em aberto, com os botões para marcar quanto dele está sendo pago. */
function ItemEmAberto({ linha: l, qtd: q, marcar }) {
  const passo = l.porPeso ? l.qtdAberta : 1;
  return (
    <div data-testid="parcial-item" className={`rounded-xl border px-3 py-2 ${q > 0 ? "border-[#012E46] bg-[#EEF4F7]" : "border-[var(--pp-border)]"}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{l.nome}</span>
        <span className="shrink-0 text-xs font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(l.valorAberto)}</span>
      </div>
      <p className="text-xs font-semibold text-[var(--pp-text-muted)]">
        Em aberto: {l.porPeso ? `${rotuloFracao(l.qtdAberta)} kg` : rotuloFracao(l.qtdAberta)} · {formatCurrency(l.preco)} {l.porPeso ? "o kg" : "cada"}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <button type="button" className={BOTAO_QTD} disabled={q <= 0} onClick={() => marcar(l, q - passo)} aria-label={`Tirar ${l.nome}`}><Minus size={14} /></button>
        <span data-testid="parcial-qtd" className="min-w-10 text-center text-sm font-semibold tabular-nums text-[var(--pp-text)]">{rotuloFracao(q)}</span>
        <button type="button" className={BOTAO_QTD} disabled={q >= l.qtdAberta} onClick={() => marcar(l, q + passo)} aria-label={`Somar ${l.nome}`}><Plus size={14} /></button>
        <button type="button" className={BOTAO_QTD} onClick={() => marcar(l, l.porPeso ? l.qtdAberta / 2 : 0.5)} aria-label={`Meia ${l.nome}`}>½</button>
        <button type="button" className={BOTAO_QTD} onClick={() => marcar(l, l.porPeso ? l.qtdAberta / 3 : 1 / 3)} aria-label={`Um terço de ${l.nome}`}>⅓</button>
        <button type="button" className={BOTAO_QTD} onClick={() => marcar(l, l.qtdAberta)} aria-label={`Tudo de ${l.nome}`}>Tudo</button>
      </div>
    </div>
  );
}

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
  const troco = emDinheiro && valor > 0 && recebido > valor ? Math.round((recebido - valor) * 100) / 100 : 0;
  const acima = valor > restante + 0.001;
  const faltaDepois = Math.max(0, Math.round((restante - valor) * 100) / 100);
  const pode = !!forma && valor > 0 && !acima && !gravando && !(emDinheiro && recebidoTxt && recebido < valor - 0.001);
  const percentualPago = total > 0 ? Math.min(100, Math.round((totalPago / total) * 100)) : 0;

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
    <div className="pdv-toque contents">
      <Janela titulo={`Pagamento parcial · ${titulo}`} ariaLabel="Pagamento parcial" testid="modal-pagamento-parcial" camada="z-[125]" tamanho="xl" fecharNoFundo={false} onFechar={onFechar}
        subtitulo="A mesa continua aberta com o que sobrar."
        rodape={(
          <div className="space-y-1.5">
            {troco > 0 && <Troco rotulo="Troco" valor={formatCurrency(troco)} data-testid="parcial-troco" />}
            {(erro || acima) && <p role="alert" className="text-center text-xs font-semibold text-[var(--pp-danger)]">{erro || `O valor passa do que está em aberto (${formatCurrency(restante)}).`}</p>}
            <button type="button" data-testid="parcial-confirmar" onClick={confirmar} disabled={!pode} className={botao("primario", "grande", "w-full")}>
              {gravando ? "Gravando…" : valor > 0 && !acima ? `Receber ${formatCurrency(valor)}${forma ? ` em ${forma.nome}` : ""} · fica em aberto ${formatCurrency(faltaDepois)}` : "Receber"}
            </button>
          </div>
        )}>
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_380px] md:items-start">
          {/* No celular: quanto falta primeiro, depois os itens e o pagamento. */}
          <div className="min-w-0 md:col-start-2 md:row-start-1">
            <ResumoDaConta rotuloFalta="Em aberto" falta={formatCurrency(restante)} total={formatCurrency(total)} pago={formatCurrency(totalPago)} percentual={percentualPago} />
          </div>

          <Cartao titulo="O que está sendo pago" className="min-w-0 md:col-start-1 md:row-span-2 md:row-start-1">
            <div className="space-y-1.5">
              {abertos.length === 0 && <p className="rounded-xl border border-dashed border-[var(--pp-border)] px-3 py-4 text-center text-xs text-[var(--pp-text-muted)]">Todos os itens já foram marcados como pagos. Informe o valor.</p>}
              {abertos.map((l) => <ItemEmAberto key={l.key} linha={l} qtd={selecao[l.key] || 0} marcar={marcar} />)}
            </div>
          </Cartao>

          <div className="min-w-0 space-y-2.5 md:col-start-2 md:row-start-2">
            <label className="block">
              <span className={ROTULO}>{temItens ? "Valor dos itens marcados (com taxa)" : "Ou digite um valor"}</span>
              <input
                data-testid="parcial-valor"
                value={temItens ? numeroParaMoeda(valorItens) : valorTxt === "" ? "" : numeroParaMoeda(Number(valorTxt) / 100)}
                onChange={(evento) => { setValorTxt(soDigitos(evento.target.value)); setErro(""); }}
                readOnly={temItens}
                inputMode="numeric"
                placeholder="0,00"
                className={`${CAMPO_DINHEIRO} !border-2 !border-[#012E46] read-only:bg-[#F7F9FA]`}
              />
            </label>

            <FormasDePagamento formas={formas} marcada={(f) => forma?.nome === f.nome} onEscolher={setForma} />

            {emDinheiro && (
              <div className="space-y-1.5">
                <label className="block">
                  <span className={ROTULO}>Valor entregue (para o troco)</span>
                  <input inputMode="numeric" placeholder="0,00" value={recebidoTxt === "" ? "" : numeroParaMoeda(recebido)} onChange={(evento) => setRecebidoTxt(soDigitos(evento.target.value))} className={CAMPO_DINHEIRO} data-testid="parcial-recebido" />
                </label>
                <Cedulas onEscolher={(reais) => setRecebidoTxt(String(reais * 100))} />
              </div>
            )}

            <label className="block">
              <span className={ROTULO}>Quem está pagando (opcional)</span>
              <input placeholder="Ex.: João" value={pagador} onChange={(evento) => setPagador(evento.target.value.slice(0, 60))} className={CAMPO} />
            </label>
          </div>
        </div>
      </Janela>
    </div>
  );
}
