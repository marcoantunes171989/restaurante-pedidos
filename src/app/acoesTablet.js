// Carrinho, combos, envio do pedido e pedido de conta do tablet, fora do App.
// O `ctx` é remontado a cada render; as funções leem o estado do momento em
// que foram criadas.
//
// ctx = { currentUser, canAccess(user, id), notify(tipo, texto), clearMessage(), dbReady, lojaAtual, lojaInfo,
//         cart, setCart, tableNumber, currentTable, commandCode, setCommandCode, customerName, setCustomerName,
//         comandas, comandasCarregadas, currentTableOrders, setOrders, setComboRemoverTablet,
//         enfileirarImpressaoPedido(pedido, origem), registrarChamadoFn(tipo),
//         servicos: { createCartItem, itemPersistidoDoCarrinho, isValidCommand, inserirPedido, solicitarContaMesa,
//                     mensagemDeItemRecusado, ORIGEM_FILA_TABLET } }

import { itensIguais } from "../pages/pdv/pdvEscolhasItem.js";

const MSG_SEM_PERMISSAO_PEDIDO = "Usuário sem permissão para realizar pedido no tablet.";

// Item "solto" do carrinho: o mesmo produto fora de combo.
const ehItemAvulso = (item, produtoId) => item.id === produtoId && !item.comboId;
// Mesma linha do carrinho: mesmo produto com as mesmas escolhas. "Sem cebola" e "com bacon" são linhas
// diferentes, cada uma com o seu preço e a sua observação.
const mesmaLinha = (linha, item) => ehItemAvulso(linha, item.id) && itensIguais(linha, item);

// Código da comanda tem o formato PREFIXO-NUMERO: o prefixo precisa ser o da loja
// (quando ela tem um). Devolve a mensagem de erro ou null.
function erroDoPrefixoDaComanda(codigo, lojaInfo) {
  if (!lojaInfo?.prefixo) return null;
  const [prefixoComanda] = codigo.split("-");
  if (prefixoComanda === lojaInfo.prefixo) return null;
  return `Comanda inválida! Verifique a comanda da loja atual. Esta comanda (${prefixoComanda}) não pertence à ${lojaInfo.nome} (${lojaInfo.prefixo}).`;
}

export function criarAcoesTablet(ctx) {
  const { servicos } = ctx;

  // Soma na linha igual; se não houver, `criar` monta a linha nova.
  function somarNoCarrinho(item, quantidade, criar) {
    ctx.clearMessage();
    ctx.setCart((atual) => {
      const alvo = atual.findIndex((i) => mesmaLinha(i, item));
      if (alvo < 0) return [...atual, criar()];
      return atual.map((i, indice) => (indice === alvo ? { ...i, quantity: i.quantity + quantidade } : i));
    });
  }

  function addToCart(produto) {
    somarNoCarrinho(produto, 1, () => servicos.createCartItem(produto));
  }

  // Adiciona ao carrinho o item já personalizado no modal de detalhes.
  function addConfiguredToCart(configurado) {
    const _uid = Date.now() + Math.random();
    somarNoCarrinho(configurado, configurado.quantity, () => ({ ...configurado, _uid }));
  }

  // Do carrinho vem a linha; do cartão do cardápio vem o produto, e sai da última linha dele.
  function removeFromCart(item) {
    ctx.setCart((atual) => {
      const igual = atual.findIndex((i) => mesmaLinha(i, item));
      const alvo = igual >= 0 ? igual : atual.map((i) => ehItemAvulso(i, item.id)).lastIndexOf(true);
      return atual
        .map((i, indice) => (indice === alvo ? { ...i, quantity: i.quantity - 1 } : i))
        .filter((i) => i.quantity > 0);
    });
  }

  // Combos no tablet: adiciona todos os produtos do combo de uma vez, com o preço
  // fechado distribuído proporcionalmente (mesma regra do cardápio do cliente).
  function adicionarComboTablet(combo) {
    ctx.clearMessage();
    const instancia = `${combo.promo.id}-${Date.now()}`;
    const fator = combo.somaOriginal > 0 ? combo.precoCombo / combo.somaOriginal : 1;
    const total = combo.itens.length;
    let acumulado = 0;
    const novos = combo.itens.map((item, indice) => {
      const original = Number(item.price) || 0;
      const ehUltimo = indice === total - 1;
      // O último item fecha a conta para a soma bater exatamente com o preço do combo.
      const preco = ehUltimo ? Math.round((combo.precoCombo - acumulado) * 100) / 100 : Math.round(original * fator * 100) / 100;
      acumulado += preco;
      return {
        ...servicos.createCartItem(item), price: preco, precoOriginal: original, economiaUnit: Math.max(0, original - preco),
        comboId: instancia, comboNome: combo.promo.nome, _uid: Date.now() + Math.random() + indice,
      };
    });
    ctx.setCart((atual) => [...atual, ...novos]);
    ctx.notify("success", `Combo "${combo.promo.nome}" adicionado!`);
  }

  function desfazerComboTablet(item) {
    ctx.setCart((atual) => atual
      .filter((i) => i._uid !== item._uid)
      .map((i) => (i.comboId === item.comboId
        ? { ...i, price: Number(i.precoOriginal) || i.price, economiaUnit: 0, comboId: undefined, comboNome: undefined }
        : i)));
    ctx.setComboRemoverTablet(null);
    ctx.notify("success", "Combo desfeito — os itens restantes voltaram ao preço normal.");
  }

  // Mensagem de erro se a comanda não vale para esta loja, ou null quando está tudo certo.
  function erroDaComanda(codigo) {
    // Multi-loja: o prefixo da comanda precisa ser o da loja atual.
    const erroDePrefixo = erroDoPrefixoDaComanda(codigo, ctx.lojaInfo);
    if (erroDePrefixo) return erroDePrefixo;
    // A comanda precisa ter sido GERADA no sistema para esta empresa (só vale
    // quando o registro de comandas está disponível — migration 019).
    if (ctx.comandasCarregadas) {
      const encontrada = ctx.comandas.find((c) => c.codigo === codigo && c.lojaId === ctx.lojaAtual);
      if (!encontrada) return "Comanda inválida ou não corresponde a esta empresa. Gere a comanda no sistema (Comandas QR).";
      if (encontrada.ativo === false) return `Comanda ${codigo} está inativa e não aceita novos pedidos. Reative-a no painel Administrativo > Comandas QR.`;
    }
    return null;
  }

  // O scanner chama com `codigoOverride` para não depender do estado ainda desatualizado.
  async function handleSendOrder(codigoOverride) {
    if (!ctx.canAccess(ctx.currentUser, "tablet")) return ctx.notify("error", MSG_SEM_PERMISSAO_PEDIDO);
    if (ctx.cart.length === 0) return ctx.notify("error", "Adicione pelo menos um produto antes de enviar.");
    // A mesa é obrigatória; o nome do cliente é opcional.
    if (!ctx.tableNumber || Number(ctx.tableNumber) <= 0) return ctx.notify("error", "Informe o número da mesa antes de enviar.");
    // A comanda é obrigatória e vem da leitura do QR Code.
    const codigo = (codigoOverride || ctx.commandCode || "").trim().toUpperCase();
    if (!servicos.isValidCommand(codigo)) return ctx.notify("error", "Escaneie o QR Code da comanda para gerar o pedido.");
    const erro = erroDaComanda(codigo);
    if (erro) return ctx.notify("error", erro);
    ctx.clearMessage();
    // ID único: timestamp + sufixo aleatório (evita colisão de chave primária).
    const sufixoAleatorio = Math.floor(Math.random() * 90 + 10);
    const pagamentoInicial = "open";
    const novoPedido = {
      id: `PED-${Date.now().toString().slice(-7)}${sufixoAleatorio}`,
      table: ctx.currentTable,
      command: codigo,
      customer: ctx.customerName.trim() || "Cliente",
      status: "received",
      paymentStatus: pagamentoInicial,
      createdAt: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      // productId (aditivo) liga o item ao cadastro — base da nota fiscal (src/lib/pedidoItem.js).
      items: ctx.cart.map(servicos.itemPersistidoDoCarrinho),
      lojaId: ctx.lojaAtual,
    };

    if (ctx.dbReady) {
      // Grava no Supabase; se falhar, MOSTRA o erro (não esconde).
      try {
        const salvo = await servicos.inserirPedido(novoPedido);
        ctx.setOrders((lista) => [salvo, ...lista.filter((o) => o.id !== salvo.id)]);
        await ctx.enfileirarImpressaoPedido(salvo, servicos.ORIGEM_FILA_TABLET);
        // O Realtime propaga o pedido para a cozinha e o painel sozinho.
      } catch (falha) {
        console.error("Falha ao salvar pedido no Supabase:", falha);
        return ctx.notify("error", servicos.mensagemDeItemRecusado(falha) || `Erro ao salvar o pedido no banco: ${falha.message || falha}. Tente novamente.`);
      }
    } else {
      // Modo offline: o pedido fica só neste aparelho.
      ctx.setOrders((lista) => [novoPedido, ...lista]);
      await ctx.enfileirarImpressaoPedido(novoPedido, servicos.ORIGEM_FILA_TABLET);
    }

    // Mantém a MESA fixa do tablet, mas SEMPRE limpa a comanda e o carrinho: cada
    // novo pedido exige ler/informar uma nova comanda.
    ctx.setCustomerName("");
    ctx.setCart([]);
    ctx.setCommandCode("");
    ctx.notify("success", `Pedido enviado! Comanda ${codigo} vinculada à ${ctx.currentTable}.`);
    return true;
  }

  async function requestBill() {
    if (!ctx.canAccess(ctx.currentUser, "tablet") && !ctx.canAccess(ctx.currentUser, "cashier")) return ctx.notify("error", "Usuário sem permissão para solicitar conta.");
    const pedidosDaMesa = ctx.currentTableOrders;
    if (pedidosDaMesa.length === 0) return ctx.notify("error", "Não existe pedido vinculado à mesa/comanda para solicitar a conta.");
    // Só permite solicitar a conta quando TODOS os pedidos foram ENTREGUES pela cozinha.
    if (!pedidosDaMesa.every((o) => o.status === "delivered")) {
      return ctx.notify("error", "Aguarde a cozinha entregar todos os pedidos antes de solicitar o fechamento.");
    }
    // Atômico por mesa: o servidor trava e revalida TODOS os pedidos da mesa antes de
    // marcar qualquer um como 'solicitado' (a mesma regra do every(...) acima, agora no banco).
    if (ctx.dbReady) {
      try {
        await servicos.solicitarContaMesa(ctx.currentTable, ctx.lojaAtual);
      } catch (err) {
        console.error("Erro ao solicitar a conta:", err);
        return ctx.notify("error", "Não foi possível solicitar a conta. Tente novamente.");
      }
    }
    const idsDaConta = new Set(pedidosDaMesa.map((o) => o.id));
    ctx.setOrders((lista) => lista.map((o) => (idsDaConta.has(o.id) ? { ...o, paymentStatus: "requested" } : o)));
    ctx.registrarChamadoFn("conta");
    // O tablet fica na mesa, com o cliente: nunca muda para o caixa, mesmo que o usuário tenha acesso a ele.
    ctx.notify("success", "Conta solicitada ao caixa. Aguarde a conferência dos itens da mesa.");
  }

  return { addToCart, addConfiguredToCart, removeFromCart, adicionarComboTablet, desfazerComboTablet, handleSendOrder, requestBill };
}
