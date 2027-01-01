import { describe, expect, it } from "vitest";
import { TURNOS_PADRAO } from "../../../lib/turnosDoDia.js";
import { montarAnalise } from "./dadosDaAnalise.js";

// Quinta, 31/12/2026, 21h.
const AGORA = new Date(2026, 11, 31, 21);
let id = 0;
const venda = (dia, hora, preco, extra = {}) => ({
  id: (id += 1), createdAtISO: new Date(2026, 11, dia, hora).toISOString(), status: "delivered", paymentStatus: "paid", table: "Mesa 01",
  items: [{ name: "Prato", price: preco, quantity: 1 }], cobrado: { total: preco, taxa: 0 }, pagamentoForma: "Pix", ...extra,
});
const INICIO = venda(1, 12, 10); // a loja já vendia antes do período comparado
const montar = (orders, resto = {}) => montarAnalise({ orders, products: [], periodo: "7", turnos: TURNOS_PADRAO, agora: AGORA, ...resto });
const soma = (l, c) => l.reduce((t, x) => t + x[c], 0);

const SEMANAS = [INICIO,
  venda(18, 12, 100), venda(19, 20, 200), venda(21, 20, 80), venda(24, 12, 60), venda(24, 22, 999), // 24/12 às 22h fica fora: ainda são 21h
  venda(25, 12, 120), venda(26, 20, 300), venda(26, 2, 50), venda(28, 20, 40), venda(31, 12, 60)];

describe("montarAnalise", () => {
  it("compara com os sete dias anteriores, cortados na hora de agora", () => {
    const d = montar(SEMANAS);
    expect(d.vendas).toEqual([570, 440]);
    expect(d.datas).toEqual({ agora: "25/12 a 31/12", antes: "18/12 a 24/12 até esta hora" });
  });

  it("barras, causas e turnos fecham com os dois totais", () => {
    const d = montar(SEMANAS);
    const { pontos } = d.evolucao;
    expect(pontos).toHaveLength(7);
    expect([soma(pontos, "valor"), soma(pontos, "antes")]).toEqual(d.vendas);
    expect(d.causas.porPedidos + d.causas.porValor).toBeCloseTo(570 - 440, 6);
    d.grupos.forEach((g) => expect([soma(g.itens, "atual"), soma(g.itens, "anterior")], g.id).toEqual(d.vendas));
    expect(d.grupos[1].itens.map((t) => t.rotulo)).toEqual(["Almoço, 11h às 15h", "Noite, 18h às 23h", "Outros horários"]);
  });

  it("sexta é comparada com sexta e as frases citam o dia", () => {
    const d = montar(SEMANAS);
    expect(d.evolucao.pontos[0]).toMatchObject({ rotuloLongo: "Sexta", valor: 120, antes: 100 });
    expect(d.frases.map((f) => f.texto)).toEqual(expect.arrayContaining(["Sábado foi o dia que mais cresceu", "Segunda foi o dia que mais caiu"]));
  });

  it("trinta dias vão em semanas, sem perder valor, e a sobra não entra nas frases", () => {
    const d = montar([venda(-35, 12, 10), ...SEMANAS, venda(-20, 12, 70)], { periodo: "30" });
    expect(d.evolucao.pontos).toHaveLength(5);
    expect([soma(d.evolucao.pontos, "valor"), soma(d.evolucao.pontos, "antes")]).toEqual(d.vendas);
    expect(d.evolucao.pontos[0].quem).toBeNull();
    expect(d.evolucao.pontos.at(-1).nome).toBe("de 25/12 a 31/12");
  });

  it("hoje vai por hora e não mostra hora que ainda não chegou", () => {
    const d = montar([INICIO, venda(30, 12, 50), venda(30, 22, 80), venda(31, 12, 70)], { periodo: "hoje" });
    expect(d.vendas).toEqual([70, 50]);
    expect(d.evolucao.pontos.map((p) => p.rotulo)).toEqual(["12"]);
  });

  it("sem base justa não inventa crescimento", () => {
    const novo = montar([venda(24, 12, 60), venda(31, 12, 60)]);
    expect(novo.vendas).toEqual([60, null]);
    expect(novo.semBase).toContain("histórico completo");
    expect([novo.frases, novo.causas, novo.produtos.altas]).toEqual([[], null, []]);
    expect(montar(SEMANAS, { periodo: "tudo" }).semBase).toContain("data inicial");
  });

  it("cancelar menos é bom; cancelar mais pede ação", () => {
    const cancelado = (dia) => venda(dia, 12, 30, { status: "cancelled" });
    const menos = montar([...SEMANAS, cancelado(19), cancelado(20), cancelado(26)]);
    const mais = montar([...SEMANAS, cancelado(19), cancelado(26), cancelado(27)]);
    expect(menos.frases.find((f) => f.texto === "Menos cancelamentos")).toMatchObject({ bom: true, detalhe: "Antes 2, agora 1" });
    expect(mais.frases.find((f) => f.texto === "Mais cancelamentos")).toMatchObject({ destinos: ["relatorios:cupom"] });
  });

  it("loja sem financeiro não vê quanto sobrou; sem os lançamentos, fica em branco", () => {
    const sobrou = (d) => d.indicadores.find((i) => i.rotulo.startsWith("Sobrou"));
    expect(sobrou(montar(SEMANAS, { comFinanceiro: false }))).toBeUndefined();
    expect(sobrou(montar(SEMANAS)).par).toEqual([null, null]);
  });
});
