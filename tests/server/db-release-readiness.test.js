import { describe, expect, it } from "vitest";
import {
  ALWAYS_REQUIRED_READINESS_GATES,
  CONDITIONAL_READINESS_GATES,
  REQUIRED_READINESS_GATES,
} from "../../server/db-release-contract.js";
import {
  GATE_FRESHNESS_KIND,
  assembleCanonicalGates,
  buildReadinessSnapshot,
  computeOverallReadiness,
  deriveSessionZeroGate,
  evaluateSnapshotFreshness,
  failClosedSnapshot,
  gateSatisfiesReadiness,
  isBlockingStatus,
  sanitizeReadinessSnapshot,
} from "../../server/db-release-readiness.js";
import { evaluateDbReleaseReadiness } from "../../server/db-release-readiness-store.js";
import { AGORA, gateDe, iso, lerFonte, sha1De } from "./helpers/pdbLiberacao.js";

const fonteProntidao = lerFonte("server/db-release-readiness.js");

const SHA_LIBERACAO = sha1De("a");
const SHA_BASE = sha1De("b");

// Validade de uma evidência de runtime: um minuto depois do instante informado.
const validoAte = (ms = AGORA) => iso(ms + 60_000);

function gateVerificado(chave) {
  const estatico = GATE_FRESHNESS_KIND[chave] === "static_sha";
  return {
    key: chave,
    status: "VERIFIED",
    reasonCode: "TEST_VERIFIED",
    message: "evidência explícita de teste",
    evidenceAt: iso(AGORA),
    expiresAt: estatico ? null : validoAte(AGORA),
  };
}

const todosVerificados = () => REQUIRED_READINESS_GATES.map(gateVerificado);

// Troca o status de um gate, mantendo a evidência dentro da validade.
const comGate = (gates, chave, status, reasonCode) =>
  gates.map((gate) => (
    gate.key === chave ? { ...gate, status, reasonCode, expiresAt: validoAte(AGORA) } : gate
  ));

// Monta os gates canônicos e calcula a prontidão geral.
function avaliar(gatesParciais, { agendado = false, defasado = false } = {}) {
  const gates = assembleCanonicalGates(gatesParciais, { scheduled: agendado, nowMs: AGORA });
  const frescor = evaluateSnapshotFreshness({ evaluatedAt: iso(AGORA), nowMs: AGORA, stale: defasado });
  return {
    ...computeOverallReadiness(gates, { stale: frescor.stale }),
    stale: frescor.stale,
    gates,
  };
}

const adaptadorGit = async () => ({
  ok: true,
  releaseSha: SHA_LIBERACAO,
  baseSha: SHA_BASE,
  drift: false,
  evaluatedAt: iso(AGORA),
});

describe("prontidão da liberação — contrato canônico", () => {
  it("expõe 16 gates sempre exigidos e 1 condicional de agendamento", () => {
    expect(REQUIRED_READINESS_GATES).toHaveLength(17);
    expect(ALWAYS_REQUIRED_READINESS_GATES).toHaveLength(16);
    expect(CONDITIONAL_READINESS_GATES).toEqual(["SCHEDULE_WINDOW_VALID"]);
    expect(ALWAYS_REQUIRED_READINESS_GATES).not.toContain("SCHEDULE_WINDOW_VALID");
  });

  it.each(["UNKNOWN", "STALE", "PENDING", "BLOCKED", "FAILED"])("%s bloqueia", (status) => {
    expect(isBlockingStatus(status)).toBe(true);
  });

  it("VERIFIED não bloqueia e só ele satisfaz a prontidão", () => {
    expect(isBlockingStatus("VERIFIED")).toBe(false);
    expect(gateSatisfiesReadiness({ applicable: true, required: true, status: "UNKNOWN" })).toBe(false);
    expect(gateSatisfiesReadiness({ applicable: true, required: true, status: "VERIFIED" })).toBe(true);
  });
});

describe("prontidão da liberação — agregação", () => {
  it("todos os gates aplicáveis VERIFIED deixam ready=true", () => {
    const resultado = avaliar(todosVerificados());
    expect(resultado.ready).toBe(true);
    expect(resultado.overallStatus).toBe("READY");
    expect(gateDe(resultado.gates, "SCHEDULE_WINDOW_VALID").applicable).toBe(false);
    expect(resultado.gates).toHaveLength(17);
  });

  it("agendado, com a janela VERIFIED, também pode ficar pronto", () => {
    const resultado = avaliar(todosVerificados(), { agendado: true });
    const janela = gateDe(resultado.gates, "SCHEDULE_WINDOW_VALID");
    expect(janela.applicable).toBe(true);
    expect(janela.status).toBe("VERIFIED");
    expect(resultado.ready).toBe(true);
  });

  it.each([
    ["UNKNOWN", "BACKUP_VERIFIED", "BACKUP_EVIDENCE_UNIMPLEMENTED"],
    ["PENDING", "HUMAN_APPROVAL_VALID", "HUMAN_APPROVAL_PENDING"],
    ["BLOCKED", "LOGIN_GATE_CLOSED", "LOGIN_GATE_OPEN"],
    ["FAILED", "GIT_SHA_MATCH", "GIT_LOOKUP_FAILED"],
    ["STALE", "ACTIVE_SESSION_COUNT_ZERO", "EVIDENCE_STALE"],
  ])("um gate %s impede ready e define o status geral", (status, chave, motivo) => {
    const resultado = avaliar(comGate(todosVerificados(), chave, status, motivo));
    expect(resultado.ready).toBe(false);
    expect(resultado.overallStatus).toBe(status);
  });

  it("snapshot defasado impede ready mesmo com todos os gates VERIFIED", () => {
    const resultado = avaliar(todosVerificados(), { defasado: true });
    expect(resultado.stale).toBe(true);
    expect(resultado.ready).toBe(false);
    expect(resultado.overallStatus).toBe("STALE");
  });

  it("gate condicional não aplicável não bloqueia", () => {
    const semJanela = todosVerificados().filter((gate) => gate.key !== "SCHEDULE_WINDOW_VALID");
    const resultado = avaliar(semJanela, { agendado: false });
    expect(gateDe(resultado.gates, "SCHEDULE_WINDOW_VALID").applicable).toBe(false);
    expect(resultado.ready).toBe(true);
  });

  it("gate ausente não some: entra como UNKNOWN e bloqueia", () => {
    const semBackup = todosVerificados().filter((gate) => gate.key !== "BACKUP_VERIFIED");
    const resultado = avaliar(semBackup);
    const backup = gateDe(resultado.gates, "BACKUP_VERIFIED");

    expect(resultado.gates).toHaveLength(17);
    expect(backup).toMatchObject({
      applicable: true,
      status: "UNKNOWN",
      reasonCode: "MISSING_GATE_EVIDENCE",
    });
    expect(resultado.ready).toBe(false);
  });

  it("chave duplicada falha fechada", () => {
    const duplicados = [
      gateVerificado("GIT_SHA_MATCH"),
      { ...gateVerificado("GIT_SHA_MATCH"), reasonCode: "OTHER" },
      ...todosVerificados().slice(1),
    ];
    const resultado = avaliar(duplicados);

    expect(gateDe(resultado.gates, "GIT_SHA_MATCH")).toMatchObject({
      status: "FAILED",
      reasonCode: "DUPLICATE_GATE_KEY",
    });
    expect(resultado.ready).toBe(false);
  });

  it("falha de provedor desconhecida é fail-closed", () => {
    const snapshot = failClosedSnapshot({
      nowMs: AGORA,
      releaseSha: SHA_LIBERACAO,
      baseSha: SHA_BASE,
      reasonCode: "GITHUB_UNAVAILABLE",
    });

    expect(snapshot.ready).toBe(false);
    expect(snapshot.overallStatus).toBe("UNKNOWN");
    expect(snapshot.gates.every((gate) => gate.status !== "VERIFIED" || gate.applicable === false)).toBe(true);
    expect(JSON.stringify(snapshot)).not.toMatch(/token|password|service.role|authorization/i);
  });
});

describe("prontidão da liberação — estado atual de desenvolvimento", () => {
  it("sem evidência de PROD, backup, schema e executor o snapshot não fica pronto", () => {
    const snapshot = buildReadinessSnapshot({
      nowMs: AGORA,
      releaseSha: SHA_LIBERACAO,
      baseSha: SHA_BASE,
    });

    expect(snapshot.ready).toBe(false);
    expect(snapshot.stale).toBe(false);
    for (const chave of [
      "PROD_BASELINE_VERIFIED",
      "BACKUP_VERIFIED",
      "SCHEMA_SAFETY_PASS",
      "NO_DML",
      "NO_DESTRUCTIVE_DDL",
      "EXECUTOR_HEALTHY",
      "LOCK_ACQUIRED",
    ]) {
      expect(gateDe(snapshot.gates, chave).status, chave).toBe("UNKNOWN");
    }
    expect(gateDe(snapshot.gates, "HUMAN_APPROVAL_VALID").status).toBe("PENDING");
    expect(snapshot.gates).toHaveLength(17);
  });

  it("evaluateDbReleaseReadiness com os adaptadores atuais continua não pronto", async () => {
    const snapshot = await evaluateDbReleaseReadiness({
      nowMs: AGORA,
      releaseSha: SHA_LIBERACAO,
      adapters: {
        git: adaptadorGit,
        maintenance: async () => ({
          ok: true,
          phase: "QUIESCENT",
          version: 4,
          epoch: 1,
          loginGate: "CLOSED",
          fenceEffectiveAt: iso(AGORA - 1000),
          evaluatedAt: iso(AGORA),
        }),
        sessionZero: async () => ({
          ok: true,
          aliveSessionCount: 0,
          heartbeatAfterGateCloseCount: 0,
          evaluatedAt: iso(AGORA),
        }),
        inFlight: async () => ({ ok: true, coverageComplete: false, inFlightCount: 0, evaluatedAt: iso(AGORA) }),
      },
    });

    expect(snapshot.ready).toBe(false);
    for (const chave of ["GIT_SHA_MATCH", "LOGIN_GATE_CLOSED", "ACTIVE_SESSION_COUNT_ZERO"]) {
      expect(gateDe(snapshot.gates, chave).status, chave).toBe("VERIFIED");
    }
    // PDB-I2C2: a fase fenced sozinha NÃO basta; sem evidência de cobertura fica UNKNOWN.
    expect(gateDe(snapshot.gates, "WRITE_FENCE_ACTIVE")).toMatchObject({
      status: "UNKNOWN",
      reasonCode: "WRITE_FENCE_COVERAGE_EVIDENCE_MISSING",
    });
    for (const chave of [
      "IN_FLIGHT_OPERATION_COUNT_ZERO",
      "BACKUP_VERIFIED",
      "PROD_BASELINE_VERIFIED",
      "SCHEMA_SAFETY_PASS",
      "LOCK_ACQUIRED",
    ]) {
      expect(gateDe(snapshot.gates, chave).status, chave).toBe("UNKNOWN");
    }
  });
});

describe("prontidão da liberação — evidência de session-zero", () => {
  const prova = (alivas, heartbeatsApos) => ({
    ok: true,
    aliveSessionCount: alivas,
    heartbeatAfterGateCloseCount: heartbeatsApos,
    evaluatedAt: iso(AGORA),
  });
  const derivar = (evidencia) => deriveSessionZeroGate(evidencia, { nowMs: AGORA });

  it("0 sessões vivas e 0 heartbeats após o fechamento verificam o gate", () => {
    expect(derivar(prova(0, 0))).toMatchObject({
      status: "VERIFIED",
      reasonCode: "ACTIVE_SESSION_COUNT_ZERO",
    });
  });

  it("sessões vivas bloqueiam", () => {
    expect(derivar(prova(2, 0))).toMatchObject({
      status: "BLOCKED",
      reasonCode: "ALIVE_SESSIONS_PRESENT",
    });
  });

  it("heartbeat depois do fechamento do gate bloqueia", () => {
    expect(derivar(prova(0, 1))).toMatchObject({
      status: "BLOCKED",
      reasonCode: "HEARTBEAT_AFTER_GATE_CLOSE",
    });
  });

  it("prova indisponível deixa o gate UNKNOWN", () => {
    const gate = derivar({
      ok: false,
      unavailable: true,
      errorCode: "SESSION_ZERO_PROOF_UNAVAILABLE",
    });
    expect(gate.status).toBe("UNKNOWN");
    expect(gate.reasonCode).toBe("SESSION_ZERO_PROOF_UNAVAILABLE");
  });
});

describe("prontidão da liberação — adaptador que lança é fail-closed", () => {
  it("provedor com erro não vira ready=true nem vaza a mensagem", async () => {
    const quebrado = (mensagem) => async () => {
      throw new Error(mensagem);
    };
    const snapshot = await evaluateDbReleaseReadiness({
      nowMs: AGORA,
      adapters: {
        git: quebrado("github down"),
        maintenance: quebrado("maintenance down"),
        sessionZero: quebrado("proof down"),
        inFlight: quebrado("ops down"),
      },
    });
    const texto = JSON.stringify(snapshot);

    expect(snapshot.ready).toBe(false);
    expect(gateDe(snapshot.gates, "GIT_SHA_MATCH").status).toBe("UNKNOWN");
    expect(gateDe(snapshot.gates, "ACTIVE_SESSION_COUNT_ZERO").status).toBe("UNKNOWN");
    expect(texto).not.toContain("github down");
    expect(texto).not.toContain("stack");
  });
});

describe("prontidão da liberação — sanitização e pureza", () => {
  it("remove tokens, chaves e cabeçalhos da evidência", () => {
    const texto = JSON.stringify(sanitizeReadinessSnapshot({
      ready: false,
      overallStatus: "UNKNOWN",
      authorization: "Bearer secret",
      serviceRoleKey: "sr-secret",
      token: "abc",
      gates: [],
    }));

    expect(texto).not.toContain("Bearer");
    expect(texto).not.toContain("sr-secret");
    expect(texto).not.toMatch(/"token"/);
  });

  it("o módulo puro não acessa rede, banco nem segredo", () => {
    for (const proibido of [
      /\bfetch\s*\(/,
      /process\.env/,
      /SUPABASE_SERVICE_ROLE_KEY/,
      /GITHUB_READ_TOKEN/,
      /createClient\s*\(/,
      /apply_migration/,
    ]) {
      expect(fonteProntidao).not.toMatch(proibido);
    }
  });
});
