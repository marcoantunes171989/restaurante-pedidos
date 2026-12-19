import { describe as grupo, expect as esperar, it as caso } from "vitest";
import { formatarDuracaoMin as formatarMin } from "./duracaoMin.js";

// Fórmula de referência (a que existia no App.jsx), mantida aqui só para comparação.
function formatoDeReferencia(minutos) {
  const inteiro = Math.max(0, Math.round(Number(minutos) || 0));
  if (inteiro < 60) return `${inteiro}min`;
  const horas = Math.floor(inteiro / 60);
  const resto = inteiro % 60;
  return resto === 0 ? `${horas}h` : `${horas}h ${resto}min`;
}

grupo("formatação de duração em minutos", () => {
  caso("valores de exemplo", () => {
    esperar(formatarMin(42)).toBe("42min");
    esperar(formatarMin(120)).toBe("2h");
    esperar(formatarMin(3025)).toBe("50h 25min");
  });
  caso("coincide com a fórmula de referência numa grande variedade de entradas", () => {
    const amostras = [null, undefined, "", "abc", NaN, -5, -0.4, 0, 0.5, 0.49, 59, 59.5, 60, 61, 119.6, 120, 1440, "75", "7,5", 1e6, Infinity];
    for (let i = 0; i < 400; i += 1) amostras.push(i * 3.7, -i);
    for (const amostra of amostras) esperar(formatarMin(amostra)).toBe(formatoDeReferencia(amostra));
  });
});
