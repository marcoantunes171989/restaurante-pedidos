import { describe as grupo, expect as esperar, it as caso, vi, beforeEach as antesDeCada } from "vitest";

// Migration 195: o acompanhamento público usa pub_acompanhar_pedidos. As
// funções antigas (pub_pedidos_cliente/pub_pedidos_comanda) estão fechadas
// para anon no HML ("permission denied") e só servem de reserva quando a nova
// ainda não existe no banco.
const respostasPorRpc = { rpc: {} };
const rpcSimulada = vi.fn(async (nome) => respostasPorRpc.rpc[nome] || { data: null, error: { code: "PGRST202", message: "Could not find the function" } });

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ rpc: rpcSimulada, from: () => ({}), storage: { from: () => ({}) }, channel: () => ({ on: () => ({ subscribe: () => {} }) }), removeChannel: () => {} }),
}));

const { rpcPedidosCliente: pedidosDoCliente, rpcPedidosComanda: pedidosDaComanda } = await import("./supabase.js");
antesDeCada(() => { respostasPorRpc.rpc = {}; rpcSimulada.mockClear(); });

const TELEFONE_CLIENTE = "11900000001";

/** Linha crua devolvida pela RPC (colunas em snake_case, como vem do banco). */
const LINHA_DO_BANCO = {
  id: "PED-1", mesa: "Externo · Retirada", comanda: "EXT-000001", cliente: "Maria", status: "preparando", status_pagamento: "aberto",
  criado_em: "2026-11-20T15:00:00Z", atualizado_em: "2026-11-20T15:05:00Z", preparo_em: "2026-11-20T15:03:00Z", pronto_em: null,
  itens: [{ name: "Batata", price: 18.9, quantity: 1 }], loja_id: 9, cliente_telefone: TELEFONE_CLIENTE, setor_status: {}, pagamento_forma: null,
};

grupo("acompanhamento público dos pedidos (migration 195)", () => {
  caso("pedido externo: chama a RPC nova com o telefone e devolve o status no formato do app", async () => {
    respostasPorRpc.rpc.pub_acompanhar_pedidos = { data: [LINHA_DO_BANCO], error: null };
    const pedidos = await pedidosDoCliente({ lojaId: 9, telefone: TELEFONE_CLIENTE });
    esperar(rpcSimulada).toHaveBeenCalledWith("pub_acompanhar_pedidos", { p_loja_id: 9, p_telefone: TELEFONE_CLIENTE, p_comanda: null });
    esperar(pedidos).toHaveLength(1);
    esperar(pedidos[0]).toMatchObject({ id: "PED-1", status: "preparing", paymentStatus: "open", clienteTelefone: TELEFONE_CLIENTE, lojaId: 9, command: "EXT-000001" });
    esperar(pedidos[0].preparoEmISO).toBe("2026-11-20T15:03:00Z");
  });
  caso("pedido de mesa: chama a RPC nova com a comanda", async () => {
    respostasPorRpc.rpc.pub_acompanhar_pedidos = { data: [{ ...LINHA_DO_BANCO, status: "finalizado" }], error: null };
    const pedidos = await pedidosDaComanda({ lojaId: 9, comanda: "HAM-0001" });
    esperar(rpcSimulada).toHaveBeenCalledWith("pub_acompanhar_pedidos", { p_loja_id: 9, p_telefone: null, p_comanda: "HAM-0001" });
    esperar(pedidos[0].status).toBe("ready");
  });
  caso("sem pedidos devolve lista vazia, sem tratar como erro", async () => {
    respostasPorRpc.rpc.pub_acompanhar_pedidos = { data: [], error: null };
    esperar(await pedidosDoCliente({ lojaId: 9, telefone: TELEFONE_CLIENTE })).toEqual([]);
    respostasPorRpc.rpc.pub_acompanhar_pedidos = { data: null, error: null };
    esperar(await pedidosDoCliente({ lojaId: 9, telefone: TELEFONE_CLIENTE })).toEqual([]);
  });
  caso("banco sem a 195: recorre às funções antigas (ambientes em que ainda estão abertas)", async () => {
    respostasPorRpc.rpc.pub_pedidos_cliente = { data: [LINHA_DO_BANCO], error: null };
    const pedidos = await pedidosDoCliente({ lojaId: 9, telefone: TELEFONE_CLIENTE });
    esperar(rpcSimulada.mock.calls.map((chamada) => chamada[0])).toEqual(["pub_acompanhar_pedidos", "pub_pedidos_cliente"]);
    esperar(pedidos[0].id).toBe("PED-1");
    respostasPorRpc.rpc.pub_pedidos_comanda = { data: [LINHA_DO_BANCO], error: null };
    esperar((await pedidosDaComanda({ lojaId: 9, comanda: "HAM-0001" }))[0].id).toBe("PED-1");
  });
  caso("erro real (permissão, rede) não vira lista vazia: sobe para a tela avisar", async () => {
    respostasPorRpc.rpc.pub_acompanhar_pedidos = { data: null, error: { code: "42501", message: "permission denied for function pub_acompanhar_pedidos" } };
    await esperar(pedidosDoCliente({ lojaId: 9, telefone: TELEFONE_CLIENTE })).rejects.toMatchObject({ code: "42501" });
    esperar(rpcSimulada).toHaveBeenCalledTimes(1);
  });
  caso("função nova ausente e antiga negada: o erro da antiga sobe (a tela mostra 'não foi possível consultar')", async () => {
    respostasPorRpc.rpc.pub_pedidos_cliente = { data: null, error: { code: "42501", message: "permission denied for function pub_pedidos_cliente" } };
    await esperar(pedidosDoCliente({ lojaId: 9, telefone: TELEFONE_CLIENTE })).rejects.toMatchObject({ code: "42501" });
  });
});
