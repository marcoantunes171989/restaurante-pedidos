import { describe, expect, it } from "vitest";
import { criarBufferLeitorCartao } from "./leitorCartao";

describe("criarBufferLeitorCartao", () => {
  it("monta o código com teclas rápidas e devolve ao apertar Enter", () => {
    const { processarTecla } = criarBufferLeitorCartao();
    let t = 1000;
    for (const k of "AB12CD34") expect(processarTecla(k, (t += 5))).toBeNull();
    expect(processarTecla("Enter", (t += 5))).toBe("AB12CD34");
  });

  it("reinicia o buffer quando há uma pausa longa (digitação humana, não leitor)", () => {
    const { processarTecla } = criarBufferLeitorCartao({ maxIntervaloMs: 100, minimoCaracteres: 2 });
    let t = 1000;
    processarTecla("1", (t += 5));
    processarTecla("2", (t += 5));
    t += 500; // pausa longa
    processarTecla("3", t);
    processarTecla("4", (t += 5));
    expect(processarTecla("Enter", (t += 5))).toBe("34");
  });

  it("ignora teclas de controle (Shift, Tab, Backspace) sem quebrar o buffer", () => {
    const { processarTecla } = criarBufferLeitorCartao({ minimoCaracteres: 3 });
    let t = 1000;
    processarTecla("A", (t += 5));
    processarTecla("Shift", (t += 5));
    processarTecla("B", (t += 5));
    processarTecla("Tab", (t += 5));
    processarTecla("C", (t += 5));
    expect(processarTecla("Enter", (t += 5))).toBe("ABC");
  });

  it("descarta códigos mais curtos que o mínimo", () => {
    const { processarTecla } = criarBufferLeitorCartao({ minimoCaracteres: 6 });
    let t = 1000;
    processarTecla("1", (t += 5));
    processarTecla("2", (t += 5));
    expect(processarTecla("Enter", (t += 5))).toBeNull();
  });

  it("limpar() zera o buffer imediatamente", () => {
    const { processarTecla, limpar } = criarBufferLeitorCartao();
    let t = 1000;
    processarTecla("1", (t += 5));
    processarTecla("2", (t += 5));
    limpar();
    processarTecla("3", (t += 5));
    expect(processarTecla("Enter", (t += 5))).toBeNull(); // "3" só tem 1 char, < mínimo 4
  });
});
