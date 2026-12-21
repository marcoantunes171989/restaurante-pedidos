import { User, Phone, Loader2, CreditCard, Check } from "lucide-react";
import { useState } from "react";
import { formatCurrency } from "../../lib/formatCurrency";
import { pontosPor, reaisDosPontos } from "../../lib/fidelidade";
import { cobraTaxaServico } from "../../lib/taxaServico";
import { CATEGORIA_ACCENT as ACENTO_DA_CATEGORIA } from "./accountStatusColors";
import SeloDeStatusDaConta from "./AccountStatusBadge";
import { taxaEntregaDoPedido } from "../../lib/parametrosCaixa";
import OrderOriginBadge from "./OrderOriginBadge";
import { CLASSE_BOTAO_VERDE, CLASSE_FOCO, PagamentoNoCard } from "./conta/PagamentoNoCard";
import { AvisosDeFidelidade, DetalhesDosValores, PrimeirosItens } from "./conta/ResumoDaConta";
import { usePagamentoConta } from "./checkout/usePagamentoConta";

const apenasDigitos = (texto) => String(texto || "").replace(/\D/g, "");

const ehPedidoExterno = (o) => o.table === "Externo" || /^EXT-/.test(o.command || "");
const origemDoCard = (o) => ({ l: ehPedidoExterno(o) ? "Delivery" : "Mesa / QR" });

function descricaoDoLocal(o) {
  const [mesa, complemento] = String(o.table || "").split(" · ");
  return ehPedidoExterno(o) ? (complemento || "Delivery/retirada") : (mesa || o.table);
}

/** Saldo do cliente identificado, quanto ele cobre desta conta e o que ela vai render em pontos. */
function fidelidadeDaConta(o, fidCaixa, total, entrega) {
  const programaAtivo = !!(fidCaixa?.ativo && o.clienteTelefone);
  const saldoPontos = programaAtivo ? (fidCaixa.saldoPorTelefone?.[o.clienteTelefone] || 0) : 0;
  const emReais = reaisDosPontos(saldoPontos, Number(fidCaixa?.pontosPorReal) || 100);
  const valorPorPonto = Number(fidCaixa?.valorPorPonto) || 0;
  // A taxa de entrega não gera pontos.
  const aGanhar = programaAtivo && valorPorPonto > 0 ? pontosPor(Math.max(0, total - entrega), valorPorPonto) : 0;
  return { saldo: saldoPontos, emReais, maximo: Math.min(total, emReais), aGanhar };
}

/** Convênio (migration 258) exige cliente cadastrado e vinculado a uma empresa: avisa antes do servidor recusar. */
function avisoDeConvenio(o, linhas, formasConvenioNomes, clientes) {
  const escolheuConvenio = !!formasConvenioNomes && linhas.some((l) => formasConvenioNomes.has(String(l.forma || "").trim().toLowerCase()));
  if (!escolheuConvenio) return "";
  const telefone = apenasDigitos(o.clienteTelefone);
  const cadastro = telefone ? clientes.find((c) => apenasDigitos(c.telefone) === telefone) : null;
  if (!cadastro) return "Identifique o cliente desta conta para usar Convênio.";
  return cadastro.empresaConvenioId ? "" : "Este cliente não está vinculado a uma empresa conveniada.";
}

function CabecalhoDoPedido({ o, numeroPedido, telefone }) {
  return (
    <div
      className="pl-2"
    >
      <div
        className="flex items-center gap-2 text-sm"
      >
        <User
          aria-hidden="true"
          size={14}
          className="shrink-0 text-[var(--pp-text-muted)]"
        />
        <h4
          className="min-w-0 flex-1 truncate text-base font-semibold leading-tight text-[var(--pp-text)]"
        >
          Pedido Nº {numeroPedido[o.id] ?? "—"} <span className="font-semibold text-[var(--pp-text-body)]">· {o.customer || "Cliente"}</span>
        </h4>
      </div>
      <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{descricaoDoLocal(o)}</p>
      {telefone && (
        <p
          className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--pp-text-body)]"
        >
          <Phone
            aria-hidden="true"
            size={11}
          /> {telefone}
        </p>
      )}
    </div>
  );
}

function BotaoRetirada({ retirando, onClick }) {
  return (
    <button type="button" onClick={onClick} disabled={retirando} className={`flex min-h-[44px] min-w-0 items-center justify-center gap-2 ${CLASSE_BOTAO_VERDE} disabled:opacity-70`}>
      {retirando
        ? <><Loader2 aria-hidden="true" size={15} className="animate-spin" /> Confirmando…</>
        : <><Check aria-hidden="true" size={15} /> Retirada</>}
    </button>
  );
}

function BotaoReceber({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`btn-laranja flex min-h-[44px] min-w-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#012E46] transition-colors duration-150 ${CLASSE_FOCO} focus-visible:outline-[var(--pp-primary-hover)]`}
    >
      <CreditCard
        aria-hidden="true"
        size={15}
      /> Receber
    </button>
  );
}

function TotalDaConta({ total }) {
  return (
    <div
      className="mt-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 pl-2"
    >
      <span
        className="shrink-0 text-xs text-[var(--pp-text-muted)]"
      >Total</span>
      <span className="min-w-0 break-words text-right text-[22px] font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(total)}</span>
    </div>
  );
}

function BotaoDetalhes({ aberto, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={Boolean(aberto)}
      className={`flex min-h-[44px] min-w-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-sm font-semibold text-[var(--pp-text-body)] transition-colors duration-150 hover:bg-[var(--pp-bg)] ${CLASSE_FOCO} focus-visible:outline-[var(--pp-primary)]`}>
      Detalhes
    </button>
  );
}

// Parte que abre dentro do card: valores, avisos de pontos e o pagamento (só conta ainda não paga).
function DetalhesDaConta({ o, itens, pagamento, fidelidade, opcoes, entrega, percentual, total, pago, pagando, aviso, onFinalizar }) {
  return (
    <div
      className="mt-3 space-y-2 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3"
    >
      <DetalhesDosValores itens={itens} sub={pagamento.sub} entrega={entrega} percentual={percentual} taxa={pagamento.taxa} total={total} />
      {!pago && <AvisosDeFidelidade fidelidade={fidelidade} pediuPontos={/pontos/i.test(o.pagamentoForma || "")} />}
      {!pago && (
        <PagamentoNoCard
          opcoes={fidelidade.maximo > 0 ? [...opcoes, "Pontos"] : opcoes}
          pagamento={pagamento}
          total={total}
          aviso={aviso}
          pagando={pagando}
          onFinalizar={onFinalizar}
        />
      )}
    </div>
  );
}

// Card de conta do Caixa (tema claro): o pagamento aceita várias formas, e a soma delas
// precisa fechar com o total, sem troco. "Detalhes" expande dentro do próprio card.
function AccountCard({
  o, categoria, totalCom, haTxt, numeroPedido, telMascarado, opcoes,
  pagando, onFinalizar, retirando, onRetirar, onAbrirCheckout, cardRef, destacado = false, fidCaixa = null,
  taxaPercentual = null, // percentual de serviço configurado na empresa
  clientes = [], formasConvenioNomes = null,
}) {
  const [aberto, setAberto] = useState(() => false);
  const itens = o.items || [];
  const total = totalCom(o);
  // Taxa de entrega guardada no pedido (migration 291): já está no total.
  const taxaDeEntrega = taxaEntregaDoPedido(o);
  const pago = categoria === "pago";
  const percentual = cobraTaxaServico(o.table) ? (taxaPercentual ?? 10) : 0;
  const fidelidade = fidelidadeDaConta(o, fidCaixa, total, taxaDeEntrega);
  const pagamento = usePagamentoConta(total, { formaPontos: "Pontos", maxReais: fidelidade.maximo, percentual, entrega: taxaDeEntrega });

  const receber = () => (onAbrirCheckout ? onAbrirCheckout(o) : setAberto(true));
  return (
    <article className={`relative overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 shadow-[0_1px_2px_rgba(43,35,32,0.04),0_2px_10px_rgba(43,35,32,0.05)] transition-shadow duration-200 hover:shadow-[0_4px_18px_rgba(43,35,32,0.09)] ${destacado ? "pp-order-destaque" : ""}`} ref={cardRef}>
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1"
        style={{ background: ACENTO_DA_CATEGORIA[categoria] }}
      />

      <div
        className="mb-3 flex items-center justify-between gap-2 pl-2"
      >
        <SeloDeStatusDaConta categoria={categoria} />
        <OrderOriginBadge origem={origemDoCard(o)} tempoTexto={haTxt(o)} />
      </div>

      <CabecalhoDoPedido o={o} numeroPedido={numeroPedido} telefone={telMascarado(o.clienteTelefone)} />

      <PrimeirosItens itens={itens} />

      <TotalDaConta total={total} />

      <div
        className="mt-3 grid min-w-0 grid-cols-1 gap-2 pl-2 min-[380px]:grid-cols-2"
      >
        <BotaoDetalhes aberto={aberto} onClick={() => setAberto((v) => !v)} />
        {pago ? <BotaoRetirada retirando={retirando} onClick={() => onRetirar(o)} /> : <BotaoReceber onClick={receber} />}
      </div>

      {aberto ? (
        <DetalhesDaConta
          o={o}
          itens={itens}
          pagamento={pagamento}
          fidelidade={fidelidade}
          opcoes={opcoes}
          entrega={taxaDeEntrega}
          percentual={percentual}
          total={total}
          pago={pago}
          pagando={pagando}
          aviso={pago ? "" : avisoDeConvenio(o, pagamento.linhas, formasConvenioNomes, clientes)}
          onFinalizar={() => onFinalizar(o, pagamento.linhas, total)}
        />
      ) : null}
    </article>
  );
}

export default AccountCard;
