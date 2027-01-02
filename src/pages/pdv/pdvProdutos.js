// Lançar produto no caixa: numa conta aberta (ou na comanda, depois do comprovante) e em venda nova.

// Módulos do PDV
import {
  chaveConta,
  itemDeProduto,
  itemPorPeso,
} from "./pdvHelpers";

/**
 * Coloca o item na lista: soma na linha igual (mesmo nome e preço, sem observação) ou cria outra.
 * Prato pesado nunca soma: cada pesagem é uma linha, para a conferência e a nota.
 */
export function juntarItem(itens, novo) {
  const lista = [...(itens || [])];
  const igual = itemPorPeso(novo) ? -1
    : lista.findIndex((it) => !itemPorPeso(it) && it.name === novo.name && Number(it.price) === Number(novo.price) && !it.observation);
  if (igual < 0) return { itens: [...lista, novo], index: lista.length };
  lista[igual] = { ...lista[igual], quantity: (Number(lista[igual].quantity) || 0) + (Number(novo.quantity) || 1) };
  return { itens: lista, index: igual };
}

const comandaDe = (opts) => String(opts.comanda || "").trim().toUpperCase();
const maisRecente = (pedidos) => [...pedidos].sort((a, b) => new Date(b.createdAtISO || 0) - new Date(a.createdAtISO || 0))[0];

export function acoesDeProduto({
  conta, pedidos, produtosBloqueados, fidelidadeAtiva, clienteIdentificado, editarItensPedido, criarPedidoCaixa, notify,
  setProcessando, setUltimoItemLancado, setModal, setAvisoCliente, setMesaLivreSel, setSelecionadaKey, sairDeVarios, setPainelMobile,
}) {
  async function gravando(acao) {
    setProcessando(true);
    try {
      return await acao();
    } finally {
      setProcessando(false);
    }
  }

  /** Depois do comprovante os itens impressos não mudam: o produto vai para a comanda informada. */
  async function lancarNaComanda(novo, comanda) {
    const pedidoComanda = pedidos.find((o) => String(o.command || "").toUpperCase() === comanda);
    if (pedidoComanda) {
      const { itens, index } = juntarItem(pedidoComanda.items, novo);
      if (await editarItensPedido(pedidoComanda.id, itens) === false) return false;
      setUltimoItemLancado({ orderId: pedidoComanda.id, index });
      return true;
    }
    const criado = await criarPedidoCaixa({
      table: conta.mesa, command: comanda, customer: conta.cliente, clienteTelefone: conta.telefone || null, items: [novo],
    });
    if (!criado) return false;
    setUltimoItemLancado({ orderId: criado.id, index: 0 });
    return true;
  }

  /** Sem comprovante: entra no pedido mais novo da conta. */
  async function lancarNaConta(novo) {
    if (!pedidos.length) {
      notify("error", "Nenhum pedido aberto nesta conta.");
      return false;
    }
    const alvo = maisRecente(pedidos);
    const { itens, index } = juntarItem(alvo.items, novo);
    if (await editarItensPedido(alvo.id, itens) === false) return false;
    setUltimoItemLancado({ orderId: alvo.id, index });
    return true;
  }

  /** Devolve true/false: a pesagem automática precisa saber se o prato entrou. */
  async function incluirProduto(produto, opts = {}) {
    const avisarEFalhar = (texto) => {
      notify("error", texto);
      return false;
    };
    if (!conta) return avisarEFalhar("Selecione uma conta para incluir o produto.");
    const comanda = comandaDe(opts);
    const novo = itemDeProduto(produto, opts.quantidade, opts.pesagem);
    return gravando(async () => {
      if (produtosBloqueados && !comanda) return avisarEFalhar("Informe a comanda do cliente para vincular a nova venda.");
      const entrou = produtosBloqueados ? await lancarNaComanda(novo, comanda) : await lancarNaConta(novo);
      if (!entrou) return false;
      notify("success", produtosBloqueados ? `${produto.name} vinculado à comanda ${comanda}.` : `${produto.name} incluído na conta.`);
      setModal(null);
      if (opts.pontuar && fidelidadeAtiva && !clienteIdentificado) {
        setModal("identificar");
        setAvisoCliente({ texto: "Identifique o cliente para pontuar nesta compra", tom: "text-[var(--pp-success)]" });
      }
      return true;
    });
  }

  /** Venda nova no balcão, numa comanda, sem conta escolhida antes. */
  async function criarVendaAvulsa(produto, opts = {}) {
    const comanda = comandaDe(opts);
    if (!comanda) {
      notify("error", "Informe a comanda para abrir a nova venda.");
      return false;
    }
    return gravando(async () => {
      const criado = await criarPedidoCaixa({
        table: "Balcão", command: comanda, customer: "Cliente", items: [itemDeProduto(produto, opts.quantidade, opts.pesagem)],
      });
      if (!criado) return false;
      setUltimoItemLancado({ orderId: criado.id, index: 0 });
      notify("success", `Venda aberta — comanda ${comanda}.`);
      setModal(null);
      setMesaLivreSel(null);
      setSelecionadaKey(chaveConta(criado));
      sairDeVarios();
      setPainelMobile("conta");
      return true;
    });
  }

  return { incluirProduto, criarVendaAvulsa };
}
