import { afterEach, describe, expect, it, vi } from "vitest";
import { promocaoVigente } from "./promocaoRegras.js";

afterEach(() => vi.unstubAllEnvs());

const happyHour = { ativo: true, horaInicio: "17:00:00", horaFim: "19:00:00" };
// 11/12/2026 (sexta), 22:30 UTC = 19:30 em São Paulo = 18:30 em Manaus.
const noite = new Date("2026-12-11T22:30:00Z");

describe("promoção no fuso da loja", () => {
  it.each(["America/Sao_Paulo", "America/Manaus", "Asia/Tokyo"])("não depende do fuso do aparelho (%s)", (aparelho) => {
    vi.stubEnv("TZ", aparelho);
    expect(promocaoVigente(happyHour, noite, "America/Sao_Paulo")).toBe(false);
    expect(promocaoVigente(happyHour, noite, "America/Manaus")).toBe(true);
  });

  it("dia da semana e datas também são os da loja", () => {
    vi.stubEnv("TZ", "UTC");
    const viradaUtc = new Date("2026-12-12T01:00:00Z"); // sábado em UTC, sexta 22h na loja
    expect(promocaoVigente({ diasSemana: [5] }, viradaUtc)).toBe(true);
    expect(promocaoVigente({ diasSemana: [6] }, viradaUtc)).toBe(false);
    expect(promocaoVigente({ dataFim: "2026-12-11" }, viradaUtc)).toBe(true);
    expect(promocaoVigente({ dataInicio: "2026-12-12" }, viradaUtc)).toBe(false);
  });

  it("sem fuso, em branco ou inválido, vale São Paulo, como no banco", () => {
    vi.stubEnv("TZ", "America/Manaus");
    for (const fuso of [undefined, null, " ", "Lugar/Nenhum"]) expect(promocaoVigente(happyHour, noite, fuso)).toBe(false);
  });

  it("meia-noite é 00:00, e os dois limites do horário contam", () => {
    const meiaNoite = new Date("2026-12-11T03:00:00Z");
    expect(promocaoVigente({ horaInicio: "00:00", horaFim: "01:00" }, meiaNoite)).toBe(true);
    expect(promocaoVigente(happyHour, new Date("2026-12-11T22:00:59Z"))).toBe(true);
    expect(promocaoVigente(happyHour, new Date("2026-12-11T22:01:00Z"))).toBe(false);
  });
});
