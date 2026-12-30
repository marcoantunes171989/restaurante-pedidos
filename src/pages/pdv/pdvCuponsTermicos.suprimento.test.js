import { describe, expect, it } from "vitest";
import { htmlComprovanteSangria } from "./pdvCuponsTermicos";

describe("comprovante de suprimento", () => {
  const base = { valor: 80, motivo: "Reforço de troco", dinheiroAntes: 200, dinheiroDepois: 280, operadorNome: "Ana" };

  it("sai como SUPRIMENTO, somando, com o motivo e as assinaturas", () => {
    const html = htmlComprovanteSangria({ ...base, tipo: "suprimento", via: 2 });
    expect(html).toContain("COMPROVANTE DE SUPRIMENTO");
    expect(html).toMatch(/\+ R\$\s*80,00/);
    expect(html).toContain("Reforço de troco");
    expect(html).toContain("FICA NO CAIXA");
    expect(html).not.toContain("SANGRIA");
  });

  it("sem tipo continua sendo o comprovante de sangria", () => {
    expect(htmlComprovanteSangria(base)).toContain("COMPROVANTE DE SANGRIA");
  });
});
