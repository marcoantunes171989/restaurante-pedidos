import { MessageCircle } from "lucide-react";
// Selo "WhatsApp" para pedidos feitos pela conversa (tab_pedidos.origem = 'whatsapp').
export default function SeloWhatsapp({ className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-[rgba(37,211,102,0.35)] bg-[rgba(37,211,102,0.12)] px-1.5 py-0.5 text-xs font-semibold normal-case tracking-normal text-[#137A3A] ${className}`}
      title="Pedido feito pelo WhatsApp" data-testid="selo-whatsapp">
      <MessageCircle className="h-3 w-3 shrink-0" aria-hidden="true" /> WhatsApp
    </span>
  );
}
