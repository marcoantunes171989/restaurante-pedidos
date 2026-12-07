import { describe, it, expect, vi } from "vitest";
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, rpc: vi.fn(), from: vi.fn() }) }));
const { entregaConfirmadaParaCliente } = await import("./supabase");

// Visão do cliente: entrega confirmada pelo entregador (migration 292) aparece como "Entregue".
describe("entregaConfirmadaParaCliente", () => {
  it("pedido despachado e confirmado vira entregue para o cliente", () => {
    const p = { status: "ready", paymentStatus: "pending", entregueClienteEmISO: "2026-12-07T17:04:00Z" };
    expect(entregaConfirmadaParaCliente(p).status).toBe("delivered");
    expect(p.status).toBe("ready"); // não altera o objeto original
  });
  it("sem confirmação ou cancelado continua como está", () => {
    expect(entregaConfirmadaParaCliente({ status: "ready" }).status).toBe("ready");
    expect(entregaConfirmadaParaCliente({ status: "cancelled", entregueClienteEmISO: "x" }).status).toBe("cancelled");
  });
});
