import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Janelas em que o operador digita (valor, motivo ou PIN): um toque fora não pode apagar o que foi digitado.
describe("janelas do caixa com digitação não fecham no toque fora", () => {
  it.each(["PdvSangria", "PdvDesconto", "PdvAcrescimo", "PdvCupom", "PdvSenhaSupervisor", "PdvCancelarConta"])("%s", (nome) => {
    expect(readFileSync(`src/pages/pdv/${nome}.jsx`, "utf8")).toMatch(/<Janela\s+fecharNoFundo=\{false\}/);
  });
});
