import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { promocaoVigente } from "./App.jsx";

// Datas da promoção ("AAAA-MM-DD") valem pelo calendário da loja, o mesmo dos horários e dias da semana.
beforeAll(() => { vi.stubEnv("TZ", "America/Sao_Paulo"); });
afterAll(() => { vi.unstubAllEnvs(); });

const promo = { ativo: true, dataInicio: "2026-12-10", dataFim: "2026-12-15" };
const em = (dia, hora, minuto = 0) => new Date(2026, 11, dia, hora, minuto);

describe("datas das promoções no fuso do Brasil", () => {
  it("vale até o fim do último dia", () => {
    expect(promocaoVigente(promo, em(15, 21))).toBe(true);
    expect(promocaoVigente(promo, em(15, 23, 59))).toBe(true);
    expect(promocaoVigente(promo, em(16, 0))).toBe(false);
  });

  it("não começa na véspera à noite", () => {
    expect(promocaoVigente(promo, em(9, 22))).toBe(false);
    expect(promocaoVigente(promo, em(10, 0))).toBe(true);
  });

  it("a lista e o formulário não leem as datas em UTC", () => {
    const app = readFileSync(new URL("./App.jsx", import.meta.url), "utf8");
    expect(app).not.toMatch(/new Date\(p\.data(Inicio|Fim)\)/);
    const modal = app.slice(app.indexOf("function PromocaoModal("));
    expect(modal.slice(0, modal.indexOf("return ("))).not.toContain("toISOString");
  });
});
