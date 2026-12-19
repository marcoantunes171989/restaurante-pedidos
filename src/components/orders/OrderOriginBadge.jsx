import { Bike, UtensilsCrossed, Clock, MessageCircle } from "lucide-react";
import SeloIfood from "./SeloIfood";

const CLASSE_ORIGEM_WHATSAPP = "inline-flex items-center gap-1 rounded-full bg-[rgba(37,211,102,0.12)] px-1.5 py-0.5 text-[#137A3A]";
const CLASSE_ORIGEM_COMUM = "inline-flex items-center gap-1.5";

/**
 * Origem e tempo decorrido do pedido (tema claro). `origemDe(pedido)`, vindo de
 * OperacaoMobileView (App.jsx), resolve a origem real: "WhatsApp"
 * (tab_pedidos.origem, migration 247), "iFood", "Delivery" (externo) ou
 * "Mesa / QR". O WhatsApp ganha o verde do canal.
 */
export default function OrderOriginBadge({ origem, tempoTexto }) {
  const whatsapp = origem.l === "WhatsApp";
  // Ícone de cada origem: WhatsApp (conversa), Delivery (externo) ou Mesa / QR.
  const Icone = whatsapp ? MessageCircle : origem.l === "Delivery" ? Bike : UtensilsCrossed;
  return (
    <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pp-text-muted)]">
      {origem.l === "iFood" ? (
        <SeloIfood className="!text-[11px]" />
      ) : (
        <span className={whatsapp ? CLASSE_ORIGEM_WHATSAPP : CLASSE_ORIGEM_COMUM} data-origem={whatsapp ? "whatsapp" : undefined}>
          <Icone aria-hidden="true" size={13} />
          {origem.l}
        </span>
      )}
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
