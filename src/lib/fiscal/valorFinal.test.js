import { describe, expect, it } from "vitest";
import { VALOR_FINAL_NO_SCHEMA, informaValorFinal } from "./valorFinal.js";

describe("informaValorFinal (NT 2026.012)", () => {
  const p = { ambiente: "producao", crt: "4", data: "2027-04-05T03:00:00Z" };
  it("desligado enquanto o pacote oficial não trouxer os campos", () => {
    expect(VALOR_FINAL_NO_SCHEMA).toBe(false);
    expect(informaValorFinal(p)).toBe(false);
  });
  it("com o pacote: cada ambiente começa na sua data, no horário de Brasília", () => {
    const em = (ambiente, data) => informaValorFinal({ ...p, ambiente, data, noSchema: true });
    expect([em("homologacao", "2027-01-25T02:59:59Z"), em("homologacao", "2027-01-25T03:00:00Z")]).toEqual([false, true]);
    expect([em("producao", "2027-03-15T02:59:59Z"), em("producao", "2027-03-15T03:00:00Z")]).toEqual([false, true]);
  });
  it("só Simples sem regime regular e MEI: nos outros regimes o valor final soma IBS e CBS", () => {
    expect(["1", "2", "3", "4"].map((crt) => informaValorFinal({ ...p, crt, noSchema: true }))).toEqual([true, false, false, true]);
  });
});
