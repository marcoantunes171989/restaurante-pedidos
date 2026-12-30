import { describe, expect, it } from "vitest";
import { htmlComprovanteAberturaCaixa, htmlComprovanteSangria, montarHtmlCupomTermico } from "./pdvCuponsTermicos";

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

  it("sem permissão de ver a gaveta, sai só o valor do movimento", () => {
    expect(htmlComprovanteSangria(base)).toMatch(/Dinheiro antes[\s\S]*Fica na gaveta/);
    const html = htmlComprovanteSangria({ ...base, mostraGaveta: false });
    expect(html).toMatch(/80,00/);
    expect(html).not.toMatch(/Dinheiro antes|Fica na gaveta|200,00|280,00/);
  });

  it("o valor em destaque fica em uma linha: quem quebra é o rótulo", () => {
    expect(htmlComprovanteAberturaCaixa({ valor: 10000 })).toMatch(/<div class="row b big valor"><span>FUNDO DE TROCO<\/span><span>R\$\s10\.000,00<\/span>/);
    expect(montarHtmlCupomTermico("x", "")).toContain(".pc .destaque .valor>span:last-child{flex-shrink:0;white-space:nowrap}");
  });

  it("sem tipo continua sendo o comprovante de sangria", () => {
    expect(htmlComprovanteSangria(base)).toContain("COMPROVANTE DE SANGRIA");
  });
});
