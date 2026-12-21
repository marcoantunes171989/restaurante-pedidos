// Ações do PDV (caixa) sobre pedidos, fora do App: criar venda na mesa, editar itens da
// conta, trocar cliente, transferir mesa e separar itens.
//
// Como em appCupons.js, tudo chega por `ctx`, remontado a cada render e lido NO MOMENTO
// DA CHAMADA (mantém as closures do render, inclusive `orders` e `ordersAll`).
//
// ctx = {
//   currentUser, canAccess(user, id), notify(tipo, texto), auditar(acao, entidade, id, dados),
//   dbReady, lojaAtual, lojaInfo,
//   orders (só a loja em foco), ordersAll (todas as lojas),
//   setOrders, setClientes, enfileirarImpressaoPedido(pedido, origem),
//   mensagemDeItemRecusado(err), copiarItemPedido(item),
//   servicos: { inserirPedido, atualizarItensPedido, atualizarClientePedido, upsertCliente, transferirMesaPedido },
// }

import { vendaExigeCaixaAberto, MENSAGEM_CAIXA_FECHADO } from "./caixaControle.js";

const textoDoErro = (e) => e.message || e;
const listaOuVazia = (v) => (Array.isArray(v) ? v : []);
const idsValidos = (v) => listaOuVazia(v).filter(Boolean);
const pedidoEmAberto = (o) => o.paymentStatus !== "paid" && o.status !== "cancelled";
const trocarPedido = (ids, fn) => (cur) => cur.map((o) => (ids.includes(o.id) ? fn(o) : o));
const colocarNoTopo = (saved) => (cur) => [saved, ...cur.filter((o) => o.id !== saved.id)];

function novoIdPedido() {
  return `PED-${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
}

// Pedido novo ainda sem persistir (o id vem antes de `command`, na ordem do código antigo).
function montarPedidoNovo(ctx, { mesa, comanda, cliente, telefone, itens }) {
  const formatoDaHora = { hour: "2-digit", minute: "2-digit" };
  return {
    id: novoIdPedido(),
    table: mesa,
    command: typeof comanda === "function" ? comanda() : comanda,
    customer: cliente,
    clienteTelefone: telefone || null,
    status: "received",
    paymentStatus: "open",
    createdAt: new Date().toLocaleTimeString("pt-BR", formatoDaHora),
    createdAtISO: new Date().toISOString(),
    items: itens,
    lojaId: ctx.lojaAtual,
  };
}

export function criarAcoesPedidosPdv(ctx) {
  const semPermissaoCaixa = () => !ctx.canAccess(ctx.currentUser, "cashier");

  // Mesma trilha de inserirPedido do tablet, sem carrinho. Devolve o pedido ou null.
  async function criarPedidoCaixa({ items, table, command, customer, clienteTelefone }) {
    if (semPermissaoCaixa()) {
      ctx.notify("error", "Usuário sem permissão para incluir produtos.");
      return null;
    }
    // Controle financeiro do caixa LIGADO (migration 360): só vende com o caixa aberto.
    if (vendaExigeCaixaAberto(ctx.politicaCaixa, ctx.caixaAberto)) {
      ctx.notify("error", MENSAGEM_CAIXA_FECHADO);
      return null;
    }
    const mesa = String(table || "").trim();
    const comanda = String(command || "").trim().toUpperCase();
    const lista = listaOuVazia(items);
    if (!mesa || !comanda || !lista.length) {
      ctx.notify("error", "Informe a comanda e o produto para vincular a nova venda.");
      return null;
    }
    const novo = montarPedidoNovo(ctx, {
      mesa, comanda, cliente: String(customer || "").trim() || "Cliente", telefone: clienteTelefone, itens: lista,
    });
    const registrar = (pedido) => {
      ctx.auditar("criar_pedido_caixa", "pedido", pedido.id, { mesa, comanda, qtdItens: lista.length });
    };

    if (!ctx.dbReady) {
      ctx.setOrders((cur) => [novo, ...cur]);
      await ctx.enfileirarImpressaoPedido(novo, "pdv");
      registrar(novo);
      return novo;
    }
    try {
      const saved = await ctx.servicos.inserirPedido(novo);
      ctx.setOrders(colocarNoTopo(saved));
      await ctx.enfileirarImpressaoPedido(saved, "pdv");
      registrar(saved);
      return saved;
    } catch (err) {
      ctx.notify("error", ctx.mensagemDeItemRecusado(err) || `Erro ao vincular a nova venda: ${textoDoErro(err)}`);
      return null;
    }
  }

  // Ajuste de conta: NÃO gera ticket de cozinha nem baixa de estoque.
  // Devolve false quando não salvou (quem chama não anuncia sucesso).
  async function editarItensPedido(orderId, novosItens) {
    if (semPermissaoCaixa()) { ctx.notify("error", "Usuário sem permissão para editar a conta."); return false; }
    const anterior = ctx.ordersAll.find((o) => o.id === orderId)?.items;
    ctx.setOrders(trocarPedido([orderId], (o) => ({ ...o, items: novosItens })));
    if (ctx.dbReady) {
      try {
        await ctx.servicos.atualizarItensPedido(orderId, novosItens);
      } catch (err) {
        // Desfaz o otimista quando o banco recusa.
        ctx.setOrders(trocarPedido([orderId], (o) => ({ ...o, items: anterior ?? o.items })));
        ctx.notify("error", ctx.mensagemDeItemRecusado(err) || "Não foi possível salvar a alteração do item.");
        return false;
      }
    }
    ctx.auditar("editar_itens_conta", "pedido", orderId, { qtdItens: novosItens.length });
    return true;
  }

  // Cliente e telefone dos pedidos da conta (momento da compra).
  async function atualizarClientePedidos(orderIds, { customer, clienteTelefone }) {
    if (semPermissaoCaixa()) { ctx.notify("error", "Usuário sem permissão."); return false; }
    const ids = idsValidos(orderIds);
    if (!ids.length) { ctx.notify("error", "Nenhum pedido para atualizar."); return false; }
    const nome = String(customer || "").trim();
    const tel = String(clienteTelefone || "").replace(/\D/g, "");
    const anteriores = {};
    ctx.ordersAll.filter((o) => ids.includes(o.id)).forEach((o) => {
      anteriores[o.id] = { customer: o.customer, clienteTelefone: o.clienteTelefone };
    });
    ctx.setOrders(trocarPedido(ids, (o) => ({ ...o, customer: nome || o.customer || "Cliente", clienteTelefone: tel || null })));

    if (ctx.dbReady) {
      try {
        await Promise.all(ids.map((id) => ctx.servicos.atualizarClientePedido(id, nome || "Cliente", tel || null)));
        if (tel && nome) await cadastrarClienteTolerante(nome, tel);
      } catch {
        ctx.setOrders((cur) => cur.map((o) => (anteriores[o.id] ? { ...o, ...anteriores[o.id] } : o)));
        ctx.notify("error", "Não foi possível atualizar o cliente.");
        return false;
      }
    }
    ctx.auditar("atualizar_cliente_conta", "pedido", ids[0], { nome, telefone: tel, qtd: ids.length });
    ctx.notify("success", "Cliente da compra atualizado.");
    return true;
  }

  // Falha ao cadastrar o cliente não desfaz a troca nos pedidos.
  async function cadastrarClienteTolerante(nome, telefone) {
    try {
      const c = await ctx.servicos.upsertCliente({ nome, telefone, lojaId: ctx.lojaAtual });
      if (!c) return;
      ctx.setClientes((cur) => [c, ...cur.filter((x) => !(x.telefone === c.telefone && x.lojaId === c.lojaId))]);
    } catch { /* cadastro tolerante */ }
  }

  // Transfere pedidos abertos para outra mesa. `silencioso` some com o aviso de sucesso
  // (o caixa, ao juntar várias mesas, avisa uma vez só no fim).
  async function transferirMesaPedidos(orderIds, novaMesa, opcoes = {}) {
    if (semPermissaoCaixa()) { ctx.notify("error", "Usuário sem permissão."); return false; }
    const ids = idsValidos(orderIds);
    const mesa = String(novaMesa || "").trim();
    if (!ids.length || !mesa) { ctx.notify("error", "Informe a mesa de destino."); return false; }
    const mesaAnterior = {};
    ctx.ordersAll.filter((o) => ids.includes(o.id)).forEach((o) => { mesaAnterior[o.id] = o.table; });
    ctx.setOrders(trocarPedido(ids, (o) => ({ ...o, table: mesa })));

    if (ctx.dbReady) {
      try {
        await Promise.all(ids.map((id) => ctx.servicos.transferirMesaPedido(id, mesa)));
      } catch {
        ctx.setOrders((cur) => cur.map((o) => (mesaAnterior[o.id] != null ? { ...o, table: mesaAnterior[o.id] } : o)));
        ctx.notify("error", "Não foi possível transferir a mesa.");
        return false;
      }
    }
    ctx.auditar("transferir_mesa", "pedido", ids[0], { mesa, qtd: ids.length });
    if (!opcoes?.silencioso) ctx.notify("success", `Conta transferida para ${mesa}.`);
    return true;
  }

  // Cria o pedido da mesa destino quando ela não tem conta aberta. Devolve false se falhou
  // (o aviso já foi dado) e o retorno do notify é repassado como no código antigo.
  async function abrirContaNoDestino(destino, movidos, customer, clienteTelefone) {
    const prefixo = ctx.lojaInfo?.prefixo || "CX";
    const novo = montarPedidoNovo(ctx, {
      mesa: destino,
      comanda: () => `${prefixo}-SEP-${Date.now().toString().slice(-6)}`,
      cliente: customer || "Cliente",
      telefone: clienteTelefone,
      itens: movidos,
    });
    if (!ctx.dbReady) {
      ctx.setOrders((cur) => [novo, ...cur]);
      return { ok: true };
    }
    try {
      const saved = await ctx.servicos.inserirPedido(novo);
      ctx.setOrders(colocarNoTopo(saved));
      return { ok: true };
    } catch (err) {
      return { ok: false, retorno: ctx.notify("error", ctx.mensagemDeItemRecusado(err) || `Erro ao criar conta na mesa destino: ${textoDoErro(err)}`) };
    }
  }

  // Separa itens selecionados para outra mesa (junta em pedido aberto ou cria um novo).
  // Retorna o que o notify devolver nas recusas, como o código antigo.
  async function separarItensPedidos({ origemMesa, destinoMesa, itens, customer, clienteTelefone }) {
    if (semPermissaoCaixa()) return ctx.notify("error", "Usuário sem permissão.");
    const destino = String(destinoMesa || "").trim();
    const lista = listaOuVazia(itens);
    if (!destino || !lista.length) return ctx.notify("error", "Selecione itens e a mesa destino.");

    const mesaOrigem = String(origemMesa || "").trim();
    if (destino === mesaOrigem) return ctx.notify("error", "Escolha uma mesa de destino diferente da origem.");
    // `orders` = só a loja em foco: `ordersAll` traz todas, e "Mesa 05" existe em várias.
    const abertosOrigem = ctx.orders.filter((o) => o.table === mesaOrigem && pedidoEmAberto(o));
    const totalLinhasOrigem = abertosOrigem.reduce((s, o) => s + (o.items || []).length, 0);
    if (lista.length >= totalLinhasOrigem) {
      return ctx.notify("error", "Não é possível separar todos os itens da conta. Use Transferir mesa.");
    }

    const porOrigem = {};
    lista.forEach((it) => {
      if (!porOrigem[it.orderId]) porOrigem[it.orderId] = [];
      porOrigem[it.orderId].push(it);
    });

    // Preserva productId do item original (vínculo fiscal) — src/lib/pedidoItem.js.
    const movidos = lista.map(ctx.copiarItemPedido);

    const pedidoDestino = ctx.orders.find((o) => o.table === destino && pedidoEmAberto(o));

    // Primeiro grava no destino e só depois tira da origem: uma falha não perde itens, e o banco
    // reconhece o preço da venda porque o item ainda está na conta de origem.
    if (pedidoDestino) {
      if (await editarItensPedido(pedidoDestino.id, [...(pedidoDestino.items || []), ...movidos]) === false) return;
    } else {
      const conta = await abrirContaNoDestino(destino, movidos, customer, clienteTelefone);
      if (!conta.ok) return conta.retorno;
    }

    for (const [orderId, grupo] of Object.entries(porOrigem)) {
      const pedido = ctx.orders.find((o) => o.id === orderId);
      if (!pedido) continue;
      const indices = new Set(grupo.map((g) => g.index));
      const novosItens = (pedido.items || []).filter((_, idx) => !indices.has(idx));
      if (await editarItensPedido(orderId, novosItens) === false) {
        return ctx.notify("error", `Os itens entraram em ${destino}, mas não saíram de ${mesaOrigem}. Remova-os da conta de origem.`);
      }
    }

    ctx.auditar("separar_itens_mesa", "pedido", null, { origemMesa: mesaOrigem, destinoMesa: destino, qtdItens: movidos.length });
    ctx.notify("success", `${movidos.length} item(ns) separados para ${destino}.`);
  }

  return { criarPedidoCaixa, editarItensPedido, atualizarClientePedidos, transferirMesaPedidos, separarItensPedidos };
}
