// Cancelar um item da conta: pede a confirmação e, com o PIN do supervisor já conferido, retira,
// registra na auditoria e deixa o item riscado na tela.

// Módulos do PDV
import {
  alterarDaConta,
  dadosDoAutorizador,
} from "./pdvPainelCaixa";
import { centavosDoItem } from "../../lib/valorDoItem.js";

/**
 * `pedir` abre a confirmação; `confirmar` roda depois do PIN. Quem tira o item de verdade é
 * `alterarQtdItem` (quantidade 0): se ele recusar, nada é registrado e a janela continua aberta.
 */
export function exclusaoDeItem({
  orders, produtosBloqueados, conta, pendente, alterarQtdItem, notify, auditar,
  setPendente, setProcessando, setItensCancelados,
}) {
  function pedirExclusaoItem(orderId, index) {
    if (produtosBloqueados) return notify("error", "Comprovante emitido — exclusão dos itens atuais bloqueada.");
    const itensDoPedido = orders.find((pedido) => pedido.id === orderId)?.items || [];
    const alvo = itensDoPedido[index];
    if (!alvo) return undefined;
    if (itensDoPedido.length <= 1) {
      return notify("error", "A conta precisa de ao menos um produto. Para desfazer a venda, use \"Cancelar conta\".");
    }
    const quantity = Number(alvo.quantity) || 1;
    const price = Number(alvo.price) || 0;
    return setPendente({ orderId, index, name: alvo.name, quantity, price });
  }

  async function confirmarExclusaoItem(autorizadoPor = null) {
    if (!pendente || !conta) return;
    const { orderId, index, name, quantity, price } = pendente;
    setProcessando(true);
    try {
      if (await alterarQtdItem(orderId, index, 0, { autorizado: true }) === false) return;
      const valorRemovido = centavosDoItem(price, quantity) / 100;
      auditar("excluir_produto_conta", "pedido", orderId, {
        mesa: conta.mesa,
        produto: name,
        quantidade: quantity,
        valor: valorRemovido,
        comandas: conta.comandas,
        ...dadosDoAutorizador(autorizadoPor),
      });
      // Só o registro visual: o item já saiu da conta e não entra em total nem em nota.
      const riscado = { name, quantity, price, autorizadoPor: autorizadoPor?.nome || null, canceladoEmISO: new Date().toISOString() };
      setItensCancelados(alterarDaConta(conta.key, (lista) => [...(lista || []), riscado]));
      notify("success", `${name} removido da conta.`);
      setPendente(null);
    } finally {
      setProcessando(false);
    }
  }

  return { pedirExclusaoItem, confirmarExclusaoItem };
}
