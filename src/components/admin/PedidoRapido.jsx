import { useEffect } from "react";
import { X } from "lucide-react";
import { identificacaoPedido, telefoneMascarado } from "../../lib/numeroPedido";
import { canalDoPedido, totalPedido } from "../../lib/relatorios/analiseVendas";
import { formatCurrency, rotuloStatusPedido } from "../../pages/pdv/pdvHelpers";
import { palavrasDaEntrega } from "../../lib/buscaPedido";

/** Situação da entrega em texto curto para a equipe ("Em rota com Carlos"). */
function textoEntrega(o) {
  if (o?.entregueClienteEmISO) return `Entrega confirmada com o código${o.entregadorNome ? ` · ${o.entregadorNome}` : ""}`;
  if (o?.saiuEntregaEmISO) return `Em rota${o.entregadorNome ? ` com ${o.entregadorNome}` : ""}`;
  if (palavrasDaEntrega(o)) return `Despachado${o.entregadorNome ? ` com ${o.entregadorNome}` : ""}`;
  return "";
}

const LINHA = "flex items-start justify-between gap-3 py-1.5 text-[13px]";

/**
 * Resumo rápido de um pedido (somente leitura), aberto pela busca rápida (Ctrl K) do admin.
 * Mostra o que a equipe precisa para identificar o pedido; as ações continuam nas telas de operação.
 */
export default function PedidoRapido({ pedido, onFechar }) {
  useEffect(() => {
    const aoTecla = (e) => { if (e.key === "Escape") onFechar?.(); };
    window.addEventListener("keydown", aoTecla);
    return () => window.removeEventListener("keydown", aoTecla);
  }, [onFechar]);
  if (!pedido) return null;
  const st = rotuloStatusPedido(pedido.status);
  const pago = pedido.paymentStatus === "paid";
  const entrega = textoEntrega(pedido);
  const tel = telefoneMascarado(pedido.clienteTelefone);
  const quando = pedido.createdAtISO ? new Date(pedido.createdAtISO).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : pedido.createdAt;
  return (
    <div className="fixed inset-0 z-[125] flex items-start justify-center bg-[#012E46]/55 px-3 pt-[8vh] backdrop-blur-sm" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label="Resumo do pedido" data-testid="pedido-rapido" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#012E46]/15 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="pp-titulo-item text-sm font-semibold text-[#012E46]">{identificacaoPedido(pedido, { dia: true })}</h2>
            <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">{canalDoPedido(pedido)} · {quando}</p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded-lg p-1 text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]"><X size={16} /></button>
        </div>
        <div className="space-y-2 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${st.chip}`}>{st.label}</span>
            <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${pago ? "bg-[#DFF3E6] text-[#1F7A3D]" : "bg-[#FCE8D4] text-[#012E46]"}`}>{pago ? "Pago" : "Em aberto"}</span>
            {entrega && <span className="rounded-md bg-[#E0F0F4] px-2 py-0.5 text-[10px] font-semibold text-[#012E46]">{entrega}</span>}
          </div>
          <dl className="divide-y divide-[var(--pp-border)]">
            {pedido.customer && <div className={LINHA}><dt className="text-[var(--pp-text-muted)]">Cliente</dt><dd className="font-medium text-[var(--pp-text)]">{pedido.customer}</dd></div>}
            {tel && <div className={LINHA}><dt className="text-[var(--pp-text-muted)]">Telefone</dt><dd className="font-medium text-[var(--pp-text)]">{tel}</dd></div>}
            {(pedido.pagamentoForma || pedido.pagamentoMomento) && (
              <div className={LINHA}><dt className="text-[var(--pp-text-muted)]">Pagamento</dt><dd className="text-right font-medium text-[var(--pp-text)]">{[pedido.pagamentoForma, pedido.pagamentoMomento].filter(Boolean).join(" · ")}</dd></div>
            )}
          </dl>
          <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]" aria-label="Itens do pedido">
            {(pedido.items || []).map((it, i) => (
              <li key={i} className="flex justify-between gap-3 px-3 py-1.5 text-[13px]">
                <span className="min-w-0"><span className="font-semibold text-[#012E46]">{it.quantity}x</span> {it.name}{it.observation ? <span className="block text-[11px] text-[var(--pp-text-muted)]">{it.observation}</span> : null}</span>
                <span className="shrink-0 tabular-nums text-[var(--pp-text-body)]">{formatCurrency((Number(it.price) || 0) * (Number(it.quantity) || 0))}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-t border-[var(--pp-border)] pt-2">
            <span className="text-[13px] font-semibold text-[var(--pp-text)]">Total</span>
            <span className="text-[15px] font-semibold tabular-nums text-[#012E46]">{formatCurrency(totalPedido(pedido))}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
