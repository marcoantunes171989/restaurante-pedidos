// Cancelar um item da conta: pede a confirmação e, com o PIN do supervisor já conferido, retira,
// registra na auditoria e deixa o item riscado na tela.

/**
 * `pedir` abre a confirmação; `confirmar` roda depois do PIN. Quem tira o item de verdade é
 * `alterarQtdItem` (quantidade 0): se ele recusar, nada é registrado e a janela continua aberta.
 */
export function exclusaoDeItem({
  orders, produtosBloqueados, conta, pendente, alterarQtdItem, notify, auditar,
  setPendente, setProcessando, setItensCancelados,
}) {
  function pedirExclusaoItem(orderId, index) {
    if (produtosBloqueados) {
      notify("error", "Comprovante emitido — exclusão dos itens atuais bloqueada.");
      return;
    }
    const itens = orders.find((o) => o.id === orderId)?.items || [];
    const item = itens[index];
    if (!item) return;
    if (itens.length <= 1) {
      notify("error", "A conta precisa de ao menos um produto. Para desfazer a venda, use \"Cancelar conta\".");
      return;
    }
    setPendente({ orderId, index, name: item.name, quantity: Number(item.quantity) || 1, price: Number(item.price) || 0 });
  }

  async function confirmarExclusaoItem(autorizadoPor = null) {
    if (!pendente || !conta) return;
    const { orderId, index, name, quantity, price } = pendente;
    setProcessando(true);
    try {
      if (await alterarQtdItem(orderId, index, 0, { autorizado: true }) === false) return;
      auditar("excluir_produto_conta", "pedido", orderId, {
        mesa: conta.mesa,
        produto: name,
        quantidade: quantity,
        valor: (Number(price) || 0) * (Number(quantity) || 0),
        comandas: conta.comandas,
        ...(autorizadoPor ? { autorizadoPor: autorizadoPor.nome, autorizadoPorId: autorizadoPor.id } : {}),
      });
      // Só o registro visual: o item já saiu da conta e não entra em total nem em nota.
      const riscado = { name, quantity, price, autorizadoPor: autorizadoPor?.nome || null, canceladoEmISO: new Date().toISOString() };
      setItensCancelados((atual) => ({ ...atual, [conta.key]: [...(atual[conta.key] || []), riscado] }));
      notify("success", `${name} removido da conta.`);
      setPendente(null);
    } finally {
      setProcessando(false);
    }
  }

  return { pedirExclusaoItem, confirmarExclusaoItem };
}
