// Selo "iFood" para pedidos vindos do iFood (tab_pedidos.origem = 'ifood', migration 345).
export default function SeloIfood({ className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-[rgba(234,29,44,0.35)] bg-[rgba(234,29,44,0.1)] px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-[#B3141F] ${className}`}
      title="Pedido do iFood" data-testid="selo-ifood">
      <span aria-hidden="true">🛍️</span> iFood
    </span>
  );
}
