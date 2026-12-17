import { describe, expect, it } from "vitest";
import {
  MAINTENANCE_FENCE_ACTIVE,
  assertMaintenanceWriteAllowed,
  isMaintenanceWriteBlocked,
} from "./maintenance.js";

// Fases em que a escrita é liberada e fases em que a cerca de manutenção bloqueia.
const FASES_LIVRES = ["NORMAL", "NOTICE", "CANCELED"];
const FASES_BLOQUEADAS = [
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "SMOKE",
  "RECOVERING",
  "ABORTING",
  "FAILED",
];

const naFase = (phase, extras = {}) => ({ phase, ...extras });

// Estados que o front não consegue interpretar: a escrita nunca é bloqueada por eles.
const ESTADOS_DESCONHECIDOS = [
  ["null", null],
  ["undefined", undefined],
  ["objeto sem phase", {}],
  ["phase desconhecida", naFase("ROTA_INEXISTENTE")],
  ["phase vazia", naFase("")],
];

// Captura o erro lançado, ou undefined se nada for lançado.
function erroLancado(estado) {
  try {
    assertMaintenanceWriteAllowed(estado);
  } catch (erro) {
    return erro;
  }
  return undefined;
}

describe("isMaintenanceWriteBlocked", () => {
  it.each(FASES_LIVRES)("libera a escrita na fase %s", (fase) => {
    expect(isMaintenanceWriteBlocked(naFase(fase))).toBe(false);
  });

  it.each(FASES_BLOQUEADAS)("bloqueia a escrita na fase %s", (fase) => {
    expect(isMaintenanceWriteBlocked(naFase(fase))).toBe(true);
  });

  it.each(ESTADOS_DESCONHECIDOS)("estado desconhecido (%s) não bloqueia (fail-open)", (_rotulo, estado) => {
    expect(isMaintenanceWriteBlocked(estado)).toBe(false);
  });
});

describe("assertMaintenanceWriteAllowed", () => {
  it.each(FASES_LIVRES)("não lança na fase %s", (fase) => {
    expect(erroLancado(naFase(fase))).toBeUndefined();
  });

  it.each(ESTADOS_DESCONHECIDOS)("não lança para estado desconhecido (%s)", (_rotulo, estado) => {
    expect(erroLancado(estado)).toBeUndefined();
  });

  it.each(FASES_BLOQUEADAS)("lança o erro canônico na fase %s", (fase) => {
    const erro = erroLancado(naFase(fase));

    expect(erro).toBeInstanceOf(Error);
    expect(erro.code).toBe(MAINTENANCE_FENCE_ACTIVE);
    expect(erro.code).toBe("MAINTENANCE_FENCE_ACTIVE");
    expect(typeof erro.message).toBe("string");
    expect(erro.message.trim().length).toBeGreaterThan(0);
  });
});

describe("funções puras — sem mutação", () => {
  it("não altera o objeto recebido, liberado ou bloqueado", () => {
    const livre = naFase("NOTICE", { epoch: 3, extra: "x" });
    const bloqueado = naFase("FENCING", { epoch: 4, extra: "y" });
    const fotoLivre = JSON.stringify(livre);
    const fotoBloqueado = JSON.stringify(bloqueado);

    expect(isMaintenanceWriteBlocked(livre)).toBe(false);
    expect(erroLancado(livre)).toBeUndefined();
    expect(JSON.stringify(livre)).toBe(fotoLivre);

    expect(isMaintenanceWriteBlocked(bloqueado)).toBe(true);
    expect(erroLancado(bloqueado)).toBeDefined();
    expect(JSON.stringify(bloqueado)).toBe(fotoBloqueado);
  });

  it("aceita objeto congelado sem alterá-lo", () => {
    const congelado = Object.freeze(naFase("DRAINING", { epoch: 1 }));

    expect(isMaintenanceWriteBlocked(congelado)).toBe(true);
    expect(erroLancado(congelado)).toBeDefined();
    expect(congelado.phase).toBe("DRAINING");
    expect(congelado.epoch).toBe(1);
  });
});
