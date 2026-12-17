// Caracterização do contrato de admissão de sessão: as funções puras são executadas sobre uma
// grade de entradas e o resultado conjunto é comparado com o registro tirado do código original.
// O registro foi tirado do original (server/session-admission-contract.js antes da reescrita).
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

const modulo = await import("../../server/session-admission-contract.js");

const valores = [
  undefined, null, "", " ", "OPEN", "CLOSED", "open", "ACTIVE", "EXPIRED", "FENCING", "DRAINING", "QUIESCENT",
  "RELEASING", "BACKING_UP", "MIGRATING", "IDLE", "SESSION_CLOSED", "SESSION_NOT_FOUND", 0, 1, -1, 5, 45, 90, 120, 121,
  1.5, NaN, Infinity, -Infinity, "0", "5", "abc", true, false, [], {}, 1e12, 1700000000000,
];

const faltando = Symbol("sem argumento");

function aplicar(fn, ...args) {
  try {
    return { v: fn(...args.filter((a) => a !== faltando)) ?? "undefined" };
  } catch (e) {
    return { erro: e.constructor.name };
  }
}

function grade() {
  const r = {};
  const { isSessionStatus, isSessionAdmissionCode, isLoginIncompatiblePhase, isLoginGateOpen } = modulo;
  for (const v of valores) {
    r[`status ${String(v)}`] = [isSessionStatus(v), isSessionAdmissionCode(v), isLoginIncompatiblePhase(v), isLoginGateOpen(v)];
  }
  for (const gate of valores) {
    for (const fase of valores) {
      r[`login ${String(gate)}/${String(fase)}`] = aplicar(modulo.isFunctionalLoginAllowed, { loginGate: gate, phase: fase });
    }
  }
  r["login sem arg"] = aplicar(modulo.isFunctionalLoginAllowed);
  r["login null"] = aplicar(modulo.isFunctionalLoginAllowed, null);
  r["login so gate"] = aplicar(modulo.isFunctionalLoginAllowed, { loginGate: "OPEN" });
  for (const a of valores) {
    r[`exp ${String(a)}`] = aplicar(modulo.expiresAtFrom, a);
    for (const b of valores) {
      r[`exp ${String(a)}/${String(b)}`] = aplicar(modulo.expiresAtFrom, a, b);
      r[`ttl ${String(a)}/${String(b)}`] = aplicar(modulo.isTtlSafeAgainstHeartbeat, a, b);
      r[`zero ${String(a)}/${String(b)}`] = aplicar(modulo.isActiveSessionCountZero, { aliveSessionCount: a, heartbeatAfterGateCloseCount: b });
    }
  }
  r["exp tres"] = aplicar(modulo.expiresAtFrom, 1000, 120, 5);
  r["exp indefinido"] = aplicar(modulo.expiresAtFrom, 1000, undefined);
  r["ttl sem args"] = aplicar(modulo.isTtlSafeAgainstHeartbeat);
  r["ttl um arg"] = aplicar(modulo.isTtlSafeAgainstHeartbeat, 100);
  r["zero sem arg"] = aplicar(modulo.isActiveSessionCountZero);
  r["zero null"] = aplicar(modulo.isActiveSessionCountZero, null);
  const status = ["ACTIVE", "CLOSED", "EXPIRED", undefined, "active"];
  const tempos = [undefined, null, 0, 1000, 5000, NaN, "5000", Infinity];
  for (const st of status) {
    for (const exp of tempos) {
      for (const fim of tempos) {
        for (const agora of tempos) {
          r[`viva ${String(st)}/${String(exp)}/${String(fim)}/${String(agora)}`] = aplicar(
            modulo.isCanonicalSessionAlive, { status: st, expiresAtMs: exp, closedAtMs: fim, nowMs: agora },
          );
        }
      }
    }
  }
  r["viva sem arg"] = aplicar(modulo.isCanonicalSessionAlive);
  r["viva objeto vazio"] = aplicar(modulo.isCanonicalSessionAlive, {});
  return r;
}

const constantes = () => ({
  s: modulo.SESSION_STATUSES, c: modulo.SESSION_ADMISSION_CODES, f: modulo.LOGIN_INCOMPATIBLE_PHASES,
  hb: modulo.HEARTBEAT_INTERVAL_SECONDS, ttl: modulo.SELECTED_ALIVE_TTL_SECONDS, min: modulo.MIN_TTL_RATIO, ratio: modulo.TTL_RATIO,
  why: modulo.TTL_RATIONALE, t: modulo.CANONICAL_SESSION_TABLE,
  rpc: [modulo.START_RPC, modulo.HEARTBEAT_RPC, modulo.CLOSE_RPC, modulo.ZERO_PROOF_RPC, modulo.TTL_SECONDS_RPC],
  gate: modulo.LOGIN_GATE_SOURCE, surfaces: modulo.SESSION_SURFACES,
  congelados: [modulo.SESSION_STATUSES, modulo.SESSION_ADMISSION_CODES, modulo.LOGIN_INCOMPATIBLE_PHASES].map(Object.isFrozen),
  exportadas: Object.keys(modulo).sort(),
});

const sha = (v) => createHash("sha1").update(JSON.stringify(v)).digest("hex");
const REGISTRO = { grade: "48f7f5e3cf019b6a6686daed41a07f95f1f825f9", constantes: "cc7aada849e27f09e19e27245438d7f256cf823d" };

describe("session-admission-contract — caracterização", () => {
  it("funções puras produzem o mesmo resultado do código original em toda a grade", () => {
    const g = grade();
    expect(sha(g)).toBe(REGISTRO.grade);
  });
  it("constantes e lista de exportações não mudam", () => {
    expect(sha(constantes())).toBe(REGISTRO.constantes);
  });
});
