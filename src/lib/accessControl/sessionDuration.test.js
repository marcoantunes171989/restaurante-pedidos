import { describe as grupo, expect as esperar, it as caso } from "vitest";
import {
  classificarPresenca as classificar,
  duracaoSessaoMs as medirSessao,
  formatarDuracao as formatar,
} from "./sessionDuration.js";

const UM_MINUTO = 60_000;
const UMA_HORA = 3600 * 1000;

/** Sessão cuja última atividade aconteceu `atrasoMs` antes do instante `instante`. */
function sessaoParada(instante, atrasoMs, situacao = "active") {
  return { status: situacao, lastActivityAt: new Date(instante - atrasoMs).toISOString() };
}

grupo("controle de acesso: duração e presença das sessões", () => {
  grupo("presença de acordo com o tempo parado", () => {
    const instanteAtual = Date.now();

    caso.each([
      ["ativa há 30 segundos", 30_000, "active", "online"],
      ["ativa há 5 minutos", 5 * UM_MINUTO, "active", "inativo"],
      ["ativa há 15 minutos", 15 * UM_MINUTO, "active", "offline"],
      ["encerrada, mesmo com atividade neste instante", 0, "closed", "offline"],
    ])("sessão %s aparece como %s", (_rotulo, atrasoMs, situacao, presencaEsperada) => {
      esperar(classificar(sessaoParada(instanteAtual, atrasoMs, situacao), instanteAtual)).toBe(presencaEsperada);
    });
  });

  grupo("texto da duração", () => {
    caso.each([
      ["48 minutos em ms", [48 * UM_MINUTO], "48min"],
      ["1h12 em ms", [UMA_HORA + 12 * UM_MINUTO], "1h 12min"],
      ["7200 segundos", [7200, { emSegundos: true }], "2h"],
    ])("%s resulta em %s", (_rotulo, parametros, textoEsperado) => {
      esperar(formatar(...parametros)).toBe(textoEsperado);
    });
  });

  caso("a duração de uma sessão encerrada vai do login ao logout", () => {
    const sessaoEncerrada = { loginAt: "2026-08-10T19:00:00.000Z", logoutAt: "2026-08-10T21:18:00.000Z" };
    esperar(medirSessao(sessaoEncerrada)).toBe(2 * UMA_HORA + 18 * UM_MINUTO);
  });
});
