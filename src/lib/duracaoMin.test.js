import { describe, expect, it } from "vitest";
import { formatarDuracaoMin } from "./duracaoMin.js";

// Regra antiga (src/App.jsx, HEAD), copiada só para comparar.
function antiga(mins) {
  const m = Math.max(0, Math.round(Number(mins) || 0));
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60), mm = m % 60;
  return mm === 0 ? `${h}h` : `${h}h ${mm}min`;
}

describe("formatarDuracaoMin", () => {
  it("exemplos conhecidos", () => {
    expect(formatarDuracaoMin(42)).toBe("42min");
    expect(formatarDuracaoMin(120)).toBe("2h");
    expect(formatarDuracaoMin(3025)).toBe("50h 25min");
  });
  it("igual à regra antiga em muitas entradas", () => {
    const entradas = [null, undefined, "", "abc", NaN, -5, -0.4, 0, 0.5, 0.49, 59, 59.5, 60, 61, 119.6, 120, 1440, "75", "7,5", 1e6, Infinity];
    for (let i = 0; i < 400; i += 1) entradas.push(i * 3.7, -i);
    for (const e of entradas) expect(formatarDuracaoMin(e)).toBe(antiga(e));
  });
});
