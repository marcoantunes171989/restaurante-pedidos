import { Bike, UtensilsCrossed, Clock, MessageCircle } from "lucide-react";
import SeloIfood from "./SeloIfood";

// ════════════════════════════════════════════════════════════
//  Origem + tempo decorrido do pedido (tema claro). `origemDe(o)` (prop
//  vinda de OperacaoMobileView/App.jsx) resolve a origem real do pedido:
//  "WhatsApp" (feito na conversa — tab_pedidos.origem, migration 247),
//  "Delivery" (externo) ou "Mesa / QR". Só trocamos o emoji (org.ic) por um
//  ícone lucide equivalente; WhatsApp ganha o verde do canal.
// ════════════════════════════════════════════════════════════
export default function OrderOriginBadge({ origem, tempoTexto }) {
  const whatsapp = origem.l === "WhatsApp";
  const Icon = whatsapp ? MessageCircle : origem.l === "Delivery" ? Bike : UtensilsCrossed;
  return (
    <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pp-text-muted)]">
      {origem.l === "iFood" ? <SeloIfood className="!text-[11px]" /> : <span className={whatsapp ? "inline-flex items-center gap-1 rounded-full bg-[rgba(37,211,102,0.12)] px-1.5 py-0.5 text-[#137A3A]" : "inline-flex items-center gap-1.5"}
        data-origem={whatsapp ? "whatsapp" : undefined}>
        <Icon aria-hidden="true" size={13} />
        {origem.l}
      </span>}
      {tempoTexto && (
        <>
          <span aria-hidden="true" className="text-[var(--pp-border)]">·</span>
          <Clock aria-hidden="true" size={12} />
          <span className="tabular-nums">{tempoTexto}</span>
        </>
      )}
    </span>
  );
}
