// Selo "WhatsApp" para pedidos feitos pela conversa (tab_pedidos.origem = 'whatsapp').
export default function SeloWhatsapp({ className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-[rgba(37,211,102,0.35)] bg-[rgba(37,211,102,0.12)] px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-[#137A3A] ${className}`}
      title="Pedido feito pelo WhatsApp" data-testid="selo-whatsapp">
      <span aria-hidden="true">💬</span> WhatsApp
    </span>
  );
}
