import { ShoppingBag } from "lucide-react";
// Selo "iFood" para pedidos vindos do iFood (tab_pedidos.origem = 'ifood', migration 345).
export default function SeloIfood({ className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-[rgba(234,29,44,0.35)] bg-[rgba(234,29,44,0.1)] px-1.5 py-0.5 text-xs font-semibold normal-case tracking-normal text-[#B3141F] ${className}`}
      title="Pedido do iFood" data-testid="selo-ifood">
      <ShoppingBag className="h-3 w-3 shrink-0" aria-hidden="true" /> iFood
    </span>
  );
}
