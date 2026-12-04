import { describe, expect, it } from "vitest";
import {
  pedidoJuntavel, pedidosEmAberto, acharPedido, marcarIncluidos, contextoPedidosAbertos, MARCA_INCLUIDO,
} from "../../supabase/functions/whatsapp-evolution/juntar.js";
import { FERRAMENTAS_IA } from "../../supabase/functions/whatsapp-evolution/ia.js";

const agora = new Date("2026-12-01T15:00:00Z");
const ped = (o) => ({ id: "PED-1", numero: 7, status: "recebido", status_pagamento: "aberto", criado_em: "2026-12-01T14:30:00Z", itens: [{ name: "X-Bacon", price: 28.9, quantity: 2 }], ...o });

describe("juntar pedidos", () => {
  it("só aceita pedido aguardando preparo e não pago", () => {
    expect(pedidoJuntavel(ped()).ok).toBe(true);
    expect(pedidoJuntavel(ped({ status: "pendente" })).ok).toBe(true);
    expect(pedidoJuntavel(ped({ status: "preparando" }))).toMatchObject({ ok: false, motivo: expect.stringContaining("cozinha já começou") });
    expect(pedidoJuntavel(ped({ status: "cancelado" })).ok).toBe(false);
    expect(pedidoJuntavel(ped({ status_pagamento: "pago" }))).toMatchObject({ ok: false, motivo: expect.stringContaining("já foi pago") });
    expect(pedidoJuntavel(null).ok).toBe(false);
  });

  it("pedidos em aberto: só os juntáveis das últimas 6 h, mais recente primeiro", () => {
    const lista = [
      ped({ id: "PED-A", criado_em: "2026-12-01T13:00:00Z" }),
      ped({ id: "PED-B", criado_em: "2026-12-01T14:50:00Z" }),
      ped({ id: "PED-C", status: "preparando" }),
      ped({ id: "PED-D", criado_em: "2026-12-01T06:00:00Z" }),
    ];
    expect(pedidosEmAberto(lista, agora).map((p) => p.id)).toEqual(["PED-B", "PED-A"]);
  });

  it("acha o pedido pelo código ou pelo número curto", () => {
    const lista = [ped({ id: "PED-9", numero: 3 }), ped({ id: "PED-8", numero: 12 })];
    expect(acharPedido(lista, "ped-9").id).toBe("PED-9");
    expect(acharPedido(lista, "#12").id).toBe("PED-8");
    expect(acharPedido(lista, "3").id).toBe("PED-9");
    expect(acharPedido(lista, "#99")).toBeNull();
    expect(acharPedido(lista, "")).toBeNull();
  });

  it("marca os itens incluídos depois, mantendo a observação do cliente", () => {
    const [a, b] = marcarIncluidos([{ name: "Coca", observation: "gelada" }, { name: "Batata" }]);
    expect(a.observation).toBe(`${MARCA_INCLUIDO} · gelada`);
    expect(b.observation).toBe(MARCA_INCLUIDO);
  });

  it("contexto para a IA manda PERGUNTAR antes de incluir", () => {
    const txt = contextoPedidosAbertos([ped()]);
    expect(txt).toContain("#7");
    expect(txt).toContain("PERGUNTE");
    expect(txt).toContain("incluir_no_pedido");
    expect(contextoPedidosAbertos([])).toBe("");
  });

  it("a IA tem as ferramentas incluir_no_pedido e juntar_pedidos com o mesmo formato de itens", () => {
    const incluir = FERRAMENTAS_IA.find((f) => f.name === "incluir_no_pedido");
    const juntar = FERRAMENTAS_IA.find((f) => f.name === "juntar_pedidos");
    const registrar = FERRAMENTAS_IA.find((f) => f.name === "registrar_pedido");
    expect(incluir.input_schema.properties.itens).toBe(registrar.input_schema.properties.itens);
    expect(juntar.input_schema.required).toEqual(["pedido_principal", "pedido_extra"]);
  });
});
