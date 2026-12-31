import { describe, expect, it } from "vitest";
import { PERIODOS, datasIniciais, hojeISO, rotuloPeriodoSelecionado } from "./periodos.js";
import { PERIODOS_DAS_CONTAS, contaNoPeriodo } from "./contas.js";
import { intervaloPeriodo } from "./relatorios/analiseVendas.js";

describe("períodos", () => {
  it("oferece sempre os mesmos campos", () => {
    expect(PERIODOS.map((p) => p.id)).toEqual(["hoje", "ontem", "7", "15", "30", "mes", "periodo"]);
  });

  it("descreve o período escolhido", () => {
    expect(rotuloPeriodoSelecionado("7")).toBe("7 dias");
    expect(rotuloPeriodoSelecionado("periodo", "2026-11-01", "2026-11-05")).toBe("01/11/2026 a 05/11/2026");
    expect(rotuloPeriodoSelecionado("periodo")).toBe("Datas");
  });

  it("o mês atual vai do dia 1 até hoje", () => {
    const [a, b] = intervaloPeriodo("mes", "", "", new Date(2026, 10, 26, 15));
    expect([a.getDate(), a.getMonth(), b.getDate()]).toEqual([1, 10, 26]);
    expect(hojeISO(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("sempre há um período válido", () => {
  const AGORA = new Date(2026, 11, 31, 15);

  it("nenhum filtro oferece \"Tudo\"", () => {
    expect([...PERIODOS, ...PERIODOS_DAS_CONTAS].map((p) => p.id)).not.toContain("tudo");
  });

  it("\"Datas\" abre nos últimos 30 dias ou, para vencimentos, no mês inteiro", () => {
    expect(datasIniciais(false, AGORA)).toEqual(["2026-12-02", "2026-12-31"]);
    expect(datasIniciais(true, AGORA)).toEqual(["2026-12-01", "2026-12-31"]);
  });

  it("\"30 dias\" das contas mantém a vencida, a sem vencimento e a que vence logo depois da virada do mês", () => {
    const conta = (extra) => ({ status: "pendente", vencimento: "2026-10-05", ...extra });
    const cabe = (l, periodo) => contaNoPeriodo(l, periodo, "", "", AGORA);
    const abertas = [conta(), conta({ vencimento: null }), conta({ vencimento: "2027-01-03" }), conta({ vencimento: "2027-03-01" })];
    expect(abertas.map((l) => cabe(l, "30"))).toEqual([true, true, true, false]);
    expect([cabe(conta({ status: "pago", dataPagamento: "2026-12-20" }), "30"), cabe(conta({ status: "pago", dataPagamento: "2026-10-05" }), "30")]).toEqual([true, false]);
    expect([cabe(conta(), "mes"), cabe(conta({ vencimento: "2027-01-10" }), "proximo")]).toEqual([false, true]);
  });
});
