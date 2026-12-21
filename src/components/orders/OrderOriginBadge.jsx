import { Bike, UtensilsCrossed, Clock, MessageCircle } from "lucide-react";
import SeloIfood from "./SeloIfood";

const CLASSE_ORIGEM_WHATSAPP = "inline-flex items-center gap-1 rounded-full bg-[rgba(37,211,102,0.12)] px-1.5 py-0.5 text-[#137A3A]";
const CLASSE_ORIGEM_COMUM = "inline-flex items-center gap-1.5";

// Origem e tempo decorrido do pedido (tema claro). A origem real vem de
// `origemDe(pedido)` (OperacaoMobileView, App.jsx): "WhatsApp"
// (tab_pedidos.origem, migration 247), "iFood", "Delivery" (externo) ou
// "Mesa / QR". No WhatsApp o selo usa o verde do canal.
export default function OrderOriginBadge({ origem, tempoTexto }) {
  const rotuloDaOrigem = origem.l;
  const whatsapp = rotuloDaOrigem === "WhatsApp";
  // Ícone de cada origem: WhatsApp (conversa), Delivery (externo) ou Mesa / QR.
  let Icone = UtensilsCrossed;
  if (whatsapp) Icone = MessageCircle;
  else if (rotuloDaOrigem === "Delivery") Icone = Bike;

  const seloDaOrigem = rotuloDaOrigem === "iFood" ? (
    <SeloIfood className="!text-[11px]" />
  ) : (
    <span className={whatsapp ? CLASSE_ORIGEM_WHATSAPP : CLASSE_ORIGEM_COMUM} data-origem={whatsapp ? "whatsapp" : undefined}>
      <Icone size={13} aria-hidden="true" />
      {rotuloDaOrigem}
    </span>
  );
  const blocoDoTempo = tempoTexto && (
    <>
      <span className="text-[var(--pp-border)]" aria-hidden="true">·</span>
      <Clock size={12} aria-hidden="true" />
      <span className="tabular-nums">{tempoTexto}</span>
    </>
  );

  return (
    <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pp-text-muted)]">
      {seloDaOrigem}
      {blocoDoTempo}
    </span>
  );
}
