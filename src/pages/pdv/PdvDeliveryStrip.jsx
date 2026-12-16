import { Bike, CheckSquare, Clock, Layers, MapPin, Package, Square } from "lucide-react";
import { formatCurrency, tempoAbertoISO } from "./pdvHelpers";
import { rotuloNumeroPedido } from "../../lib/numeroPedido";
import OrdersBusca from "../../components/orders/OrdersBusca";
import { pedidoCombinaBuscaCompleta } from "../../lib/buscaPedido";
import { useBuscaPersistida } from "../../lib/useBuscaPersistida";

const STATUS_META = {
  received: { label: "Recebido", chip: "bg-[#E0F0F4] text-[#012E46]" },
  preparing: { label: "Em preparo", chip: "bg-[#FCE8D4] text-[#012E46]" },
  ready: { label: "Pronto", chip: "bg-[#DFF3E6] text-[#1F7A3D]" },
  delivered: { label: "Em rota", chip: "bg-[#EDF0F4] text-[#52606D]" },
};

// Quadro de 4 colunas da seção 3.3 da V3 — mesmos 4 status que o pedido já
// tem (received/preparing/ready/delivered); "delivered" aqui é "saiu para
// entrega com o entregador", não "já entregue ao cliente" (pedido pago sai
// da lista de "em andamento" antes disso).
const COLUNAS = [
  { status: "received", titulo: "Novos" },
  { status: "preparing", titulo: "Em preparo" },
  { status: "ready", titulo: "Pronto" },
  { status: "delivered", titulo: "Em rota" },
];

function mediaMinutos(pedidos, agora) {
  const comTempo = pedidos.filter((p) => p.createdAtISO);
  if (!comTempo.length) return null;
  const soma = comTempo.reduce((s, p) => s + Math.max(0, (agora.getTime() - new Date(p.createdAtISO).getTime()) / 60000), 0);
  return Math.round(soma / comTempo.length);
}

/**
 * Canal Delivery — quadro de 4 colunas (Novos/Em preparo/Pronto/Em rota, seção 3.3
 * da V3). Com "Pagar vários" ativo, o operador marca vários pedidos (de qualquer
 * coluna) e soma o pagamento.
 */
export default function PdvDeliveryStrip({
  pedidos = [],
  selecionadoId,
  selecionadosIds = [],
  multiAtivo = false,
  onSelecionar,
  onToggleMulti,
  agora,
}) {
  const [busca, setBusca] = useBuscaPersistida("pdv-delivery");
  const todos = pedidos;
  pedidos = pedidos.filter((p) => pedidoCombinaBuscaCompleta(p, busca));
  const idsMulti = new Set(selecionadosIds);
  const selecionados = multiAtivo
    ? pedidos.filter((p) => idsMulti.has(p.id))
    : [];
  const somaSel = selecionados.reduce((s, p) => s + (Number(p.total) || 0), 0);
  const tempoMedio = mediaMinutos(pedidos, agora || new Date());

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 pb-2">
        <h2 className="text-[13px] font-semibold text-[var(--pp-text)]">
          Delivery em andamento
          <span className="ml-1.5 font-semibold text-[var(--pp-text-muted)]">{busca.trim() ? `${pedidos.length} de ${todos.length}` : pedidos.length}</span>
          {tempoMedio != null && (
            <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--pp-text-muted)]">
              <Clock size={10} aria-hidden="true" /> tempo médio {tempoMedio}min
            </span>
          )}
        </h2>
        <button
          type="button"
          onClick={() => onToggleMulti?.(!multiAtivo)}
          aria-pressed={multiAtivo}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
            multiAtivo
              ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]"
              : "border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] hover:border-[var(--pp-primary)]"
          }`}
        >
          <Layers size={13} aria-hidden="true" />
          {multiAtivo ? "Pagar vários · ativo" : "Pagar vários"}
        </button>
      </div>

      {todos.length > 0 && <OrdersBusca valor={busca} onChange={setBusca} chips={false} className="mb-2" placeholder="Buscar delivery por Pedido Nº, cliente, telefone, pix, item…" />}

      {multiAtivo && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pp-primary)]/35 bg-[var(--pp-primary-soft)] px-2.5 py-1.5">
          <p className="text-[11px] font-semibold text-[var(--pp-primary-text)]">
            {selecionados.length === 0
              ? "Toque nos pedidos para somar no mesmo pagamento"
              : `${selecionados.length} ${selecionados.length === 1 ? "pedido" : "pedidos"} selecionados`}
          </p>
          <p className="text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">
            {formatCurrency(somaSel)}
          </p>
        </div>
      )}

      {pedidos.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--pp-border)] bg-[var(--pp-surface)] px-4 py-6 text-center text-[12px] text-[var(--pp-text-muted)]">
          {todos.length > 0 ? "Nenhum pedido delivery com essa busca." : "Nenhum pedido delivery em andamento."}
        </p>
      ) : (
        <div className="grid min-h-0 flex-1 auto-cols-[minmax(200px,1fr)] grid-flow-col gap-2 overflow-x-auto overscroll-contain pb-1">
          {COLUNAS.map((col) => {
            const itensColuna = pedidos.filter((p) => p.status === col.status);
            return (
              <div key={col.status} className="flex min-h-0 min-w-[200px] flex-col overflow-hidden rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)]">
                <div className="flex shrink-0 items-center justify-between gap-1 border-b border-[var(--pp-border)] px-2 py-1.5">
                  <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-body)]">{col.titulo}</span>
                  <span className="shrink-0 rounded-full bg-[var(--pp-surface)] px-1.5 py-0.5 text-[9px] font-semibold tabular-nums text-[var(--pp-text-muted)]">{itensColuna.length}</span>
                </div>
                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-1.5">
                  {itensColuna.length === 0 ? (
                    <p className="px-1 py-3 text-center text-[10px] text-[var(--pp-text-muted)]">—</p>
                  ) : itensColuna.map((p) => (
                    <CardDelivery
                      key={p.id}
                      pedido={p}
                      agora={agora}
                      multiAtivo={multiAtivo}
                      selecionado={multiAtivo ? idsMulti.has(p.id) : selecionadoId === p.id}
                      onSelecionar={onSelecionar}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CardDelivery({ pedido: p, agora, multiAtivo, selecionado, onSelecionar }) {
  const Icon = /entrega/i.test(p.table || "") ? Bike : /retirada/i.test(p.table || "") ? Package : MapPin;
  const status = STATUS_META[p.status] || { label: p.status, chip: "bg-[var(--pp-bg)] text-[var(--pp-text-body)]" };
  const itens = (p.items || []).map((it) => `${it.quantity}x ${it.name}`).join(" · ");
  const tempo = tempoAbertoISO(p.createdAtISO, agora);
  const CheckIcon = selecionado ? CheckSquare : Square;
  return (
    <button
      type="button"
      onClick={() => onSelecionar?.(p)}
      data-testid="delivery-card"
      className={`flex w-full flex-col gap-1 rounded-lg border bg-[var(--pp-surface)] p-2 text-left transition active:scale-[0.99] ${
        selecionado ? "border-[var(--pp-primary)] shadow-[0_0_0_2px_var(--pp-primary-soft)]" : "border-[var(--pp-border)] hover:border-[var(--pp-primary)]"
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex min-w-0 items-center gap-1">
          {multiAtivo && (
            <CheckIcon
              size={14}
              className={`shrink-0 ${selecionado ? "text-[var(--pp-primary-text)]" : "text-[var(--pp-text-muted)]"}`}
              aria-hidden="true"
            />
          )}
          <span className="truncate text-[10px] font-semibold text-[var(--op-nav-accent)]">{rotuloNumeroPedido(p)}</span>
        </span>
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${status.chip}`}>
          {status.label}
        </span>
      </div>

      <p className="truncate text-[12px] font-semibold text-[var(--pp-text)]">{p.customer || "Cliente"}</p>

      <p className="line-clamp-2 text-[10px] font-semibold leading-snug text-[var(--pp-text-muted)]">
        {itens || "Sem itens lançados"}
      </p>

      <div className="mt-auto flex items-center justify-between gap-2 pt-0.5">
        <span className="inline-flex min-w-0 items-center gap-1 text-[9px] font-semibold text-[var(--pp-text-muted)]">
          <Icon size={10} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{p.table || "Delivery"}</span>
          {tempo && (
            <>
              <Clock size={10} className="ml-0.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{tempo}</span>
            </>
          )}
        </span>
        <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.total)}</span>
      </div>
    </button>
  );
}
