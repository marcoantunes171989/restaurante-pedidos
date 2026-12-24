import { useState } from "react";
import { Check, ChevronDown, CreditCard, User, Wine } from "lucide-react";
import { rotuloComandaOuContato, rotuloMesa } from "../../lib/numeroPedido";
import OrderActionButton from "./OrderActionButton.jsx";
import OrderActionsMenu from "./OrderActionsMenu";
import OrderOriginBadge from "./OrderOriginBadge";
import OrderStatusBadge from "./OrderStatusBadge";
import { STATUS_ACCENT } from "./orderStatusColors";

const CLASSE_FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary-hover)]";
const CLASSE_FAIXA_VERDE = "btn-verde flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-center text-sm font-semibold text-white";

// Ingredientes retirados (−) e acrescentados (+) e a observação do item, numa linha só.
function descreverModificacoes(item) {
  const retirados = (item.removedIngredients || []).map((nome) => "− " + nome);
  const acrescentados = (item.extraIngredients || []).map((nome) => "+ " + nome);
  return [...retirados, ...acrescentados, item.observation].filter(Boolean).join(" · ");
}

function LinhaDeItem({ item }) {
  const modificacoes = descreverModificacoes(item);
  return (
    <div className="flex flex-col gap-0.5">
      <div
        className="flex items-baseline gap-2.5 text-[13.5px]"
      >
        <span className="min-w-[30px] shrink-0 rounded-md bg-[var(--pp-bg)] px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums text-[var(--pp-text-body)]">{item.quantity}×</span>
        <span className="text-[var(--pp-text)]">{item.name}</span>
      </div>
      {modificacoes && <p className="ml-[38px] text-xs leading-snug text-[var(--pp-warning-text)]">{modificacoes}</p>}
    </div>
  );
}

// Selo "Pronto" ou o botão "Marcar pronto" (só com o pedido em preparo e quando a tela permite marcar).
function EstadoDoSetor({ pronto, aoMarcarPronto }) {
  if (pronto) {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--pp-success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pp-success-text)]">
        <Check aria-hidden="true" size={12} /> Pronto
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={aoMarcarPronto}
      className={`min-h-[32px] rounded-lg btn-verde bg-[var(--pp-success)] px-2.5 text-[11px] font-semibold text-white transition-colors duration-150 ${CLASSE_FOCO}`}
    >
      Marcar pronto
    </button>
  );
}

function BlocoDoSetor({ o, setor, itens, metaSetor, setorPronto, aoMarcarPronto }) {
  const { label } = metaSetor(setor);
  const mostrarEstado = aoMarcarPronto && o.status === "preparing";
  return (
    <div
      className="mt-1"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--op-nav-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--op-nav-accent)]">
          {/bar|bebida|drink/i.test(label || "") && <Wine aria-hidden="true" size={12} />}
          {label}
        </span>
        {mostrarEstado && <EstadoDoSetor pronto={setorPronto?.(o, setor)} aoMarcarPronto={aoMarcarPronto} />}
      </div>
      <div className="flex flex-col gap-2 border-t border-dashed border-[var(--pp-border)] pt-3">
        {itens.map((item, i) => <LinhaDeItem key={i} item={item} />)}
      </div>
    </div>
  );
}

// Texto no lugar do botão (ex.: aguardando o outro setor); ao tocar, mostra qual setor falta.
function RodapeAguardando({ mensagem, setores }) {
  const [aberto, setAberto] = useState(() => false);
  if (!setores.length) {
    return (
      <p aria-disabled="true" className={CLASSE_FAIXA_VERDE}>
        <Check aria-hidden="true" size={15} /> {mensagem}
      </p>
    );
  }
  const plural = setores.length > 1 ? "os setores" : "o setor";
  return (
    <button
      type="button"
      onClick={() => setAberto((atual) => !atual)}
      aria-expanded={Boolean(aberto)}
      title="Toque para ver qual setor falta"
      className={`btn-verde btn-verde--calmo flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-center text-sm font-semibold text-white transition-transform duration-150 active:scale-[0.99] ${CLASSE_FOCO}`}
    >
      <Check aria-hidden="true" size={15} />
      {aberto ? `Aguardando ${plural}: ${setores.join(", ")}` : mensagem}
      <ChevronDown aria-hidden="true" size={14} className={`shrink-0 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} />
    </button>
  );
}

function TituloDoPedido({ o, numeroPedido }) {
  const [mesa, complemento] = String(o.table || "").split(" · ");
  const contato = rotuloComandaOuContato(o);
  return (
    <div
      className="pl-2"
    >
      <h4 className="text-base font-semibold leading-tight text-[var(--pp-text)]">
        Pedido Nº {numeroPedido[o.id] ?? "—"} <span className="font-semibold text-[var(--pp-text-body)]">· {rotuloMesa(mesa || o.table)}</span>
      </h4>
      {(complemento || contato) && (
        <p className="mt-0.5 text-[11px] tracking-wide text-[var(--pp-text-muted)]">{[complemento, contato].filter(Boolean).join(" · ")}</p>
      )}
    </div>
  );
}

function DadosDoCliente({ o }) {
  const observacaoDoPedido = o.items?.find((item) => item.orderObservation)?.orderObservation;
  return (
    <div
      className="mt-3 flex flex-col gap-1.5 pl-2"
    >
      <div
        className="flex items-center gap-2 text-sm"
      >
        <User
          aria-hidden="true"
          size={14}
          className="shrink-0 text-[var(--pp-text-muted)]"
        />
        <span
          className="font-semibold text-[var(--pp-text)]"
        >{o.customer || "Cliente"}</span>
      </div>
      {!!o.pagamentoForma && (
        <div
          className="flex items-center gap-2 text-sm text-[var(--pp-text-body)]"
        >
          <CreditCard
            aria-hidden="true"
            size={14}
            className="shrink-0 text-[var(--pp-text-muted)]"
          />
          {o.pagamentoForma}
          {o.pagamentoMomento ? ` · ${o.pagamentoMomento}` : ""}
        </div>
      )}
      {observacaoDoPedido && (
        <div
          className="rounded-xl border border-[var(--pp-warning-border)] bg-[var(--pp-warning-soft)] px-3 py-2 text-xs leading-5 text-[var(--pp-warning-text)]"
        >
          <b>Observação do pedido:</b> {observacaoDoPedido}
        </div>
      )}
    </div>
  );
}

// Botão de ação, texto de espera ou nada: a mensagem de rodapé tem prioridade sobre a ação.
function RodapeDoPedido({ mensagemRodape, setoresAguardando, acao, variante }) {
  if (mensagemRodape) return <RodapeAguardando mensagem={mensagemRodape} setores={setoresAguardando} />;
  if (acao) return <OrderActionButton a={acao} variante={variante} />;
  return null;
}

// Um bloco por setor que tem itens neste pedido; sem itens, o setor não aparece.
function SetoresDoPedido({ o, setores, itensDoSetor, metaSetor, setorPronto, onMarcarPronto }) {
  return (
    <div className="pl-2">
      {setores.map((setor) => {
        const itens = itensDoSetor(o, setor);
        if (itens.length === 0) return null;
        return (
          <BlocoDoSetor
            key={setor}
            o={o}
            setor={setor}
            itens={itens}
            metaSetor={metaSetor}
            setorPronto={setorPronto}
            aoMarcarPronto={onMarcarPronto ? () => onMarcarPronto(setor) : undefined}
          />
        );
      })}
    </div>
  );
}

// Card de pedido (tema claro) de Pedidos, Cozinha e Bar. `acao` é o objeto
// { l, fn, disabled } de acaoPrincipal/acaoPara; `mensagemRodape` troca o
// botão por um texto, sem ação. `onMarcarPronto` só vem da Cozinha e do Bar:
// sem ele, os setores ficam só para leitura.
function OrderCard({
  o, variante, acao, mensagemRodape,
  setoresNoPedido = [], setoresAguardando = [],
  haTxt, numeroPedido, origemDe, itensDoSetor, metaSetor,
  onMarcarPronto, setorPronto,
  onCancelar, onImprimir, podeCancelar = false, context = "orders",
  cardRef, destacado = false,
}) {
  return (
    <article className={`relative overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 shadow-[0_1px_2px_rgba(43,35,32,0.04),0_2px_10px_rgba(43,35,32,0.05)] transition-shadow duration-200 hover:shadow-[0_4px_18px_rgba(43,35,32,0.09)] ${destacado ? "pp-order-destaque" : ""}`} ref={cardRef}>
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1"
        style={{ background: STATUS_ACCENT[variante] }}
      />

      <div
        className="mb-3 flex flex-wrap items-center justify-between gap-2 pl-2"
      >
        <OrderStatusBadge
          variante={variante}
        />
        <OrderOriginBadge origem={origemDe(o)} tempoTexto={haTxt(o)} />
      </div>

      <TituloDoPedido o={o} numeroPedido={numeroPedido} />
      <DadosDoCliente o={o} />

      <SetoresDoPedido
        o={o}
        setores={setoresNoPedido}
        itensDoSetor={itensDoSetor}
        metaSetor={metaSetor}
        setorPronto={setorPronto}
        onMarcarPronto={onMarcarPronto}
      />

      <div className="mt-4 flex items-center gap-2 pl-2">
        <RodapeDoPedido mensagemRodape={mensagemRodape} setoresAguardando={setoresAguardando} acao={acao} variante={variante} />
        <OrderActionsMenu
          order={o}
          variante={variante}
          context={context}
          setoresNoPedido={setoresNoPedido}
          origemDe={origemDe}
          haTxt={haTxt}
          numeroPedido={numeroPedido}
          metaSetor={metaSetor}
          itensDoSetor={itensDoSetor}
          podeCancelar={podeCancelar}
          onCancelar={onCancelar}
          onImprimir={onImprimir}
        />
      </div>
    </article>
  );
}

export default OrderCard;
