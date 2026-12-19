// Pedaços compartilhados pelas telas operacionais (Pedidos, Cozinha, Bar e Caixa).

/** Seção branca arredondada que envolve o fluxo/lista de cada tela operacional. */
export const CLASSE_SECAO_OPERACIONAL =
  "mt-6 rounded-[22px] border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 shadow-[0_1px_2px_rgba(43,35,32,0.04),0_4px_16px_rgba(43,35,32,0.04)] md:p-6";

/** Variante visual do card (novo | preparo | pronto) a partir do status do pedido. */
export function variantePorStatus(pedido) {
  if (pedido.status === "received") return "novo";
  if (pedido.status === "preparing") return "preparo";
  return "pronto";
}

/** "3 de 10" quando há busca, senão só o total. */
export function textoContagemDePedidos({ termo, filtrados, total }) {
  const quantidade = termo ? filtrados : total;
  const contagem = termo ? `${filtrados} de ${total}` : total;
  return `${contagem} ${quantidade === 1 ? "pedido ativo" : "pedidos ativos"}`;
}
