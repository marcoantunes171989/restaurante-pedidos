import OperationalHeader from "../OperationalHeader";

// Cabeçalho das telas de lista do operacional (Pedidos, Cozinha, Bar e Caixa):
// um invólucro fino sobre o OperationalHeader, que guarda o markup. Aqui só se
// fixam as opções desta variante: com a marca e com sino + configurações de
// notificação. A busca por pedido/cliente saiu do operacional; props de busca
// que os pais ainda passem são ignoradas pelo OperationalHeader.
export default function OrdersHeader(props) {
  return <OperationalHeader {...props} comLogo comNotificacoes />;
}
