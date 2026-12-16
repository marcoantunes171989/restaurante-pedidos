import { useState } from "react";
import { Check, ChevronDown, CreditCard, User, Wine } from "lucide-react";
import { rotuloComandaOuContato, rotuloMesa } from "../../lib/numeroPedido";
import OrderActionButton from "./OrderActionButton";
import OrderActionsMenu from "./OrderActionsMenu";
import OrderOriginBadge from "./OrderOriginBadge";
import OrderStatusBadge from "./OrderStatusBadge";
import { STATUS_ACCENT } from "./orderStatusColors";

const FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary-hover)]";
const FAIXA = "btn-verde flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-center text-sm font-semibold text-white";

/** Ingredientes retirados e acrescentados e a observação do item, numa linha. */
const modificadores = (item) => [
  ...(item.removedIngredients || []).map((x) => "− " + x),
  ...(item.extraIngredients || []).map((x) => "+ " + x),
  item.observation,
].filter(Boolean).join(" · ");

function ItemDoPedido({ item }) {
  const detalhes = modificadores(item);
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline gap-2.5 text-[13.5px]">
        <span className="min-w-[30px] shrink-0 rounded-md bg-[var(--pp-bg)] px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums text-[var(--pp-text-body)]">{item.quantity}×</span>
        <span className="text-[var(--pp-text)]">{item.name}</span>
      </div>
      {detalhes && <p className="ml-[38px] text-xs leading-snug text-[var(--pp-warning-text)]">{detalhes}</p>}
    </div>
  );
}

/** Selo "Pronto" ou o botão de marcar — só com o pedido em preparo e quando a tela permite marcar. */
function ProducaoDoSetor({ pronto, onMarcarPronto }) {
  if (pronto) {
    return <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--pp-success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pp-success-text)]"><Check aria-hidden="true" size={12} /> Pronto</span>;
  }
  return (
    <button type="button" onClick={onMarcarPronto} className={`min-h-[32px] rounded-lg btn-verde bg-[var(--pp-success)] px-2.5 text-[11px] font-semibold text-white transition-colors duration-150 ${FOCO}`}>
      Marcar pronto
    </button>
  );
}

function SetorDoPedido({ o, setor, itens, metaSetor, setorPronto, onMarcarPronto }) {
  const { label } = metaSetor(setor);
  return (
    <div className="mt-1">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--op-nav-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--op-nav-accent)]">
          {/bar|bebida|drink/i.test(label || "") && <Wine aria-hidden="true" size={12} />}
          {label}
        </span>
        {onMarcarPronto && o.status === "preparing" && <ProducaoDoSetor pronto={setorPronto?.(o, setor)} onMarcarPronto={onMarcarPronto} />}
      </div>
      <div className="flex flex-col gap-2 border-t border-dashed border-[var(--pp-border)] pt-3">
        {itens.map((item, i) => <ItemDoPedido key={i} item={item} />)}
      </div>
    </div>
  );
}

/** Texto no lugar do botão (ex.: aguardando o outro setor); tocando, diz qual setor falta. */
function Aguardando({ mensagem, setores }) {
  const [aberto, setAberto] = useState(false);
  if (!setores.length) {
    return (
      <p aria-disabled="true" className={FAIXA}>
        <Check aria-hidden="true" size={15} /> {mensagem}
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setAberto((v) => !v)}
      aria-expanded={aberto}
      title="Toque para ver qual setor falta"
      className={`btn-verde btn-verde--calmo flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-center text-sm font-semibold text-white transition-transform duration-150 active:scale-[0.99] ${FOCO}`}
    >
      <Check aria-hidden="true" size={15} />
      {aberto ? `Aguardando ${setores.length > 1 ? "os setores" : "o setor"}: ${setores.join(", ")}` : mensagem}
      <ChevronDown aria-hidden="true" size={14} className={`shrink-0 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} />
    </button>
  );
}

function Identificacao({ o, numeroPedido }) {
  const [mesa, complemento] = String(o.table || "").split(" · ");
  const contato = rotuloComandaOuContato(o);
  return (
    <div className="pl-2">
      <h4 className="text-base font-semibold leading-tight text-[var(--pp-text)]">
        Pedido Nº {numeroPedido[o.id] ?? "—"} <span className="font-semibold text-[var(--pp-text-body)]">· {rotuloMesa(mesa || o.table)}</span>
      </h4>
      {(complemento || contato) && <p className="mt-0.5 text-[11px] tracking-wide text-[var(--pp-text-muted)]">{[complemento, contato].filter(Boolean).join(" · ")}</p>}
    </div>
  );
}

function ClienteEPagamento({ o }) {
  const observacao = o.items?.find((item) => item.orderObservation)?.orderObservation;
  return (
    <div className="mt-3 flex flex-col gap-1.5 pl-2">
      <div className="flex items-center gap-2 text-sm">
        <User aria-hidden="true" size={14} className="shrink-0 text-[var(--pp-text-muted)]" />
        <span className="font-semibold text-[var(--pp-text)]">{o.customer || "Cliente"}</span>
      </div>
      {o.pagamentoForma && (
        <div className="flex items-center gap-2 text-sm text-[var(--pp-text-body)]">
          <CreditCard aria-hidden="true" size={14} className="shrink-0 text-[var(--pp-text-muted)]" />
          {o.pagamentoForma}{o.pagamentoMomento ? ` · ${o.pagamentoMomento}` : ""}
        </div>
      )}
      {observacao && (
        <div className="rounded-xl border border-[var(--pp-warning-border)] bg-[var(--pp-warning-soft)] px-3 py-2 text-xs leading-5 text-[var(--pp-warning-text)]">
          <b>Observação do pedido:</b> {observacao}
        </div>
      )}
    </div>
  );
}

/**
 * Card de pedido (tema claro) de Pedidos, Cozinha e Bar. `acao` é o objeto { l, fn, disabled } de
 * acaoPrincipal/acaoPara; `mensagemRodape` troca o botão por um texto, sem ação. `onMarcarPronto`
 * só vem da Cozinha e do Bar — sem ele, os setores ficam só para leitura.
 */
export default function OrderCard({
  o, variante, setoresNoPedido = [], acao, mensagemRodape, setoresAguardando = [],
  origemDe, haTxt, numeroPedido, itensDoSetor, metaSetor,
  setorPronto, onMarcarPronto,
  context = "orders", podeCancelar = false, onCancelar, onImprimir,
  destacado = false, cardRef,
}) {
  let rodape = null;
  if (mensagemRodape) rodape = <Aguardando mensagem={mensagemRodape} setores={setoresAguardando} />;
  else if (acao) rodape = <OrderActionButton a={acao} variante={variante} />;

  return (
    <article ref={cardRef} className={`relative overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 shadow-[0_1px_2px_rgba(43,35,32,0.04),0_2px_10px_rgba(43,35,32,0.05)] transition-shadow duration-200 hover:shadow-[0_4px_18px_rgba(43,35,32,0.09)] ${destacado ? "pp-order-destaque" : ""}`}>
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ background: STATUS_ACCENT[variante] }} />

      <div className="mb-3 flex items-center justify-between gap-2 pl-2">
        <OrderStatusBadge variante={variante} />
        <OrderOriginBadge origem={origemDe(o)} tempoTexto={haTxt(o)} />
      </div>

      <Identificacao o={o} numeroPedido={numeroPedido} />
      <ClienteEPagamento o={o} />

      <div className="pl-2">
        {setoresNoPedido.map((setor) => {
          const itens = itensDoSetor(o, setor);
          if (itens.length === 0) return null;
          return (
            <SetorDoPedido key={setor} o={o} setor={setor} itens={itens} metaSetor={metaSetor} setorPronto={setorPronto}
              onMarcarPronto={onMarcarPronto ? () => onMarcarPronto(setor) : undefined} />
          );
        })}
      </div>

      <div className="mt-4 flex items-center gap-2 pl-2">
        {rodape}
        <OrderActionsMenu
          order={o} variante={variante} context={context} setoresNoPedido={setoresNoPedido}
          origemDe={origemDe} haTxt={haTxt} numeroPedido={numeroPedido} metaSetor={metaSetor} itensDoSetor={itensDoSetor}
          podeCancelar={podeCancelar} onCancelar={onCancelar} onImprimir={onImprimir}
        />
      </div>
    </article>
  );
}
