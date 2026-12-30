import { describe, expect, it } from "vitest";
import { inicioDaTendencia } from "./chamadosTendencia.js";

const DIA = 86400000;
const fim = Date.UTC(2026, 11, 26, 23);

describe("inicioDaTendencia", () => {
  it("período com começo é mantido", () => {
    expect(inicioDaTendencia(fim - 7 * DIA, fim, [{ criadoMs: fim - 30 * DIA }])).toBe(fim - 7 * DIA);
  });
  it("sem começo, parte do primeiro chamado", () => {
    expect(inicioDaTendencia(0, fim, [{ criadoMs: fim - 2 * DIA }, { criadoMs: fim - 10 * DIA }, { criadoMs: 0 }])).toBe(fim - 10 * DIA);
  });
  it("sem chamados, mostra o último dia", () => {
    expect(inicioDaTendencia(0, fim, [])).toBe(fim - DIA);
  });
});
