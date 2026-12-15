import { describe, it, expect } from "vitest";
import { leiturasDaUf, trechosDaLinha, resumoDaLinha, barrasDaUf } from "./monitorSefaz.js";

const AGORA = Date.UTC(2026, 11, 15, 12, 30);
const linha = (hora, minutos) => ({ modelo: "nfe", autorizador: "SP", hora, minutos });

describe("linha das últimas 24 horas", () => {
  it("lê só a janela de 24 h, do autorizador da UF", () => {
    const horas = [linha("2026-12-14T12:00:00Z", "x".repeat(60)), { ...linha("2026-12-15T12:00:00Z", "o".repeat(60)), autorizador: "BA" }];
    const l = leiturasDaUf(horas, "SP", "nfe", AGORA);
    expect(l).toHaveLength(29); // de 12:31 a 12:59 de ontem
    expect(l.every((x) => x.status === "indisponivel")).toBe(true);
  });

  it("uma leitura vale até 6 minutos; depois é buraco, nunca operando", () => {
    const l = [{ t: AGORA - 20 * 60000, status: "operando" }, { t: AGORA - 15 * 60000, status: "operando" }, { t: AGORA - 2 * 60000, status: "instavel" }];
    const t = trechosDaLinha(l, AGORA);
    expect(t.map((x) => [x.status, (x.ate - x.de) / 60000, x.emenda])).toEqual([["operando", 11, null], ["instavel", 3, null]]);
    expect(resumoDaLinha(t)).toMatchObject({ operando: 11, instavel: 3, total: 14, disponibilidade: 78.5 });
  });

  it("sem dados não vira linha; sem leitura não há disponibilidade", () => {
    expect(trechosDaLinha([{ t: AGORA, status: "sem_dados" }], AGORA)).toEqual([]);
    expect(resumoDaLinha([]).disponibilidade).toBeNull();
  });

  it("barras: 24 horas, a última é a hora atual", () => {
    const b = barrasDaUf([{ t: AGORA, status: "operando" }], AGORA);
    expect(b).toHaveLength(24);
    expect(b.at(-1)).toMatchObject({ total: 1 });
  });
});
