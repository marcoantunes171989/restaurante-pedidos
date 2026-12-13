import { describe, expect, it } from "vitest";
import { horaCurta } from "./periodos.js";

describe("horaCurta", () => {
  it("tira os segundos do horário do banco e mantém o que já está curto", () => {
    expect(horaCurta("19:00:00")).toBe("19:00");
    expect(horaCurta("08:30")).toBe("08:30");
  });
  it("sem horário, devolve vazio", () => {
    expect(horaCurta(null)).toBe("");
    expect(horaCurta("")).toBe("");
  });
});
