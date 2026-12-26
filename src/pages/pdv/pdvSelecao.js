// Escolha da conta no caixa: toque na lista, "Pagar vários" das entregas e busca com Enter.

// Módulos do PDV
import {
  combinaBusca,
  contaCombinaNumero,
  ehPedidoExterno,
} from "./pdvHelpers";

/** Conta onde está o pedido: pelo próprio pedido (a comanda pode ter conta em dois lugares) ou, na falta, pela comanda. */
export const contaDoPedido = (contas, pedido) =>
  contas.find((c) => c.pedidosIds?.includes(pedido.id)) || contas.find((c) => c.comandas.includes(pedido.command));

/** Ao ligar "Pagar vários" com uma entrega aberta, ela já entra marcada. */
export function entregaJaAberta(conta, orders) {
  if (!conta?.externo) return null;
  const pedido = orders.find((o) => conta.pedidosIds?.includes(o.id) || conta.comandas?.includes(o.command));
  return pedido && ehPedidoExterno(pedido) ? pedido.id : null;
}

export const marcarOuDesmarcar = (ids, id) => (ids.includes(id) ? ids.filter((outro) => outro !== id) : [...ids, id]);

/** O que o caixa mostra de uma mesa sem consumo. */
export const fichaDaMesa = ({ key, label, numero, nome, capacidade, localizacao }) =>
  ({ key, label: label || key, numero, nome, capacidade, localizacao });

/**
 * Enter na busca: a primeira conta que combina (por número quando é número: "2", "mesa 5",
 * "comanda 2"); sem conta, a primeira mesa livre que a busca deixou na lista.
 */
export function acharPelaBusca({ busca, contas, mesas }) {
  const termo = busca.trim();
  if (!termo) return null;
  const conta = contas.find((c) => contaCombinaNumero(c, c.pedidos, termo) ?? combinaBusca(c.indiceBusca, termo));
  if (conta) return { conta };
  const mesa = mesas.find((m) => m.status === "livre");
  return mesa ? { mesa } : null;
}

export function acoesDeSelecao({
  contasAbertas, contaSelSimples, orders, mesas, busca, selecionadaKey, deliveryMultiAtivo, deliveryIdsEfetivos,
  setFormaSelecionada, setAvisoCliente, setCupomStatusUi, setSelecionadaKey, setMesaLivreSel, setBufferEntrada,
  setModal, setPainelMobile, setDeliveryMultiAtivo, setDeliveryIdsSel,
}) {
  /** Desliga o "Pagar vários" e esquece as entregas marcadas. */
  function sairDeVarios() {
    setDeliveryIdsSel([]);
    setDeliveryMultiAtivo(false);
  }

  /** Forma, aviso do cliente e mensagem do cupom pertenciam à conta anterior. */
  function limparEstadoDaContaAnterior() {
    setCupomStatusUi({ status: "vazio" });
    setAvisoCliente(null);
    setFormaSelecionada(null);
  }

  /** Troca o que está em foco (conta, mesa livre ou nada) e mostra a coluna da conta no celular. */
  function focar(chave, mesaLivre = null) {
    zerarFoco(chave, mesaLivre);
    setPainelMobile("conta");
  }

  /** Muda o foco e limpa o que foi digitado, sem mexer no painel do celular. */
  function zerarFoco(chave, mesaLivre = null) {
    setSelecionadaKey(chave);
    setMesaLivreSel(mesaLivre);
    setBufferEntrada("");
  }

  /** `manterCanal`: quem escolhe pela lista não desfaz o "Pagar vários" ao abrir uma conta do salão. */
  function selecionarConta(conta, { manterCanal = false } = {}) {
    if (!conta) return;
    if (conta.key !== selecionadaKey) limparEstadoDaContaAnterior();
    if (!manterCanal && !conta.externo) sairDeVarios();
    setModal(null);
    focar(conta.key);
  }

  /** Mesa disponível tocada na lista: abre a ficha da mesa para começar o atendimento. */
  function selecionarMesaLivre(mesa) {
    if (!mesa) return;
    limparEstadoDaContaAnterior();
    sairDeVarios();
    setModal(null);
    focar(null, fichaDaMesa(mesa));
  }

  function selecionarDelivery(pedido) {
    if (deliveryMultiAtivo) {
      setDeliveryIdsSel((ids) => marcarOuDesmarcar(ids, pedido.id));
      focar(null);
      return;
    }
    selecionarConta(contaDoPedido(contasAbertas, pedido));
  }

  function toggleDeliveryMulti(ativo) {
    if (ativo) {
      const jaAberta = entregaJaAberta(contaSelSimples, orders);
      setDeliveryMultiAtivo(true);
      setDeliveryIdsSel(jaAberta ? [jaAberta] : []);
      zerarFoco(null);
      return;
    }
    // Ao desligar, abre a conta da primeira entrega que estava marcada.
    const primeira = orders.find((o) => o.id === deliveryIdsEfetivos[0]);
    sairDeVarios();
    if (primeira) selecionarConta(contaDoPedido(contasAbertas, primeira), { manterCanal: true });
  }

  function executarBusca() {
    const achado = acharPelaBusca({ busca, contas: contasAbertas, mesas });
    if (achado?.conta) selecionarConta(achado.conta);
    else if (achado?.mesa) focar(null, fichaDaMesa(achado.mesa));
  }

  return { sairDeVarios, selecionarConta, selecionarMesaLivre, selecionarDelivery, toggleDeliveryMulti, executarBusca };
}
