// Montagem e validação do pedido feito pelo cliente no cardápio público.
// São funções puras: recebem os dados da tela e devolvem o resultado (ou a
// mensagem de erro), sem tocar em estado, rede ou DOM. A tela decide o que
// fazer com o retorno. Isso mantém a ordem das checagens num só lugar.

// Limite da observação geral do pedido, em caracteres.
const LIMITE_OBSERVACAO_PEDIDO = 500;

const ROTULO_TIPO_EXTERNO = { local: "Consumo no local", retirada: "Retirada", entrega: "Entrega" };
const ROTULO_LOCAL_CONFIRMADO = {
  local: "Consumo no local",
  retirada: "Retirada no balcão",
  entrega: "Entrega",
};

const erro = (m) => ({ erro: m });

// Observação do pedido já aparada e limitada.
export function limparObservacaoDoPedido(texto) {
  return String(texto ?? "").trim().slice(0, LIMITE_OBSERVACAO_PEDIDO);
}

// Itens do pedido nos dois formatos usados na tela:
//  - `itens`: formato de exibição/WhatsApp (traz preço e ingredientes);
//  - `itensV2`: contrato PÚBLICO SEGURO V2 (migration 119, pub_criar_pedido_v2),
//    só com identidade, quantidade e observação. NENHUM valor financeiro vai:
//    o servidor recalcula tudo pelo cadastro (preço, promoções, adicionais e
//    opções). O optionIds sai de selectedOptions[].optionId (gravado pelo
//    ProdutoModal, em App.jsx); item sem esse campo (carrinho antigo,
//    restaurado do sessionStorage) simplesmente não envia opção.
export function montarItensDoPedido(cart, observacaoPedido) {
  const itens = cart.map((linha, indice) => ({
    name: linha.name,
    quantity: linha.quantity,
    price: linha.price,
    selectedIngredients: linha.selectedIngredients,
    removedIngredients: linha.removedIngredients,
    extraIngredients: linha.extraIngredients,
    selectedOptions: linha.selectedOptions || [],
    observation: linha.observation,
    ...(indice === 0 && observacaoPedido ? { orderObservation: observacaoPedido } : {}),
  }));

  const itensV2 = cart.map((linha) => ({
    productId: linha.id,
    quantity: linha.quantity,
    optionIds: (linha.selectedOptions || []).map((o) => o.optionId).filter((id) => id != null),
    extraIngredients: linha.extraIngredients || [],
    removedIngredients: linha.removedIngredients || [],
    observation: linha.observation || "",
    ...(linha.comboPromoId != null ? { comboPromoId: linha.comboPromoId } : {}),
  }));

  return { itens, itensV2 };
}

// Forma de pagamento escolhida. Vale para pedido interno e externo, EXCETO
// consumo no local: ali o pagamento só acontece no fechamento da conta, então
// nada é exigido agora e a forma fica null (pagamento_forma e
// pagamento_momento aceitam null em todo o caminho: coluna, RPC pub_criar_pedido
// e inserirPedido, conferido nas migrations 061, 065 e 066).
// Devolve { formaSel, trocoParaNum } ou { erro }.
export function validarPagamentoAgora({
  exigePagamentoAgora,
  formasPagto,
  formaPagto,
  trocoResposta,
  trocoValor,
  totalComEntrega,
  parseMoeda,
  formatarMoeda,
}) {
  let formaSel = null;
  let trocoParaNum = null;
  if (!exigePagamentoAgora) return { formaSel, trocoParaNum };

  if (formasPagto.length === 0) return erro("Nenhuma forma de pagamento está disponível no momento.");
  formaSel = formasPagto.find((f) => f.id === formaPagto);
  if (!formaSel) return erro("Escolha a forma de pagamento.");

  // Troco só vale em dinheiro: se o cliente diz que precisa, exige um valor
  // válido e maior ou igual ao total, pois não faz sentido "pagar com" menos
  // do que se deve.
  if (formaSel.id === "dinheiro") {
    if (!trocoResposta) return erro("Informe se precisa de troco.");
    if (trocoResposta === "sim") {
      trocoParaNum = parseMoeda(trocoValor);
      if (!(trocoParaNum > 0)) return erro("Informe o valor que vai usar para pagar.");
      if (trocoParaNum < totalComEntrega) {
        return erro(`O valor deve ser de pelo menos ${formatarMoeda(totalComEntrega)} (total do pedido).`);
      }
    }
  }
  return { formaSel, trocoParaNum };
}

// Regras configuradas pela empresa (aba "Pedido externo") e dados do cliente.
// Devolve { opcao } (a forma de recebimento escolhida) ou { erro }.
export function validarPedidoExterno({
  aceitaExterno,
  opcoesEntrega,
  tipoPedido,
  minimoExterno,
  totalCart,
  cliente,
  telefoneDigitos,
  erroEndereco,
  formatarMoeda,
}) {
  if (!aceitaExterno) return erro("Esta empresa não está aceitando pedidos pelo cardápio no momento.");
  if (opcoesEntrega.length === 0) {
    return erro("Nenhuma forma de pedido (consumo, retirada ou entrega) está disponível no momento.");
  }
  const opcao = opcoesEntrega.find((o) => o.id === tipoPedido);
  if (!opcao) return erro("Escolha como deseja receber o pedido.");
  if (minimoExterno > 0 && totalCart < minimoExterno) {
    return erro(
      `Pedido mínimo de ${formatarMoeda(minimoExterno)}. Faltam ${formatarMoeda(minimoExterno - totalCart)}.`,
    );
  }
  // Pedido externo (link de divulgação) exige NOME e TELEFONE.
  if (!cliente.trim()) return erro("Informe o seu nome.");
  if (telefoneDigitos.length < 10) return erro("Informe um telefone válido (com DDD).");
  if (erroEndereco) return erro(erroEndereco);
  return { opcao };
}

// Pedido na mesa (QR da mesa): exige mesa e comanda da própria empresa.
// Devolve { ok: true } ou { erro }.
export function validarPedidoMesa({ podeMesa, mesa, mesaValida, comanda, prefixoLoja, comandaValida }) {
  if (!podeMesa) return erro("O QR Code por mesa está disponível nos modos Interno ou Ambos.");
  if (!mesa || Number(mesa) <= 0) return erro("Informe o número da mesa.");
  if (!mesaValida) return erro("Mesa não encontrada ou inativa. Verifique o QR Code.");
  if (!comandaValida(comanda)) return erro("Escaneie o QR Code da mesa (comanda) para pedir.");
  const prefixoDaComanda = comanda.split("-")[0];
  if (prefixoDaComanda !== prefixoLoja) return erro(`Comanda de outra empresa (${prefixoDaComanda}).`);
  return { ok: true };
}

function gerarIdProvisorio() {
  return `PED-${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
}

function horaLocalCurta() {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// Objeto do pedido do canal externo (usado na mensagem de WhatsApp e como
// base dos dados enviados à RPC).
export function montarPedidoExterno({
  opcao,
  telefoneDigitos,
  cliente,
  itens,
  lojaId,
  formaSel,
  momentoPagto,
  trocoParaNum,
  observacao,
  enderecoEmLinha,
}) {
  const rotuloTipo = ROTULO_TIPO_EXTERNO[opcao.id] || "Externo";
  return {
    id: gerarIdProvisorio(),
    table: `Externo · ${rotuloTipo}`,
    command: `EXT-${telefoneDigitos.slice(-6)}`,
    customer: cliente.trim(),
    clienteTelefone: telefoneDigitos,
    status: "received",
    paymentStatus: "open",
    createdAt: horaLocalCurta(),
    items: itens,
    lojaId,
    pagamentoForma: formaSel?.label ?? null,
    pagamentoMomento: momentoPagto,
    pagamentoTrocoPara: trocoParaNum,
    observation: observacao,
    ...(enderecoEmLinha != null ? { enderecoEntrega: enderecoEmLinha } : {}),
  };
}

// Objeto do pedido da mesa. Com telefone válido o cliente é vinculado e o
// pedido grava clienteTelefone, o que permite ACUMULAR pontos (o caixa credita
// no fechamento) e ver o saldo; sem telefone o pedido segue anônimo.
export function montarPedidoMesa({
  mesaRotulo,
  comanda,
  cliente,
  telefoneMesa,
  itens,
  lojaId,
  formaSel,
  momentoPagto,
  trocoParaNum,
}) {
  return {
    id: gerarIdProvisorio(),
    table: mesaRotulo,
    command: comanda,
    customer: cliente.trim() || "Cliente",
    clienteTelefone: telefoneMesa,
    status: "received",
    paymentStatus: "open",
    createdAt: horaLocalCurta(),
    items: itens,
    lojaId,
    pagamentoForma: formaSel?.label ?? null,
    pagamentoMomento: momentoPagto,
    pagamentoTrocoPara: trocoParaNum,
  };
}

// Dados da tela "Pedido recebido".
export function montarPedidoConfirmado({
  novo,
  pedidoId,
  modoExterno,
  mesaRotulo,
  enderecoResumido,
  tipoEntregaSel,
  formaSel,
  momentoPagto,
  trocoParaNum,
  total,
  usarPedidoWhatsapp,
  avisosWhatsapp,
  formatarMoeda,
}) {
  let local;
  if (!modoExterno) local = mesaRotulo;
  else if (enderecoResumido != null) local = enderecoResumido;
  else local = ROTULO_LOCAL_CONFIRMADO[tipoEntregaSel] || "";

  let pagamento;
  if (formaSel) {
    const troco = trocoParaNum ? ` · troco para ${formatarMoeda(trocoParaNum)}` : "";
    pagamento = `${formaSel.label} · ${momentoPagto.toLowerCase()}${troco}`;
  } else {
    pagamento = modoExterno ? "Pagamento no fechamento da conta" : "Pagamento no caixa";
  }

  return {
    nome: (novo.customer && novo.customer !== "Cliente" ? novo.customer : "").split(" ")[0],
    numero: String(pedidoId || "").replace(/\D/g, "").slice(-4),
    // A hora mostrada vem do banco (o relógio do aparelho pode estar errado).
    id: pedidoId,
    local,
    pagamento,
    total,
    nota: usarPedidoWhatsapp ? "O WhatsApp foi aberto para continuar o atendimento com a empresa." : "",
    // A loja avisa pelo WhatsApp a cada mudança de status (migration 288) e o
    // pedido tem telefone.
    avisosWhatsapp: avisosWhatsapp === true && !!novo.clienteTelefone,
  };
}
