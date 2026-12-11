import { describe, it, expect } from "vitest";
import { resumoIa, formatarSegundos, formatarPct, alertaIa } from "./iaIndicadores";

describe("resumoIa", () => {
  it("calcula as taxas", () => {
    const r = resumoIa({ conversas: 100, com_ia: 80, ia_sozinha: 60, encaminhadas: 25, pedidos_pela_ia: 20, mensagens_ia: 300, mediana_resposta_ia_seg: 6.4 });
    expect(r).toMatchObject({ taxaIaSozinha: 0.75, taxaEncaminhamento: 0.25, pedidosPorConversa: 0.25, medianaRespostaSeg: 6.4 });
  });
  it("sem dados ou zerado não quebra", () => {
    expect(resumoIa(null)).toBeNull();
    const z = resumoIa({});
    expect(z.taxaIaSozinha).toBeNull();
    expect(z.medianaRespostaSeg).toBeNull();
  });
  it("não deixa IA sozinha passar do total com IA", () => {
    expect(resumoIa({ com_ia: 5, ia_sozinha: 9 }).iaSozinha).toBe(5);
  });
});

describe("formatação", () => {
  it("segundos e porcentagem", () => {
    expect(formatarSegundos(null)).toBe("—");
    expect(formatarSegundos(7.2)).toBe("7 s");
    expect(formatarSegundos(150)).toBe("3 min");
    expect(formatarPct(0.256)).toBe("26%");
    expect(formatarPct(null)).toBe("—");
  });
});

describe("alertaIa", () => {
  const base = { comIa: 40, iaSozinha: 30, taxaIaSozinha: 0.75, medianaRespostaSeg: 5 };
  it("saudável não alerta", () => expect(alertaIa(base)).toBeNull());
  it("amostra pequena não alerta", () => expect(alertaIa({ ...base, comIa: 5, taxaIaSozinha: 0.1 })).toBeNull());
  it("pouca resolução ou demora alertam", () => {
    expect(alertaIa({ ...base, taxaIaSozinha: 0.4 })).toMatch(/menos da metade/);
    expect(alertaIa({ ...base, medianaRespostaSeg: 90 })).toMatch(/1 minuto/);
  });
});
