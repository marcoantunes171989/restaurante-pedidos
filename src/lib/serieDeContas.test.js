import { describe, expect, it } from "vitest";
import { previaDaRecorrente, previaDasParcelas, textoDaSerie, vencimentoDaSerie, vencimentoDeSerieValido } from "./serieDeContas.js";

describe("vencimento da série", () => {
  it("dia 31 vira o último dia do mês e volta, como no banco", () => {
    expect([0, 1, 2, 3, 4].map((n) => vencimentoDaSerie("2027-01-31", "mensal", n))).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  });
  it("semanal, anual e virada de ano", () => {
    expect(vencimentoDaSerie("2026-12-28", "semanal", 1)).toBe("2027-01-04");
    expect(vencimentoDaSerie("2028-02-29", "anual", 1)).toBe("2029-02-28");
    expect(vencimentoDaSerie("2026-11-30", "mensal", 3)).toBe("2027-02-28");
  });
  it("recusa ano digitado errado", () => {
    const hoje = new Date(2026, 11, 26, 22);
    expect(vencimentoDeSerieValido("2026-12-01", hoje)).toBe(true);
    expect(vencimentoDeSerieValido("0202-12-01", hoje)).toBe(false);
    expect(vencimentoDeSerieValido("2062-12-01", hoje)).toBe(false);
    expect(vencimentoDeSerieValido("", hoje)).toBe(false);
  });
});

describe("prévia das parcelas", () => {
  const compra = { valor: 100, parcelas: "3", vencimento: "2027-01-31" };
  it("a soma das parcelas é exatamente o total", () => {
    for (const [valor, parcelas] of [[100, 3], [0.29, 7], [1999.99, 12], [1, 60]]) {
      const p = previaDasParcelas({ ...compra, valor, parcelas });
      expect(Math.round((p.maiores * p.valorMaior + (p.parcelas - p.maiores) * p.valor) * 100)).toBe(Math.round(valor * 100));
    }
  });
  it("valor de cada parcela multiplica", () => {
    expect(previaDasParcelas({ ...compra, valor: 49.99, valorDe: "parcela" })).toMatchObject({ total: 149.97, valor: 49.99, maiores: 0, ultima: "2027-03-31" });
  });
  it("sem dados que sirvam, não há prévia", () => {
    for (const x of [{ parcelas: 1 }, { parcelas: 61 }, { parcelas: "" }, { valor: 0 }, { valor: 0.02 }, { vencimento: "" }]) expect(previaDasParcelas({ ...compra, ...x })).toBeNull();
  });
});

it("recorrente: quantas contas nascem e quantas já venceram", () => {
  const hoje = new Date(2026, 11, 26, 22);
  expect(previaDaRecorrente("2026-12-26", "mensal", hoje)).toEqual({ contas: 2, vencidas: 0 });
  expect(previaDaRecorrente("2026-12-26", "anual", hoje)).toEqual({ contas: 2, vencidas: 0 });
  expect(previaDaRecorrente("2027-06-10", "mensal", hoje)).toEqual({ contas: 1, vencidas: 0 });
  expect(previaDaRecorrente("2025-12-25", "semanal", hoje)).toEqual({ contas: 61, vencidas: 53 });
});

it("texto na lista e na planilha", () => {
  expect(textoDaSerie({})).toBe("");
  expect(textoDaSerie({ serieId: 1, parcela: 2, parcelas: 10 })).toBe("Parcela 2 de 10");
  expect(textoDaSerie({ serieId: 1, parcela: 2, parcelas: null })).toBe("Repete");
});
