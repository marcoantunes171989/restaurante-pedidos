import { useState } from "react";
import { User, CreditCard, Check, Wine, ChevronDown } from "lucide-react";
import { rotuloMesa, rotuloComandaOuContato } from "../../lib/numeroPedido";
import OrderStatusBadge from "./OrderStatusBadge";
import { STATUS_ACCENT } from "./orderStatusColors";
import OrderOriginBadge from "./OrderOriginBadge";
import OrderActionButton from "./OrderActionButton";
import OrderActionsMenu from "./OrderActionsMenu";

// Mesma formatação de modificadores ("− ingrediente, + ingrediente,
// observação") de src/components/OrderItemsList.jsx (tema escuro,
// compartilhado com Cozinha/Bar) — lógica idêntica, só reescrita com as
// classes do tema claro em vez de duplicar/alterar aquele arquivo.
function ItensLista({ items = [] }) {
  return (
    <div className="flex flex-col gap-2 border-t border-dashed border-[var(--pp-border)] pt-3">
      {items.map((it, i) => {
        const mods = [
          ...(it.removedIngredients || []).map((x) => "− " + x),
          ...(it.extraIngredients || []).map((x) => "+ " + x),
          it.observation,
        ].filter(Boolean).join(" · ");
        return (
          <div key={i} className="flex flex-col gap-0.5">
            <div className="flex items-baseline gap-2.5 text-[13.5px]">
              <span className="min-w-[30px] shrink-0 rounded-md bg-[var(--pp-bg)] px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums text-[var(--pp-text-body)]">{it.quantity}×</span>
              <span className="text-[var(--pp-text)]">{it.name}</span>
            </div>
            {mods && <p className="ml-[38px] text-xs leading-snug text-[var(--pp-warning-text)]">{mods}</p>}
          </div>
        );
      })}
    </div>
  );
}

// `setorPronto`/`onMarcarPronto` são opcionais — só Cozinha/Bar passam (ação
// real de produção por setor, ver CentralDaCozinha.jsx); sem eles, o bloco
// fica só leitura, do jeito que Pedidos precisa. Mesmo contrato de
// OperationalOrderCardDark.jsx (tema escuro): acionável só com o pedido em
// "preparing" e aquele setor específico ainda não pronto.
function SetorBloco({ o, sk, its, metaSetor, setorPronto, onMarcarPronto }) {
  const sm = metaSetor(sk);
  const pronto = setorPronto?.(o, sk);
  const acionavel = !!onMarcarPronto;
  // Ícone de taça só quando o setor é o Bar (heurística de texto, mesma
  // já usada em App.jsx/barLike) — sem hardcode de tela, sem emoji.
  const ehBar = /bar|bebida|drink/i.test(sm.label || "");
  return (
    <div className="mt-1">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--op-nav-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--op-nav-accent)]">
          {ehBar && <Wine aria-hidden="true" size={12} />}
          {sm.label}
        </span>
        {acionavel && o.status === "preparing" && (
          pronto
            ? <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--pp-success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pp-success-text)]"><Check aria-hidden="true" size={12} /> Pronto</span>
            : (
              <button type="button" onClick={onMarcarPronto} className="min-h-[32px] rounded-lg btn-verde bg-[var(--pp-success)] px-2.5 text-[11px] font-semibold text-white transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary-hover)]">
                Marcar pronto
              </button>
            )
        )}
      </div>
      <ItensLista items={its} />
    </div>
  );
}

/**
 * Card de pedido (tema claro) — usado por Pedidos (src/pages/
 * CentralDePedidos.jsx), Cozinha (src/pages/CentralDaCozinha.jsx) e Bar
 * (src/pages/CentralDoBar.jsx). `acao` é o objeto cru vindo de
 * acaoPrincipal(o)/acaoPara(o) — { l, fn, disabled } —, não JSX
 * pré-montado; `mensagemRodape` substitui o botão por um texto (ex.:
 * "pronto, aguardando o outro setor" — Cozinha/Bar), sem nenhuma ação.
 */
export default function OrderCard({
  o, variante, setoresNoPedido = [], acao, mensagemRodape, setoresAguardando = [],
  origemDe, haTxt, numeroPedido, itensDoSetor, metaSetor,
  setorPronto, onMarcarPronto,
  context = "orders", podeCancelar = false, onCancelar, onImprimir,
  destacado = false, cardRef,
}) {
  const org = origemDe(o);
  const observacaoPedido = o.items?.find((item) => item.orderObservation)?.orderObservation;
  const [tableBase, tableSub] = String(o.table || "").split(" · ");
  const [verSetor, setVerSetor] = useState(false); // revela QUAL setor falta ao tocar na faixa

  return (
    <article ref={cardRef} className={`relative overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 shadow-[0_1px_2px_rgba(43,35,32,0.04),0_2px_10px_rgba(43,35,32,0.05)] transition-shadow duration-200 hover:shadow-[0_4px_18px_rgba(43,35,32,0.09)] ${destacado ? "pp-order-destaque" : ""}`}>
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ background: STATUS_ACCENT[variante] }} />

      <div className="mb-3 flex items-center justify-between gap-2 pl-2">
        <OrderStatusBadge variante={variante} />
        <OrderOriginBadge origem={org} tempoTexto={haTxt(o)} />
      </div>

      <div className="pl-2">
        <h4 className="text-base font-semibold leading-tight text-[var(--pp-text)]">
          Pedido Nº {numeroPedido[o.id] ?? "—"} <span className="font-semibold text-[var(--pp-text-body)]">· {rotuloMesa(tableBase || o.table)}</span>
        </h4>
        {(tableSub || rotuloComandaOuContato(o)) && <p className="mt-0.5 text-[11px] tracking-wide text-[var(--pp-text-muted)]">{[tableSub, rotuloComandaOuContato(o)].filter(Boolean).join(" · ")}</p>}
      </div>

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
        {observacaoPedido && (
          <div className="rounded-xl border border-[var(--pp-warning-border)] bg-[var(--pp-warning-soft)] px-3 py-2 text-xs leading-5 text-[var(--pp-warning-text)]">
            <b>Observação do pedido:</b> {observacaoPedido}
          </div>
        )}
      </div>

      <div className="pl-2">
        {setoresNoPedido.map((sk) => {
          const its = itensDoSetor(o, sk);
          if (its.length === 0) return null;
          return <SetorBloco key={sk} o={o} sk={sk} its={its} metaSetor={metaSetor} setorPronto={setorPronto} onMarcarPronto={onMarcarPronto ? () => onMarcarPronto(sk) : undefined} />;
        })}
      </div>

      <div className="mt-4 flex items-center gap-2 pl-2">
        {mensagemRodape ? (
          setoresAguardando.length > 0 ? (
            <button
              type="button"
              onClick={() => setVerSetor((v) => !v)}
              aria-expanded={verSetor}
              title="Toque para ver qual setor falta"
              className="btn-verde btn-verde--calmo flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-center text-sm font-semibold text-white transition-transform duration-150 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary-hover)]"
            >
              <Check aria-hidden="true" size={15} />
              {verSetor
                ? `Aguardando ${setoresAguardando.length > 1 ? "os setores" : "o setor"}: ${setoresAguardando.join(", ")}`
                : mensagemRodape}
              <ChevronDown aria-hidden="true" size={14} className={`shrink-0 transition-transform duration-200 ${verSetor ? "rotate-180" : ""}`} />
            </button>
          ) : (
            <p aria-disabled="true" className="btn-verde flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-center text-sm font-semibold text-white">
              <Check aria-hidden="true" size={15} /> {mensagemRodape}
            </p>
          )
        ) : acao ? (
          <OrderActionButton a={acao} variante={variante} />
        ) : null}
        <OrderActionsMenu
          order={o} variante={variante} context={context} setoresNoPedido={setoresNoPedido}
          origemDe={origemDe} haTxt={haTxt} numeroPedido={numeroPedido} metaSetor={metaSetor} itensDoSetor={itensDoSetor}
          podeCancelar={podeCancelar} onCancelar={onCancelar} onImprimir={onImprimir}
        />
      </div>
    </article>
  );
}
