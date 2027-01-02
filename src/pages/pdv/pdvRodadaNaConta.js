// Lançamento em rodada numa conta aberta e edição das opções de um item já lançado.
import { escolhaDeItem, produtoDoItem, somarItem } from "./pdvEscolhasItem";

const maisRecente = (pedidos) => [...pedidos].sort((a, b) => new Date(b.createdAtISO || 0) - new Date(a.createdAtISO || 0))[0] || null;

/** O pedido onde entram os itens e de onde vêm mesa/comanda da nova rodada (null se a conta não tem pedido). */
export function pedidoAlvoDoLancamento(pedidos = []) {
  return maisRecente(pedidos);
}

/** Dá para mandar a rodada à cozinha: conta de salão/balcão com comanda (entrega/retirada segue o fluxo próprio). */
export function contaAceitaCozinha(conta, pedidos = []) {
  return !!conta && !conta.externo && !conta.multiPagamento && !!pedidoAlvoDoLancamento(pedidos)?.command;
}

export function acoesDeRodada({
  conta, pedidos, orders, products, produtosBloqueados, avisoBloqueio, pagos = [],
  fidelidadeAtiva, clienteIdentificado,
  editarItensPedido, criarPedidoCaixa, notify, auditar,
  setProcessando, setUltimoItemLancado, setModal, setAvisoCliente, voltarAoMapa,
  itemEditando, setItemEditando,
}) {
  const avisarIdentificar = () => {
    setModal("identificar");
    setAvisoCliente({ texto: "Identifique o cliente para pontuar nesta compra", tom: "text-[var(--pp-success)]" });
  };

  /**
   * cozinha: grava os itens como NOVO pedido da mesma mesa/comanda (a cozinha recebe só eles) e volta ao mapa.
   * sem cozinha: ajuste de conta, soma ao pedido mais novo e não gera ticket.
   */
  async function lancarItensNaConta(itens, { cozinha = false, pontuar = false } = {}) {
    if (!conta || !itens?.length) return;
    const alvo = pedidoAlvoDoLancamento(pedidos);
    if (!alvo) { notify("error", "Nenhum pedido aberto nesta conta."); return; }
    const querIdentificar = pontuar && fidelidadeAtiva && !clienteIdentificado;
    setProcessando(true);
    try {
      if (cozinha) {
        const mesa = alvo.table || conta.mesa;
        const criado = await criarPedidoCaixa({
          table: mesa, command: alvo.command, customer: conta.cliente, clienteTelefone: conta.telefone || null, items: itens,
        });
        if (!criado) return;
        notify("success", `Enviado à cozinha — ${mesa}.`);
        // Identificar o cliente precisa da conta aberta: só sai do lançamento depois.
        if (querIdentificar) avisarIdentificar(); else voltarAoMapa();
        return;
      }
      let lista = [...(alvo.items || [])];
      let ultimo = 0;
      for (const it of itens) {
        const r = somarItem(lista, it);
        lista = r.itens;
        ultimo = r.indice;
      }
      if (await editarItensPedido(alvo.id, lista) === false) return;
      setUltimoItemLancado({ orderId: alvo.id, index: ultimo });
      notify("success", itens.length === 1 ? `${itens[0].name} incluído na conta.` : `${itens.length} itens incluídos na conta.`);
      setModal(null);
      if (querIdentificar) avisarIdentificar();
    } finally {
      setProcessando(false);
    }
  }

  /** Abre as opções de um item que já está na conta. */
  function pedirEdicaoItem(orderId, index) {
    if (produtosBloqueados) { notify("error", avisoBloqueio); return; }
    const item = (orders || []).find((o) => o.id === orderId)?.items?.[index];
    if (!item) return;
    if (pagos.some((p) => p.nome === item.name && Number(p.preco) === Number(item.price))) {
      notify("error", `${item.name} já tem parte paga. Estorne o pagamento parcial antes de editar.`);
      return;
    }
    const produto = produtoDoItem(item, products);
    if (!produto) { notify("error", "Este produto não está mais no cadastro. Remova o item e lance de novo."); return; }
    setItemEditando({ orderId, index, produto, inicial: escolhaDeItem(item) });
  }

  async function salvarEdicaoItem(novo) {
    if (!itemEditando) return;
    const { orderId, index } = itemEditando;
    const pedido = (orders || []).find((o) => o.id === orderId);
    if (!pedido?.items?.[index]) { setItemEditando(null); return; }
    const itens = [...pedido.items];
    const antigo = itens[index];
    itens[index] = novo;
    setProcessando(true);
    try {
      if (await editarItensPedido(orderId, itens) === false) return;
      auditar("editar_opcoes_item_conta", "pedido", orderId, { produto: novo.name, de: antigo.price, para: novo.price });
      setUltimoItemLancado({ orderId, index });
      notify("success", `${novo.name} atualizado.`);
      setItemEditando(null);
    } finally {
      setProcessando(false);
    }
  }

  return { lancarItensNaConta, pedirEdicaoItem, salvarEdicaoItem };
}
