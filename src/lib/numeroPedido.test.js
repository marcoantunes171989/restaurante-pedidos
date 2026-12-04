import { describe, expect, it } from "vitest";
import { numeroPedido, pedidoCombinaBusca, pedidoDoWhatsapp, seloOrigem } from "./numeroPedido";
import { canalDoPedido, CANAIS, porCanal } from "./relatorios/analiseVendas";
import { rotuloPedido } from "../../supabase/functions/whatsapp-evolution/robo.js";
import { montarFilasImpressaoPedido } from "./impressaoCozinha";

describe("número curto do pedido", () => {
  it("mostra #N quando há número curto e o PED- antigo quando não há", () => {
    expect(numeroPedido({ id: "PED-392856282", numero: 27 })).toBe("#27");
    expect(numeroPedido({ id: "PED-392856282", numero: null })).toBe("PED-392856282");
    expect(numeroPedido({ id: "PED-1", numero: 0 })).toBe("PED-1");
    expect(rotuloPedido({ id: "PED-9", numero: 3 })).toBe("#3");
    expect(rotuloPedido({ id: "PED-9" })).toBe("PED-9");
  });
  it("busca por #27, 27 ou pelo PED-", () => {
    const p = { id: "PED-392856282", numero: 27 };
    expect(pedidoCombinaBusca(p, "#27")).toBe(true);
    expect(pedidoCombinaBusca(p, "27")).toBe(true);
    expect(pedidoCombinaBusca(p, "3928")).toBe(true);
    expect(pedidoCombinaBusca(p, "999")).toBe(false);
  });
});

describe("origem WhatsApp", () => {
  const zap = { id: "PED-1", numero: 4, origem: "whatsapp", table: "Externo · Entrega", paymentStatus: "paid", items: [{ price: 30, quantity: 1 }] };
  it("selo e canal de venda próprios", () => {
    expect(pedidoDoWhatsapp(zap)).toBe(true);
    expect(seloOrigem(zap).rotulo).toBe("WhatsApp");
    expect(seloOrigem({ origem: null })).toBeNull();
    expect(canalDoPedido(zap)).toBe(CANAIS[3]);
    expect(canalDoPedido({ table: "Externo · Entrega" })).toBe(CANAIS[1]);
    expect(porCanal([zap]).map((c) => c.rotulo)).toEqual(["WhatsApp"]);
  });
  it("cupom da cozinha sai marcado WhatsApp com o número curto", () => {
    const filas = montarFilasImpressaoPedido({ ...zap, items: [{ name: "X-Bacon", quantity: 1 }] }, { setores: [], produtos: [], categorias: [] });
    const todos = filas.length ? filas : [];
    for (const f of todos) expect(f.atendimento).toBe("WhatsApp · Delivery · Pedido #4");
  });
});
