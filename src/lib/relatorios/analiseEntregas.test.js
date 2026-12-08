import { describe, expect, it } from "vitest";
import {
  entregasEmRota,
  entregasNoIntervalo,
  entregasPorEntregador,
  produtosAgrupados,
  resumoEntregas,
  valorDaEntrega,
} from "./analiseEntregas.js";

const agora = new Date("2026-12-08T20:00:00");
const iso = (hhmm, dia = "2026-12-08") => new Date(`${dia}T${hhmm}:00`).toISOString();

function pedido(extra) {
  return {
    id: extra.id, table: "Externo · Entrega", status: "ready", paymentStatus: "open",
    createdAtISO: iso("19:00"), items: [{ name: "X-Burger", quantity: 2, price: 20 }], taxaEntrega: 5, ...extra,
  };
}

const ana1 = pedido({ id: "a1", entregadorId: 1, entregadorNome: "Ana", saiuEntregaEmISO: iso("19:20"), entregueClienteEmISO: iso("19:50") });
const ana2 = pedido({ id: "a2", entregadorId: 1, entregadorNome: "Ana", saiuEntregaEmISO: iso("19:40"), items: [{ name: "X-Burger", quantity: 1, price: 20 }, { name: "Refri", quantity: 1, price: 6 }] });
const bia1 = pedido({ id: "b1", entregadorId: 2, entregadorNome: "Bia", saiuEntregaEmISO: iso("19:30") });
const entregueNoCaixa = pedido({ id: "c1", entregadorId: 2, entregadorNome: "Bia", saiuEntregaEmISO: iso("19:10"), status: "delivered" });
const cancelado = pedido({ id: "c2", entregadorId: 2, entregadorNome: "Bia", saiuEntregaEmISO: iso("19:10"), status: "cancelled" });
const ontem = pedido({ id: "o1", entregadorId: 1, entregadorNome: "Ana", saiuEntregaEmISO: iso("10:00", "2026-12-06") });
const naoDespachado = pedido({ id: "n1" });
const todos = [ana1, ana2, bia1, entregueNoCaixa, cancelado, ontem, naoDespachado];

describe("entregas por entregador", () => {
  it("em rota agora: saiu, sem código, não cancelado nem entregue pelo caixa, últimas 24 h", () => {
    expect(entregasEmRota(todos, agora).map((o) => o.id)).toEqual(["b1", "a2"]);
  });

  it("no intervalo conta pela hora de saída e ignora cancelados", () => {
    const lista = entregasNoIntervalo(todos, [new Date("2026-12-08T00:00:00"), new Date("2026-12-08T23:59:59")]);
    expect(lista.map((o) => o.id).sort()).toEqual(["a1", "a2", "b1", "c1"]);
  });

  it("resumo: rota e total médios só das confirmadas", () => {
    const r = resumoEntregas([ana1, ana2]);
    expect(r.entregas).toBe(2);
    expect(r.confirmadas).toBe(1);
    expect(r.mediaRotaMin).toBe(30);
    expect(r.mediaTotalMin).toBe(50);
    expect(r.mediaSaidaMin).toBe(30); // (20 + 40) / 2
  });

  it("agrupa por entregador, mais entregas primeiro", () => {
    const grupos = entregasPorEntregador([ana1, ana2, bia1]);
    expect(grupos.map((g) => [g.nome, g.resumo.entregas])).toEqual([["Ana", 2], ["Bia", 1]]);
    expect(grupos[0].entregas[0].id).toBe("a2"); // mais recente primeiro
  });

  it("produtos somados das entregas", () => {
    expect(produtosAgrupados([ana1, ana2])).toEqual([
      { nome: "X-Burger", quantidade: 3, valor: 60 },
      { nome: "Refri", quantidade: 1, valor: 6 },
    ]);
  });

  it("valor da entrega não soma a taxa duas vezes quando há valor cobrado", () => {
    expect(valorDaEntrega(ana1)).toBe(45);
    expect(valorDaEntrega({ ...ana1, cobrado: { total: 45, taxa: 0, entrega: 5 } })).toBe(45);
  });
});

describe("gráficos por entregador", () => {
  it("entregas por dia com o período anterior", async () => {
    const { serieEntregasPorDia } = await import("./analiseEntregas.js");
    const intervalo = [new Date("2026-12-07T00:00:00"), new Date("2026-12-08T23:59:59")];
    const anteriores = [pedido({ id: "x", saiuEntregaEmISO: iso("19:00", "2026-12-05") })];
    const serie = serieEntregasPorDia([ana1, ana2, bia1], intervalo, anteriores);
    expect(serie.map((p) => [p.rotulo, p.valor, p.anterior])).toEqual([["07/12", 0, 1], ["08/12", 3, 0]]);
  });

  it("faixas do tempo de rota e pontualidade", async () => {
    const { distribuicaoRota, pontualidade } = await import("./analiseEntregas.js");
    expect(distribuicaoRota([ana1, ana2]).find((f) => f.rotulo === "30–45 min").valor).toBe(1);
    expect(pontualidade([ana1], 45)).toEqual({ noPrazo: 0, total: 1, pct: 0 }); // 50 min do pedido à entrega
    expect(pontualidade([ana1], 60).pct).toBe(100);
    expect(pontualidade([ana2], 45)).toBeNull();
  });
});
