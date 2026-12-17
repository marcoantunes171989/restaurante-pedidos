import { describe, expect, it } from "vitest";
import {
  classificarPresenca,
  duracaoSessaoMs,
  formatarDuracao,
} from "./sessionDuration.js";

const MIN = 60_000;
const HORA_MS = 3600 * 1000;

/** Monta uma sessão com a última atividade `ociosoMs` antes de `agora`. */
function sessaoComOciosidade(agora, ociosoMs, status = "active") {
  return { status, lastActivityAt: new Date(agora - ociosoMs).toISOString() };
}

describe("accessControl/sessionDuration", () => {
  describe("presença conforme a ociosidade da sessão", () => {
    const agora = Date.now();

    it.each([
      ["ativa há 30 segundos", 30_000, "active", "online"],
      ["ativa há 5 minutos", 5 * MIN, "active", "inativo"],
      ["ativa há 15 minutos", 15 * MIN, "active", "offline"],
      ["encerrada, mesmo com atividade neste instante", 0, "closed", "offline"],
    ])("sessão %s fica %s", (_descricao, ociosoMs, status, esperado) => {
      expect(classificarPresenca(sessaoComOciosidade(agora, ociosoMs, status), agora)).toBe(esperado);
    });
  });

  describe("duração escrita por extenso", () => {
    it.each([
      ["48 minutos em ms", [48 * MIN], "48min"],
      ["1h12 em ms", [HORA_MS + 12 * MIN], "1h 12min"],
      ["7200 segundos", [7200, { emSegundos: true }], "2h"],
    ])("%s vira %s", (_descricao, argumentos, esperado) => {
      expect(formatarDuracao(...argumentos)).toBe(esperado);
    });
  });

  it("mede o tempo entre o login e o logout de uma sessão encerrada", () => {
    const sessao = { loginAt: "2026-08-10T19:00:00.000Z", logoutAt: "2026-08-10T21:18:00.000Z" };
    expect(duracaoSessaoMs(sessao)).toBe(2 * HORA_MS + 18 * MIN);
  });
});
