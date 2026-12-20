import { describe, expect, it } from "vitest";
import {
  montarFixture,
  seletoresDoCss,
  sorteador,
  variaveisDoCss,
  vocabularioDeClasses,
} from "../../scripts/dev/comparar-css.mjs";

const contar = () => { let n = 0; return () => n++; };

describe("comparar-css: seletor vira HTML que o casa", () => {
  it("monta classes, atributo de classe e estado desabilitado", () => {
    const { html } = montarFixture('.a.b[class~="bg-[#012E46]"]:not(:disabled)', contar());
    expect(html).toContain('class="a b bg-[#012E46]"');
    expect(html).not.toContain("disabled");
    expect(montarFixture("button:disabled", contar()).html).toContain("<button");
    expect(montarFixture("button:disabled", contar()).html).toContain('disabled=""');
  });

  it("aninha descendente e filho, e põe irmão ao lado", () => {
    expect(montarFixture(".a .b", contar()).html).toMatch(/class="a"[^>]*><div[^>]*class="b"/);
    expect(montarFixture(".a + .b", contar()).html).toMatch(/class="a"[^>]*><\/div><div[^>]*class="b"/);
  });

  it("marca estado forçado e pseudo-elemento lido; recusa os que não lê", () => {
    const hover = montarFixture(".x:hover", contar());
    expect(hover.html).toContain('data-st="hover"');
    expect(montarFixture(".x::before", contar()).elementos[0].pseudoEl).toBe("before");
    expect(montarFixture(".x::-webkit-scrollbar", contar()).elementos[0].naoSuportado).toBe(true);
  });

  it(":has vira filho e :is usa a primeira alternativa", () => {
    expect(montarFixture(".a:has(> .b)", contar()).html).toMatch(/class="a"[^>]*><div[^>]*class="b"/);
    expect(montarFixture(":is(.p, .q) .z", contar()).html).toContain('class="p"');
  });

  it("devolve null para lista de seletores e para seletor inválido", () => {
    expect(montarFixture(".a, .b", contar())).toBeNull();
    expect(montarFixture("[", contar())).toBeNull();
  });
});

describe("comparar-css: leitura da folha", () => {
  const css = "@media (min-width:1px){.a,.b>.c{--x:1;color:red}}@keyframes k{from{color:red}}.d{--y:2}";
  it("lista seletores fora de keyframes e variáveis declaradas", () => {
    expect(seletoresDoCss(css).sort()).toEqual([".a", ".b>.c", ".d"]);
    expect(variaveisDoCss(css).sort()).toEqual(["--x", "--y"]);
  });

  it("vocabulário traz classes e valores de [class~=]", () => {
    expect(vocabularioDeClasses('.a .b{} [class~="bg-[#fff]"].a{}')).toEqual(["a", "b", "bg-[#fff]"]);
  });

  it("sorteador é repetível", () => {
    const a = sorteador(7); const b = sorteador(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
