import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { criarAcoesPedidosPdv } from "./appPedidosPdv";

// ── Referência: cópia textual do App.jsx antigo (HEAD 91fb2fd2) ─────────────
function antigo(ctx) {
  const { currentUser, canAccess, notify, auditar, dbReady, lojaAtual, lojaInfo, orders, ordersAll, setOrders, setClientes, enfileirarImpressaoPedido, mensagemDeItemRecusado, copiarItemPedido } = ctx;
  const { inserirPedido, atualizarItensPedido, atualizarClientePedido, upsertCliente, transferirMesaPedido } = ctx.servicos;

  async function criarPedidoCaixa({ table, command, customer, clienteTelefone, items }) {
    if (!canAccess(currentUser, "cashier")) {
      notify("error", "Usuário sem permissão para incluir produtos.");
      return null;
    }
    const mesa = String(table || "").trim();
    const comanda = String(command || "").trim().toUpperCase();
    const lista = Array.isArray(items) ? items : [];
    if (!mesa || !comanda || !lista.length) {
      notify("error", "Informe a comanda e o produto para vincular a nova venda.");
      return null;
    }
    const newOrder = {
      id: `PED-${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`,
      table: mesa,
      command: comanda,
      customer: String(customer || "").trim() || "Cliente",
      clienteTelefone: clienteTelefone || null,
      status: "received",
      paymentStatus: "open",
      createdAt: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      createdAtISO: new Date().toISOString(),
      items: lista,
      lojaId: lojaAtual,
    };
    if (dbReady) {
      try {
        const saved = await inserirPedido(newOrder);
        setOrders((cur) => [saved, ...cur.filter((o) => o.id !== saved.id)]);
        await enfileirarImpressaoPedido(saved, "pdv");
        auditar("criar_pedido_caixa", "pedido", saved.id, { mesa, comanda, qtdItens: lista.length });
        return saved;
      } catch (err) {
        notify("error", mensagemDeItemRecusado(err) || `Erro ao vincular a nova venda: ${err.message || err}`);
        return null;
      }
    }
    setOrders((cur) => [newOrder, ...cur]);
    await enfileirarImpressaoPedido(newOrder, "pdv");
    auditar("criar_pedido_caixa", "pedido", newOrder.id, { mesa, comanda, qtdItens: lista.length });
    return newOrder;
  }

  async function editarItensPedido(orderId, novosItens) {
    if (!canAccess(currentUser, "cashier")) { notify("error", "Usuário sem permissão para editar a conta."); return false; }
    const anterior = ordersAll.find((o) => o.id === orderId)?.items;
    setOrders((cur) => cur.map((o) => o.id === orderId ? { ...o, items: novosItens } : o));
    if (dbReady) {
      try { await atualizarItensPedido(orderId, novosItens); }
      catch (err) {
        // rollback otimista em caso de falha de persistência
        setOrders((cur) => cur.map((o) => o.id === orderId ? { ...o, items: anterior ?? o.items } : o));
        notify("error", mensagemDeItemRecusado(err) || "Não foi possível salvar a alteração do item.");
        return false;
      }
    }
    auditar("editar_itens_conta", "pedido", orderId, { qtdItens: novosItens.length });
    return true;
  }

  async function atualizarClientePedidos(orderIds, { customer, clienteTelefone }) {
    if (!canAccess(currentUser, "cashier")) { notify("error", "Usuário sem permissão."); return false; }
    const ids = Array.isArray(orderIds) ? orderIds.filter(Boolean) : [];
    if (!ids.length) { notify("error", "Nenhum pedido para atualizar."); return false; }
    const nome = String(customer || "").trim();
    const tel = String(clienteTelefone || "").replace(/\D/g, "");
    const anteriores = Object.fromEntries(
      ordersAll.filter((o) => ids.includes(o.id)).map((o) => [o.id, { customer: o.customer, clienteTelefone: o.clienteTelefone }]),
    );
    setOrders((cur) => cur.map((o) => (ids.includes(o.id)
      ? { ...o, customer: nome || o.customer || "Cliente", clienteTelefone: tel || null }
      : o)));
    if (dbReady) {
      try {
        await Promise.all(ids.map((id) => atualizarClientePedido(id, nome || "Cliente", tel || null)));
        if (tel && nome) {
          try {
            const c = await upsertCliente({ nome, telefone: tel, lojaId: lojaAtual });
            if (c) setClientes((cur) => {
              const sem = cur.filter((x) => !(x.telefone === c.telefone && x.lojaId === c.lojaId));
              return [c, ...sem];
            });
          } catch { /* cadastro tolerante */ }
        }
      } catch {
        setOrders((cur) => cur.map((o) => (anteriores[o.id] ? { ...o, ...anteriores[o.id] } : o)));
        notify("error", "Não foi possível atualizar o cliente.");
        return false;
      }
    }
    auditar("atualizar_cliente_conta", "pedido", ids[0], { nome, telefone: tel, qtd: ids.length });
    notify("success", "Cliente da compra atualizado.");
    return true;
  }

  async function transferirMesaPedidos(orderIds, novaMesa, opcoes = {}) {
    if (!canAccess(currentUser, "cashier")) { notify("error", "Usuário sem permissão."); return false; }
    const ids = Array.isArray(orderIds) ? orderIds.filter(Boolean) : [];
    const mesa = String(novaMesa || "").trim();
    if (!ids.length || !mesa) { notify("error", "Informe a mesa de destino."); return false; }
    const anteriores = Object.fromEntries(
      ordersAll.filter((o) => ids.includes(o.id)).map((o) => [o.id, o.table]),
    );
    setOrders((cur) => cur.map((o) => (ids.includes(o.id) ? { ...o, table: mesa } : o)));
    if (dbReady) {
      try {
        await Promise.all(ids.map((id) => transferirMesaPedido(id, mesa)));
      } catch {
        setOrders((cur) => cur.map((o) => (anteriores[o.id] != null ? { ...o, table: anteriores[o.id] } : o)));
        notify("error", "Não foi possível transferir a mesa.");
        return false;
      }
    }
    auditar("transferir_mesa", "pedido", ids[0], { mesa, qtd: ids.length });
    if (!opcoes?.silencioso) notify("success", `Conta transferida para ${mesa}.`);
    return true;
  }

  async function separarItensPedidos({ origemMesa, destinoMesa, itens, customer, clienteTelefone }) {
    if (!canAccess(currentUser, "cashier")) return notify("error", "Usuário sem permissão.");
    const destino = String(destinoMesa || "").trim();
    const lista = Array.isArray(itens) ? itens : [];
    if (!destino || !lista.length) return notify("error", "Selecione itens e a mesa destino.");

    const mesaOrigem = String(origemMesa || "").trim();
    if (destino === mesaOrigem) return notify("error", "Escolha uma mesa de destino diferente da origem.");
    const abertosOrigem = orders.filter((o) =>
      o.table === mesaOrigem && o.paymentStatus !== "paid" && o.status !== "cancelled",
    );
    const totalLinhasOrigem = abertosOrigem.reduce((s, o) => s + (o.items || []).length, 0);
    if (lista.length >= totalLinhasOrigem) {
      return notify("error", "Não é possível separar todos os itens da conta. Use Transferir mesa.");
    }

    const porOrigem = {};
    lista.forEach((it) => {
      if (!porOrigem[it.orderId]) porOrigem[it.orderId] = [];
      porOrigem[it.orderId].push(it);
    });

    const movidos = lista.map(copiarItemPedido);

    const pedidoDestino = orders.find((o) =>
      o.table === destino && o.paymentStatus !== "paid" && o.status !== "cancelled",
    );

    if (pedidoDestino) {
      if (await editarItensPedido(pedidoDestino.id, [...(pedidoDestino.items || []), ...movidos]) === false) return;
    } else {
      const prefixo = lojaInfo?.prefixo || "CX";
      const newOrder = {
        id: `PED-${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`,
        table: destino,
        command: `${prefixo}-SEP-${Date.now().toString().slice(-6)}`,
        customer: customer || "Cliente",
        clienteTelefone: clienteTelefone || null,
        status: "received",
        paymentStatus: "open",
        createdAt: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        createdAtISO: new Date().toISOString(),
        items: movidos,
        lojaId: lojaAtual,
      };
      if (dbReady) {
        try {
          const saved = await inserirPedido(newOrder);
          setOrders((cur) => [saved, ...cur.filter((o) => o.id !== saved.id)]);
        } catch (err) {
          return notify("error", mensagemDeItemRecusado(err) || `Erro ao criar conta na mesa destino: ${err.message || err}`);
        }
      } else {
        setOrders((cur) => [newOrder, ...cur]);
      }
    }

    for (const [orderId, grupo] of Object.entries(porOrigem)) {
      const pedido = orders.find((o) => o.id === orderId);
      if (!pedido) continue;
      const indices = new Set(grupo.map((g) => g.index));
      const novosItens = (pedido.items || []).filter((_, idx) => !indices.has(idx));
      if (await editarItensPedido(orderId, novosItens) === false) {
        return notify("error", `Os itens entraram em ${destino}, mas não saíram de ${mesaOrigem}. Remova-os da conta de origem.`);
      }
    }

    auditar("separar_itens_mesa", "pedido", null, { origemMesa: mesaOrigem, destinoMesa: destino, qtdItens: movidos.length });
    notify("success", `${movidos.length} item(ns) separados para ${destino}.`);
  }

  return { criarPedidoCaixa, editarItensPedido, atualizarClientePedidos, transferirMesaPedidos, separarItensPedidos };
}

// ── Cenários ────────────────────────────────────────────────────────────────
const item = (name, quantity, extra = {}) => ({ name, quantity, price: 10.5, productId: name.length, ...extra });
const PEDIDOS = [
  { id: "P1", table: "Mesa 01", paymentStatus: "open", status: "received", customer: "Ana", clienteTelefone: "11", items: [item("Smash", 1), item("Kg", 0.35, { peso: true }), item("Suco", 2)] },
  { id: "P2", table: "Mesa 01", paymentStatus: "open", status: "preparing", customer: "", clienteTelefone: null, items: [item("Batata", 1.5)] },
  { id: "P3", table: "Mesa 01", paymentStatus: "paid", status: "delivered", customer: "Zé", items: [item("Velho", 1)] },
  { id: "P4", table: "Mesa 01", paymentStatus: "open", status: "cancelled", customer: "Cx", items: [item("Cancelado", 1)] },
  { id: "P5", table: "Mesa 02", paymentStatus: "open", status: "received", customer: "Bia", items: [item("Salada", 1)] },
  { id: "P6", table: "Mesa 03", paymentStatus: "paid", status: "delivered", customer: "Lu", items: [] },
  { id: "P7", table: "Mesa 04", paymentStatus: "open", status: "received", customer: "Vazio" },
];
const OUTRA_LOJA = { id: "P8", table: "Mesa 01", paymentStatus: "open", status: "received", customer: "Outra", items: [item("Outro", 1)] };
const ESTADOS = [
  { orders: PEDIDOS, ordersAll: [...PEDIDOS, OUTRA_LOJA] },
  { orders: [PEDIDOS[0]], ordersAll: PEDIDOS },
  { orders: [], ordersAll: [] },
  { orders: PEDIDOS, ordersAll: [] },
];
const ERROS = [new Error("falhou"), "texto solto", new Error(""), { message: "obj" }, Object.assign(new Error("recusa"), { recusado: true })];
// Qual serviço falha (e em qual chamada, 1-based; 0 = todas).
const FALHAS = [
  null,
  { servico: "inserirPedido", vez: 0 },
  { servico: "atualizarItensPedido", vez: 0 },
  { servico: "atualizarItensPedido", vez: 2 },
  { servico: "atualizarClientePedido", vez: 0 },
  { servico: "upsertCliente", vez: 0 },
  { servico: "transferirMesaPedido", vez: 0 },
  { servico: "transferirMesaPedido", vez: 2 },
  { servico: "enfileirarImpressaoPedido", vez: 0 },
  { servico: "auditar", vez: 0 },
];
const copia = (v) => JSON.parse(JSON.stringify(v ?? null));

async function rodar(fabrica, cen, fazer) {
  // Mesma sequência de "sorteios" em cada execução (antigo e novo).
  let r = 0;
  vi.spyOn(Math, "random").mockImplementation(() => [0.1, 0.55, 0.99][r++ % 3]);
  const log = [];
  let pedidos = copia(cen.estado.orders);
  const chamadas = {};
  const falha = (nome, args) => {
    chamadas[nome] = (chamadas[nome] || 0) + 1;
    log.push([nome, copia(args)]);
    if (cen.falha && cen.falha.servico === nome && (cen.falha.vez === 0 || cen.falha.vez === chamadas[nome])) throw cen.erro;
  };
  const servico = (nome, retorno) => async (...args) => { falha(nome, args); return retorno(...args); };
  let clientes = [{ telefone: "119", lojaId: 7, nome: "velho" }, { telefone: "1", lojaId: 1 }];
  const ctx = {
    currentUser: { id: 1 },
    canAccess: (u, id) => { log.push(["canAccess", u, id]); return cen.permitido; },
    notify: (...a) => { log.push(["notify", ...a]); return "ret-notify"; },
    auditar: (...a) => { falha("auditar", a); },
    dbReady: cen.dbReady,
    lojaAtual: cen.lojaAtual,
    lojaInfo: cen.lojaInfo,
    orders: cen.estado.orders,
    ordersAll: cen.estado.ordersAll,
    setOrders: (fn) => { pedidos = fn(pedidos); log.push(["setOrders", copia(pedidos)]); },
    setClientes: (fn) => { clientes = fn(clientes); log.push(["setClientes", copia(clientes)]); },
    enfileirarImpressaoPedido: async (...a) => { falha("enfileirarImpressaoPedido", a); return []; },
    mensagemDeItemRecusado: (err) => { log.push(["recusado?", String(err?.message ?? err)]); return err?.recusado ? "Item recusado" : null; },
    copiarItemPedido: (it) => ({ ...it, copiado: true }),
    servicos: {
      inserirPedido: servico("inserirPedido", (p) => (cen.idSalvo ? { ...p, id: cen.idSalvo, salvo: true } : { ...p, salvo: true })),
      atualizarItensPedido: servico("atualizarItensPedido", () => undefined),
      atualizarClientePedido: servico("atualizarClientePedido", () => undefined),
      upsertCliente: servico("upsertCliente", (c) => (cen.clienteSemRetorno ? null : { ...c, nome: c.nome })),
      transferirMesaPedido: servico("transferirMesaPedido", () => undefined),
    },
  };
  const acoes = fabrica(ctx);
  let ret;
  try { ret = { v: await fazer(acoes) }; } catch (e) { ret = { lancou: String(e?.message ?? e) }; }
  return { ret, log, pedidos, clientes };
}

async function comparar(chamada, { falhas = FALHAS, estados = ESTADOS, erros = ERROS.slice(0, 2) } = {}) {
  let n = 0;
  for (const permitido of [true, false])
    for (const dbReady of [true, false])
      for (const lojaInfo of [null, { prefixo: "HAM" }])
        for (const estado of estados)
          for (const falha of falhas)
            for (const erro of falha ? erros : [null])
              for (const clienteSemRetorno of [false, true]) {
                const cen = { permitido, dbReady, lojaAtual: 7, lojaInfo, estado, falha, erro, clienteSemRetorno, idSalvo: n % 3 === 0 ? "P1" : null };
                const a = await rodar(criarAcoesPedidosPdv, cen, chamada);
                const b = await rodar(antigo, cen, chamada);
                expect(a).toEqual(b);
                n += 1;
              }
  expect(n).toBeGreaterThan(100);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-16T14:35:20Z"));
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("appPedidosPdv — equivalência com o App.jsx antigo", { timeout: 120000 }, () => {
  it("criarPedidoCaixa", async () => {
    const entradas = [
      { table: "Mesa 09", command: " ham-1 ", customer: " Cli ", clienteTelefone: "119", items: [item("A", 1), item("Kg", 0.275)] },
      { table: "", command: "X", items: [item("A", 1)] },
      { table: "Mesa 1", command: "", items: [item("A", 1)] },
      { table: "Mesa 1", command: "c1", items: [] },
      { table: "Mesa 1", command: "c1", items: "nada" },
      { table: 5, command: 7, customer: null, items: [item("A", 2)] },
      { table: "Balcão", command: "HAM-9", customer: "", clienteTelefone: "", items: [item("B", 1)] },
    ];
    for (const e of entradas) await comparar((a) => a.criarPedidoCaixa(e), { erros: ERROS });
  });

  it("editarItensPedido", async () => {
    for (const id of ["P1", "P2", "P8", "PX"])
      for (const novos of [[], [item("Novo", 3)], [item("Kg", 0.125), item("Y", 1)]])
        await comparar((a) => a.editarItensPedido(id, novos), { erros: ERROS });
  });

  it("atualizarClientePedidos", async () => {
    const entradas = [
      [["P1", "P2"], { customer: "Nova", clienteTelefone: "(11) 9 8888-7777" }],
      [["P1", null, "", "P5"], { customer: "", clienteTelefone: "" }],
      [["P1"], { customer: "Só nome", clienteTelefone: null }],
      [["P1"], { customer: "  ", clienteTelefone: "55 11" }],
      [["P7", "PX"], { customer: "Zé" }],
      [[], { customer: "A", clienteTelefone: "1" }],
      [null, { customer: "A", clienteTelefone: "1" }],
      [["P8"], { customer: "Outra loja", clienteTelefone: "119" }],
    ];
    for (const [ids, dados] of entradas) await comparar((a) => a.atualizarClientePedidos(ids, dados), { erros: ERROS });
  });

  it("transferirMesaPedidos", async () => {
    const entradas = [
      [["P1", "P2"], "Mesa 07", undefined],
      [["P1", "P2"], " Mesa 07 ", { silencioso: true }],
      [["P1"], "", {}],
      [[], "Mesa 07", {}],
      [null, "Mesa 07", null],
      [["PX", "P7"], "Mesa 10", { silencioso: false }],
      [["P1", "P5", "P8"], 12, {}],
    ];
    for (const [ids, mesa, op] of entradas) await comparar((a) => a.transferirMesaPedidos(ids, mesa, op), { erros: ERROS });
  });

  it("separarItensPedidos", async () => {
    const it = (orderId, index, extra = {}) => ({ orderId, index, name: `i${index}`, quantity: 1, ...extra });
    const entradas = [
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 02", itens: [it("P1", 0)], customer: "Ana", clienteTelefone: "119" },
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 03", itens: [it("P1", 1, { quantity: 0.35 })], customer: "", clienteTelefone: "" },
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 09", itens: [it("P1", 0), it("P2", 0)] },
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 09", itens: [it("P1", 0), it("P1", 2)] },
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 09", itens: [it("P1", 0), it("P1", 1), it("P1", 2), it("P2", 0)] },
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 09", itens: [it("PX", 0)] },
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 01", itens: [it("P1", 0)] },
      { origemMesa: " Mesa 01 ", destinoMesa: "", itens: [it("P1", 0)] },
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 02", itens: [] },
      { origemMesa: "Mesa 01", destinoMesa: "Mesa 02", itens: null },
      { origemMesa: "Mesa 04", destinoMesa: "Mesa 02", itens: [it("P7", 0)] },
      { origemMesa: "Mesa 99", destinoMesa: "Mesa 02", itens: [it("P1", 0)] },
      { origemMesa: undefined, destinoMesa: "Mesa 04", itens: [it("P1", 1)] },
    ];
    for (const e of entradas) await comparar((a) => a.separarItensPedidos(e), { erros: ERROS });
  });
});
