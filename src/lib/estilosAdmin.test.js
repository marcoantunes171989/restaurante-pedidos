import { describe, expect, it } from "vitest";
import * as estilos from "./estilosAdmin.js";

describe("estilosAdmin", () => {
  const entradas = Object.entries(estilos);

  it("todas as constantes são textos não vazios", () => {
    expect(entradas.length).toBeGreaterThan(0);
    for (const [nome, valor] of entradas) {
      expect(typeof valor, nome).toBe("string");
      expect(valor.length, nome).toBeGreaterThan(0);
    }
  });

  it("não tem espaço dentro de valores arbitrários do Tailwind (ex.: rgba(1, 2, 3))", () => {
    for (const [nome, valor] of entradas) expect(valor, nome).not.toMatch(/\[[^\]]*rgba\(\d+, /);
  });

  it("não repete o mesmo valor em dois nomes", () => {
    const valores = entradas.map(([, v]) => v);
    expect(new Set(valores).size).toBe(valores.length);
  });

  it("cores da marca", () => {
    expect(estilos.LARANJA).toBe("#F38525");
    expect(estilos.PETROLEO).toBe("#012E46");
  });
});
