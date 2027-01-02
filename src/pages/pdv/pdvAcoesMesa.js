// Ações da conta que não mexem em dinheiro: cliente, transferir, juntar e separar mesas,
// e o que essas janelas mostram (itens, observações e histórico do dia).

// Módulos do PDV
import {
  categoriaDaConta,
  ehMesaBalcao,
  ehPedidoExterno,
  numeroMesaDe,
} from "./pdvHelpers";
import { separacaoAtingeParteJaPaga } from "./pdvCaixaApoio";

// ── O que as janelas mostram ────────────────────────────────────────

/** Uma linha por item dos pedidos, com o endereço (pedido + posição) usado para mexer nele. */
export function itensDosPedidos(pedidos) {
  return pedidos.flatMap((pedido) => (pedido.items || []).map((item, index) => ({
    key: `${pedido.id}-${index}`,
    orderId: pedido.id,
    index,
    productId: item.productId,
    name: item.name,
    quantity: item.quantity,
    price: item.price,
    selectedIngredients: item.selectedIngredients,
    removedIngredients: item.removedIngredients,
    extraIngredients: item.extraIngredients,
    observation: item.observation,
    selectedOptions: item.selectedOptions,
  })));
}

export const observacoesDosItens = (pedidos) => pedidos.flatMap((pedido) => (pedido.items || [])
  .filter((item) => item.observation)
  .map((item) => `${item.quantity}x ${item.name}: ${item.observation}`));

/**
 * Pedidos da mesa para o histórico, do mais novo para o mais antigo. Pago em outro dia fica de fora.
 * Em comanda de balcão vale só a própria comanda, não o balcão inteiro.
 */
export function historicoDaMesa(conta, orders, hoje = new Date()) {
  if (!conta || conta.externo) return [];
  const numero = numeroMesaDe(conta.mesa);
  const balcao = ehMesaBalcao(conta.mesa);
  const dia = hoje.toDateString();
  const ehDaConta = (o) => (balcao
    ? conta.comandas.includes(o.command)
    : numeroMesaDe(o.table) === numero || o.table === conta.mesa);
  const pagoEmOutroDia = (o) => {
    const quando = o.updatedAtISO || o.createdAtISO;
    return !!quando && o.paymentStatus === "paid" && new Date(quando).toDateString() !== dia;
  };
  const criadoEm = (o) => new Date(o.createdAtISO || 0);
  return orders
    .filter((o) => !ehPedidoExterno(o) && o.status !== "cancelled" && ehDaConta(o) && !pagoEmOutroDia(o))
    .sort((a, b) => criadoEm(b) - criadoEm(a));
}

// ── Estado guardado por conta ───────────────────────────────────────

/** Atualizador de estado que tira uma conta do mapa (sem mudança, devolve o mesmo objeto). */
export const semConta = (chave) => (atual) => {
  if (!(chave in atual)) return atual;
  const proximo = { ...atual };
  delete proximo[chave];
  return proximo;
};

/** Conta impressa continua sem aceitar produto novo na mesa para onde foi. */
const bloqueioAoTransferir = (origem, destino) => (atual) => {
  const proximo = { ...atual };
  if (atual[origem]) {
    delete proximo[origem];
    proximo[destino] = true;
  }
  return proximo;
};

/** Se qualquer uma das mesas juntadas estava bloqueada, a que ficou também fica. */
const bloqueioAoJuntar = (juntadas, destino) => (atual) => {
  const proximo = { ...atual };
  let bloqueada = false;
  for (const { key } of juntadas) {
    if (proximo[key]) {
      bloqueada = true;
      delete proximo[key];
    }
  }
  if (bloqueada) proximo[destino] = true;
  return proximo;
};

export function fraseDaJuntada(mesas, destino) {
  const varias = mesas.length > 1;
  const nomes = varias ? `${mesas.slice(0, -1).join(", ")} e ${mesas.at(-1)}` : mesas[0];
  return `${nomes} ${varias ? "juntadas" : "juntada"} na ${destino}.`;
}

// ── Ações ───────────────────────────────────────────────────────────

/**
 * As ações com a conta da tela. Enquanto uma grava, `setProcessando(true)`; quando o
 * sistema recusa (devolve `false`), a janela fica aberta para o operador tentar de novo.
 */
export function acoesDaMesa({
  contaSel, pedidosSel, contasAbertas, pagamentosPorConta, jaPago = null,
  atualizarClientePedidos, transferirMesaPedidos, separarItensPedidos, notify, auditar, setAvisoCliente,
  setProcessando, setModal, setSelecionadaKey,
  setAjustePorConta, setCupomPorConta, setItensCanceladosPorConta, setBloqueioProdutos,
}) {
  const idsDaConta = () => pedidosSel.map((o) => o.id);

  async function gravando(acao) {
    setProcessando(true);
    try {
      await acao();
    } finally {
      setProcessando(false);
    }
  }

  /** Roda a ação só quando há conta selecionada. */
  const comContaSelecionada = (acao) => async (...args) => {
    if (!contaSel) return;
    await acao(...args);
  };

  const salvarCliente = comContaSelecionada(async ({ customer, clienteTelefone }) => {
    await gravando(async () => {
      if (await atualizarClientePedidos(idsDaConta(), { customer, clienteTelefone }) === false) return;
      setModal(null);
    });
  });

  /** Identifica o cliente no pagamento, o que libera acumular e resgatar pontos. */
  const identificarCliente = comContaSelecionada(async ({ nome, telefone, jaCadastrado }) => {
    const frase = jaCadastrado ? "Cliente identificado" : "Cliente cadastrado com sucesso";
    await gravando(async () => {
      if (await atualizarClientePedidos(idsDaConta(), { customer: nome, clienteTelefone: telefone }) === false) return;
      setModal(null);
      setAvisoCliente({ texto: `${frase} · ${nome}`, tom: "text-[var(--pp-success)]" });
      notify("success", `${frase}.`);
    });
  });

  const confirmarTransferencia = comContaSelecionada(async (destino) => {
    const origem = contaSel.key;
    if (pagamentosPorConta[origem]?.length) {
      notify("error", "Esta conta já tem pagamento lançado. Estorne o pagamento antes de transferir.");
      return;
    }
    await gravando(async () => {
      if (await transferirMesaPedidos(idsDaConta(), destino) === false) return;
      // Desconto, cupom e itens riscados não podem ficar na mesa antiga para o próximo cliente.
      if (origem !== destino) {
        for (const limpar of [setAjustePorConta, setCupomPorConta, setItensCanceladosPorConta]) limpar(semConta(origem));
      }
      setBloqueioProdutos(bloqueioAoTransferir(origem, destino));
      setSelecionadaKey(destino);
      setModal(null);
    });
  });

  async function confirmarJuntada(chaves) {
    if (!contaSel || !Array.isArray(chaves) || !chaves.length) return;
    const origens = contasAbertas.filter((c) => chaves.includes(c.key) && categoriaDaConta(c) === "mesa");
    if (!origens.length) return;
    await gravando(async () => {
      // Uma mesa por vez: na primeira recusa para, e avisa o que ficou para trás.
      const juntadas = [];
      for (const origem of origens) {
        const ok = await transferirMesaPedidos(origem.pedidos.map((o) => o.id), contaSel.mesa, { silencioso: true });
        if (ok === false) break;
        juntadas.push(origem);
      }
      if (juntadas.length) {
        setBloqueioProdutos(bloqueioAoJuntar(juntadas, contaSel.key));
        const mesas = juntadas.map((c) => c.mesa);
        auditar("juntar_mesas", "pedido", juntadas[0].pedidos[0]?.id ?? null, {
          destino: contaSel.mesa,
          origens: mesas,
          pedidos: juntadas.reduce((total, c) => total + c.pedidos.length, 0),
        });
        notify("success", fraseDaJuntada(mesas, contaSel.mesa));
      }
      if (juntadas.length < origens.length) notify("error", "Não foi possível juntar todas as mesas. Confira a conta.");
      setModal(null);
    });
  }

  const confirmarSeparacao = comContaSelecionada(async ({ destino, itens }) => {
    const { mesa, cliente, telefone } = contaSel;
    if (jaPago && separacaoAtingeParteJaPaga({ itens, pedidos: pedidosSel, ...jaPago })) {
      notify("error", "Estes itens já têm parte paga nesta conta. Estorne o pagamento parcial antes de separar.");
      return;
    }
    await gravando(async () => {
      await separarItensPedidos({ origemMesa: mesa, destinoMesa: destino, itens, customer: cliente, clienteTelefone: telefone });
      setModal(null);
    });
  });

  return { salvarCliente, identificarCliente, confirmarTransferencia, confirmarJuntada, confirmarSeparacao };
}
