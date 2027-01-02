// Cor de destaque de cada etapa do pedido, com a mesma semântica de
// OrderStatusBadge.jsx (info = recebido, warning = em preparo, success =
// pronto; docs/design-tokens.md). Fica em arquivo próprio, sem componentes,
// para não misturar exports de constante e de componente no mesmo módulo.
export const STATUS_ACCENT = {
  novo: "var(--pp-petroleo)",
  preparo: "var(--pp-warning)",
  pronto: "var(--pp-success)",
};
