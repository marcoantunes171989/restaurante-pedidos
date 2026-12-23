import { describe, expect, it } from "vitest";
import { altasEQuedas, comparar, compararGrupos, intervalosComparados, textoDoIntervalo } from "./comparativoVendas.js";

describe("comparativo entre períodos", () => {
  it("calcula diferença e variação, sem inventar percentual quando o anterior é zero", () => {
    expect(comparar(150, 100)).toMatchObject({ diferenca: 50, pct: 50 });
    expect(comparar(80, 0)).toMatchObject({ diferenca: 80, pct: null });
    expect(comparar(80, null)).toMatchObject({ diferenca: null, pct: null });
  });

  it("junta os grupos dos dois períodos e separa altas de quedas", () => {
    const linhas = compararGrupos(
      [{ rotulo: "Pix", valor: 90 }, { rotulo: "Dinheiro", valor: 10 }, { rotulo: "Débito", valor: 30 }],
      [{ rotulo: "Dinheiro", valor: 60 }, { rotulo: "Débito", valor: 30 }, { rotulo: "Crédito", valor: 20 }],
    );
    const { altas, quedas } = altasEQuedas(linhas);
    expect(altas.map((l) => l.rotulo)).toEqual(["Pix"]);
    expect(quedas.map((l) => l.rotulo)).toEqual(["Dinheiro", "Crédito"]);
  });

  it("descreve os intervalos comparados e não compara o histórico inteiro", () => {
    const agora = new Date(2026, 11, 23, 15, 0);
    const sete = intervalosComparados("7", "", "", agora);
    expect(textoDoIntervalo(sete.atual)).toBe("17/12 a 23/12");
    expect(textoDoIntervalo(sete.anterior)).toBe("10/12 a 16/12");
    expect(textoDoIntervalo(intervalosComparados("hoje", "", "", agora).anterior)).toBe("22/12");
    expect(intervalosComparados("tudo", "", "", agora)).toBeNull();
  });
});
