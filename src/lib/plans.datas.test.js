import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bloqueioAcessoEmpresa, diasRestantesTrial, statusAssinatura } from "./plans.js";

// Datas só com dia ("AAAA-MM-DD") valem pelo calendário local: o bug só aparece a oeste de UTC.
beforeAll(() => { vi.stubEnv("TZ", "America/Sao_Paulo"); });
afterAll(() => { vi.unstubAllEnvs(); });

const trial = (dataTrialFim) => ({ status: "trial", dataTrialFim });
const relogio = (ano, mes, dia, hora = 12) => vi.setSystemTime(new Date(ano, mes - 1, dia, hora));

describe("trial com data só com dia, no fuso do Brasil", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("na véspera falta 1 dia", () => {
    relogio(2026, 12, 14);
    expect(diasRestantesTrial(trial("2026-12-15"))).toBe(1);
    expect(statusAssinatura(trial("2026-12-15"))).toMatchObject({ diasTrial: 1, rotulo: "Trial: 1 dia(s)" });
  });

  it("no último dia continua liberado, do começo ao fim do dia", () => {
    for (const hora of [0, 12, 23]) {
      relogio(2026, 12, 15, hora);
      expect(diasRestantesTrial(trial("2026-12-15"))).toBe(0);
      expect(bloqueioAcessoEmpresa(trial("2026-12-15"))).toBeNull();
    }
  });

  it("no dia seguinte bloqueia", () => {
    relogio(2026, 12, 16, 0);
    expect(diasRestantesTrial(trial("2026-12-15"))).toBe(-1);
    expect(bloqueioAcessoEmpresa(trial("2026-12-15"))?.motivo).toBe("trial_vencido");
  });
});
