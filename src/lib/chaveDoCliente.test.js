import { describe, expect, it } from "vitest";
import { formasDoCelular } from "../../supabase/functions/whatsapp-evolution/celular.js";
import { mesmoTelefone } from "./chaveDoCliente.js";

describe("mesmoTelefone", () => {
  it("celular com e sem o 9 é o mesmo, nos dois sentidos", () => {
    expect(mesmoTelefone("3196992216", "31996992216")).toBe(true);
    expect(mesmoTelefone("31996992216", "3196992216")).toBe(true);
    expect(mesmoTelefone("(31) 99699-2216", "31996992216")).toBe(true);
  });
  it("fixo, DDD diferente, número incompleto e vazio não se misturam", () => {
    expect(mesmoTelefone("1134567890", "11934567890")).toBe(false);
    expect(mesmoTelefone("1134567890", "1134567890")).toBe(true);
    expect(mesmoTelefone("3196992216", "11996992216")).toBe(false);
    expect(mesmoTelefone("31996992216", "319969")).toBe(false);
    for (const vazio of ["", null, undefined]) expect(mesmoTelefone(vazio, vazio)).toBe(false);
  });
  it("segue a regra do robô e do banco (384) para celulares e fixos", () => {
    const numeros = ["2", "3", "4", "5", "6", "7", "8", "9"].flatMap((d) => [`31${d}6992216`, `319${d}6992216`]);
    for (const a of numeros) for (const b of numeros) expect([a, b, mesmoTelefone(a, b)]).toEqual([a, b, formasDoCelular(a).includes(b)]);
  });
});
