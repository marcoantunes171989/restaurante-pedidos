import { describe, expect, it } from "vitest";
import {
  formatarKg,
  formatarPesoPrato,
  kgPorHorario,
  kgPorProduto,
  lojaVendePorPeso,
  pratosDosPedidos,
  relatorioVendasPorQuilo,
  valorDoPrato,
} from "./vendasPorQuilo.js";

const AGORA = new Date("2026-12-07T22:00:00");

function prato(kg, precoKg = 79.9, lidoEm = null, nome = "Refeição por kg") {
  return { name: nome, quantity: kg, price: precoKg, unidade: "kg", pesagem: { brutoKg: kg + 0.3, taraKg: 0.3, lidoEm } };
}
function pedido(dia, hora, items, extra = {}) {
  return { createdAtISO: new Date(`${dia}T${hora}:00`).toISOString(), status: "delivered", paymentStatus: "paid", items, ...extra };
}

describe("lojaVendePorPeso", () => {
  it("só com produto marcado Vendido por peso", () => {
    expect(lojaVendePorPeso([{ operacao: { vendaPorPeso: true } }, {}])).toBe(true);
    expect(lojaVendePorPeso([{ operacao: { vendaPorPeso: false } }, { operacao: {} }])).toBe(false);
    expect(lojaVendePorPeso(undefined)).toBe(false);
  });
});

describe("pratosDosPedidos", () => {
  it("cada item em kg é um prato; bebida e outros itens ficam fora", () => {
    const pratos = pratosDosPedidos([pedido("2026-12-07", "12:10", [prato(0.642), prato(0.5), { name: "Refrigerante", quantity: 2, price: 7 }])]);
    expect(pratos).toHaveLength(2);
    expect(pratos.map((p) => p.kg)).toEqual([0.642, 0.5]);
  });

  it("ignora pedido cancelado e pedido não pago", () => {
    const pratos = pratosDosPedidos([
      pedido("2026-12-07", "12:00", [prato(0.4)], { status: "cancelled" }),
      pedido("2026-12-07", "12:00", [prato(0.4)], { paymentStatus: "pending" }),
      pedido("2026-12-07", "12:00", [prato(0.3)]),
    ]);
    expect(pratos).toHaveLength(1);
    expect(pratos[0].kg).toBe(0.3);
  });

  it("horário vem da pesagem; sem pesagem, da hora do pedido", () => {
    const lido = new Date("2026-12-07T13:05:00").toISOString();
    const [a, b] = pratosDosPedidos([pedido("2026-12-07", "11:58", [prato(0.4, 79.9, lido), prato(0.3)])]);
    expect(a.hora).toBe(lido);
    expect(b.hora).toBe(new Date("2026-12-07T11:58:00").toISOString());
  });
});

describe("valorDoPrato", () => {
  it("kg × preço por kg, arredondado no centavo como no caixa", () => {
    expect(valorDoPrato({ quantity: 0.642, price: 79.9 })).toBe(51.3); // 51,2958
    expect(valorDoPrato({ quantity: 0.333, price: 69.9 })).toBe(23.28); // 23,2767
  });
});

describe("relatorioVendasPorQuilo", () => {
  const orders = [
    pedido("2026-12-07", "12:00", [prato(0.642, 79.9, new Date("2026-12-07T12:05:00").toISOString()), prato(0.5, 79.9, new Date("2026-12-07T12:20:00").toISOString())]),
    pedido("2026-12-07", "13:00", [prato(0.358, 79.9, new Date("2026-12-07T13:10:00").toISOString())]),
    pedido("2026-12-07", "13:30", [prato(1, 79.9)], { status: "cancelled" }),
    // Ontem: base de comparação
    pedido("2026-12-06", "12:00", [prato(0.75, 79.9)]),
  ];

  it("totais do período: kg, pratos, peso médio, faturamento e preço médio", () => {
    const r = relatorioVendasPorQuilo({ orders, periodo: "hoje", agora: AGORA });
    expect(r.kg).toBe(1.5);
    expect(r.pratos).toBe(3);
    expect(r.pesoMedioKg).toBeCloseTo(0.5, 6);
    expect(r.faturamento).toBe(51.3 + 39.95 + 28.6);
    expect(r.precoMedioKg).toBeCloseTo((51.3 + 39.95 + 28.6) / 1.5, 6);
  });

  it("compara com o período anterior", () => {
    const r = relatorioVendasPorQuilo({ orders, periodo: "hoje", agora: AGORA });
    expect(r.anterior.kg).toBe(0.75);
    expect(r.variacao.kg).toBeCloseTo(100, 6);
    expect(r.variacao.pratos).toBeCloseTo(200, 6);
  });

  it("sem venda por quilo: zeros e médias vazias (nunca divide por zero)", () => {
    const r = relatorioVendasPorQuilo({ orders: [pedido("2026-12-07", "12:00", [{ name: "Suco", quantity: 1, price: 9 }])], periodo: "hoje", agora: AGORA });
    expect(r.kg).toBe(0);
    expect(r.pratos).toBe(0);
    expect(r.pesoMedioKg).toBeNull();
    expect(r.precoMedioKg).toBeNull();
    expect(r.anterior).toBeNull();
    expect(r.porHorario.pico).toBeNull();
  });

  it("kg por dia contínuo no período, com o pico marcado", () => {
    const r = relatorioVendasPorQuilo({ orders, periodo: "7", agora: AGORA });
    expect(r.porDia.granularidade).toBe("dia");
    expect(r.porDia.pontos).toHaveLength(7);
    expect(r.porDia.pontos.at(-1)).toMatchObject({ rotulo: "07/12", kg: 1.5, pratos: 3, pico: true });
    expect(r.porDia.pontos.at(-2)).toMatchObject({ rotulo: "06/12", kg: 0.75, pico: false });
    expect(r.porDia.pontos[0]).toMatchObject({ kg: 0, pratos: 0 });
    expect(r.porDia.pico.rotulo).toBe("07/12");
  });

  it("período longo agrupa por mês", () => {
    const r = relatorioVendasPorQuilo({ orders, periodo: "periodo", ini: "2026-09-01", fim: "2026-12-07", agora: AGORA });
    expect(r.porDia.granularidade).toBe("mes");
    expect(r.porDia.pontos.map((p) => p.rotulo)).toEqual(["Set/26", "Out/26", "Nov/26", "Dez/26"]);
    expect(r.porDia.pico.rotulo).toBe("Dez/26");
  });
});

describe("kgPorHorario", () => {
  it("faixa contínua de horas pela hora da pesagem, pico no horário de mais kg", () => {
    const pratos = pratosDosPedidos([
      pedido("2026-12-07", "11:00", [prato(0.4, 79.9, new Date("2026-12-07T11:30:00").toISOString())]),
      pedido("2026-12-07", "12:00", [prato(0.6, 79.9, new Date("2026-12-07T13:10:00").toISOString()), prato(0.5, 79.9, new Date("2026-12-07T13:40:00").toISOString())]),
    ]);
    const { pontos, pico } = kgPorHorario(pratos);
    expect(pontos.map((p) => p.rotulo)).toEqual(["11h", "12h", "13h"]);
    expect(pontos.map((p) => p.kg)).toEqual([0.4, 0, 1.1]);
    expect(pico).toMatchObject({ rotulo: "13h", kg: 1.1, pratos: 2, pico: true });
    expect(pontos.filter((p) => p.pico)).toHaveLength(1);
  });
});

describe("kgPorProduto", () => {
  it("separa buffet e churrasco, do maior kg para o menor", () => {
    const pratos = pratosDosPedidos([pedido("2026-12-07", "12:00", [prato(0.5, 69.9, null, "Buffet"), prato(0.8, 99.9, null, "Churrasco"), prato(0.4, 69.9, null, "Buffet")])]);
    const r = kgPorProduto(pratos);
    expect(r.map((p) => p.nome)).toEqual(["Buffet", "Churrasco"]);
    expect(r[0]).toMatchObject({ kg: 0.9, pratos: 2 });
    expect(r[0].pesoMedioKg).toBeCloseTo(0.45, 6);
  });
});

describe("formatação", () => {
  it("kg com 3 casas e prato em gramas", () => {
    expect(formatarKg(1.5)).toBe("1,500 kg");
    expect(formatarKg(null)).toBe("—");
    expect(formatarPesoPrato(0.642)).toBe("642 g");
    expect(formatarPesoPrato(1.2)).toBe("1,200 kg");
  });
});
