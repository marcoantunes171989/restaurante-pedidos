// @vitest-environment jsdom
// Quando o custo do dia da venda é relido: a cada mudança no cadastro, nunca a cada venda; falha tenta de novo.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCustosDasVendas } from "./useCustosDasVendas.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const pizza = (cost, estoque = 1) => [{ id: 1, name: "Pizza", cost, estoque }];
const venda = (id) => ({ id, paymentStatus: "paid", items: [{ name: "Pizza", quantity: 1 }] });
let raiz; let rpc;
const tela = {};
const cliente = {};
// eslint-disable-next-line react-hooks/immutability -- componente de teste: guarda o resultado fora para o teste conferir
function TelaFixa(p) { tela.visto = useCustosDasVendas(cliente, p.pedidos, p.produtos, p.loja ?? 1, p.ativo ?? true); return null; }
const mostrar = (p) => act(async () => { raiz.render(<TelaFixa {...p} />); });

describe("useCustosDasVendas", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    rpc = vi.fn().mockResolvedValue({ data: [{ pedido: "A", produto: "Pizza", custo: 40 }], error: null });
    cliente.rpc = (...a) => rpc(...a);
    raiz = createRoot(document.createElement("div"));
  });
  afterEach(async () => { await act(async () => raiz.unmount()); vi.useRealTimers(); });

  it("relê ao mudar o custo ou a loja, não a cada venda nem ao mudar o estoque", async () => {
    await mostrar({ pedidos: [venda("A")], produtos: pizza(60) });
    expect(tela.visto[0].items[0].custoNaVenda).toBe(40);
    await mostrar({ pedidos: [venda("A"), venda("B")], produtos: pizza(60, 9) });
    expect(rpc).toHaveBeenCalledTimes(1);
    await mostrar({ pedidos: [venda("A")], produtos: pizza(70) });
    expect(rpc).toHaveBeenCalledTimes(2);
    await mostrar({ pedidos: [venda("A")], produtos: pizza(70), loja: 2 });
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("venda nova relê uma vez só, dez minutos depois, por mais vendas que entrem", async () => {
    await mostrar({ pedidos: [venda("A")], produtos: pizza(60) });
    await mostrar({ pedidos: [venda("A"), venda("B")], produtos: pizza(60) });
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    await mostrar({ pedidos: [venda("A"), venda("B"), venda("C")], produtos: pizza(60) });
    expect(rpc).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    expect(rpc).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(3_600_000); });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("falha tenta de novo depois de um minuto; sem permissão não insiste", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "rede" } });
    await mostrar({ pedidos: [venda("A")], produtos: pizza(60) });
    expect(tela.visto[0].items[0].custoNaVenda).toBeUndefined();
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect([rpc.mock.calls.length, tela.visto[0].items[0].custoNaVenda]).toEqual([2, 40]);
    rpc.mockResolvedValue({ data: null, error: { message: "forbidden" } });
    await mostrar({ pedidos: [venda("A")], produtos: pizza(80) });
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("quem não tem o painel não consulta", async () => {
    await mostrar({ pedidos: [venda("A")], produtos: pizza(60), ativo: false });
    expect(rpc).not.toHaveBeenCalled();
  });
});
