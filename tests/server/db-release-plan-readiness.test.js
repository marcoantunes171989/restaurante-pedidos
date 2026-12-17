import { describe, expect, it } from "vitest";
import { ALWAYS_REQUIRED_READINESS_GATES } from "../../server/db-release-contract.js";
import {
  RUNTIME_EVIDENCE_FRESHNESS_MS,
  buildReadinessSnapshot,
  derivePlanGates,
} from "../../server/db-release-readiness.js";
import { evaluateDbReleaseReadiness } from "../../server/db-release-readiness-store.js";
import { computePlanHash } from "../../server/db-release-plan-hash.js";
import { AGORA, ID_ATOR, ID_PLANO, gateDe, iso, sha1De, sha256De } from "./helpers/pdbLiberacao.js";

const ALVO = sha1De("a");
const BASE = sha1De("b");

const MIGRACOES = [{
  order: 1,
  filename: "160_db_release_orchestrator_foundation.sql",
  gitBlob: sha1De("c"),
  sha256: sha256De("d"),
  bytes: 42,
  classification: "REVIEW_REQUIRED",
}];

const HASH_DO_PLANO = computePlanHash({
  environment: "HML",
  targetReleaseSha: ALVO,
  baseSha: BASE,
  migrations: MIGRACOES,
});

const validadeDaAprovacao = iso(AGORA + RUNTIME_EVIDENCE_FRESHNESS_MS);

// Evidência de plano no status informado; `extras` sobrescreve os campos opcionais.
function evidenciaDePlano(status, extras = {}) {
  return {
    ok: true,
    id: ID_PLANO,
    status,
    environment: "HML",
    targetReleaseSha: ALVO,
    baseSha: BASE,
    planHash: HASH_DO_PLANO,
    approvedAt: null,
    approvedBy: null,
    scheduledAt: null,
    readinessGeneration: 1,
    migrations: MIGRACOES,
    evaluatedAt: iso(AGORA),
    ...extras,
  };
}

const evidenciaAprovada = (status = "APPROVED", extras = {}) =>
  evidenciaDePlano(status, { approvedAt: iso(AGORA), approvedBy: ID_ATOR, ...extras });

const instantaneo = (evidenciaPlano, extras = {}) => buildReadinessSnapshot({
  nowMs: AGORA,
  releaseSha: ALVO,
  baseSha: BASE,
  evidence: { plan: evidenciaPlano },
  ...extras,
});

const statusDe = (gates, chave) => gateDe(gates, chave).status;

const adaptadoresSaudaveis = {
  git: async () => ({ ok: true, releaseSha: ALVO, baseSha: BASE, drift: false, evaluatedAt: iso(AGORA) }),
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
};

describe("plano de liberação — integração com a prontidão", () => {
  it("DRAFT não congela as migrations", () => {
    const gates = derivePlanGates(evidenciaDePlano("DRAFT", { migrations: [] }), { nowMs: AGORA });

    for (const chave of ["MIGRATION_SET_FROZEN", "MIGRATION_IDENTITY_VERIFIED", "HUMAN_APPROVAL_VALID"]) {
      expect(statusDe(gates, chave), chave).toBe("PENDING");
    }
  });

  it("VALIDATED congela a identidade, mas não aprova", () => {
    const snapshot = instantaneo(evidenciaDePlano("VALIDATED"), { planId: ID_PLANO });

    expect(statusDe(snapshot.gates, "MIGRATION_SET_FROZEN")).toBe("VERIFIED");
    expect(statusDe(snapshot.gates, "MIGRATION_IDENTITY_VERIFIED")).toBe("VERIFIED");
    expect(statusDe(snapshot.gates, "HUMAN_APPROVAL_VALID")).toBe("PENDING");
    expect(statusDe(snapshot.gates, "BACKUP_VERIFIED")).toBe("UNKNOWN");
    expect(snapshot.ready).toBe(false);
  });

  it("APPROVED verifica a aprovação humana e segue não pronto", () => {
    const snapshot = instantaneo(evidenciaAprovada(), { planId: ID_PLANO });

    expect(statusDe(snapshot.gates, "HUMAN_APPROVAL_VALID")).toBe("VERIFIED");
    expect(gateDe(snapshot.gates, "HUMAN_APPROVAL_VALID").expiresAt).toBe(validadeDaAprovacao);
    for (const chave of [
      "SCHEMA_SAFETY_PASS",
      "BACKUP_VERIFIED",
      "PROD_BASELINE_VERIFIED",
      "EXECUTOR_HEALTHY",
      "LOCK_ACQUIRED",
    ]) {
      expect(statusDe(snapshot.gates, chave), chave).toBe("UNKNOWN");
    }
    expect(snapshot.ready).toBe(false);
    expect(snapshot.overallStatus).not.toBe("READY");
  });

  it("SCHEDULED torna a janela aplicável sem deixar o plano pronto", () => {
    const snapshot = instantaneo(
      evidenciaAprovada("SCHEDULED", { scheduledAt: iso(AGORA + 120_000) }),
      { scheduled: true },
    );
    const janela = gateDe(snapshot.gates, "SCHEDULE_WINDOW_VALID");

    expect(janela).toMatchObject({
      applicable: true,
      status: "PENDING",
      reasonCode: "SCHEDULE_INTENT_RECORDED",
    });
    expect(snapshot.ready).toBe(false);
  });

  it("plano APPROVED não equivale a DB_RELEASE_READY, mesmo com adaptadores saudáveis", async () => {
    const snapshot = await evaluateDbReleaseReadiness({
      nowMs: AGORA,
      releaseSha: ALVO,
      planId: ID_PLANO,
      adapters: { ...adaptadoresSaudaveis, plan: async () => evidenciaAprovada() },
    });

    expect(statusDe(snapshot.gates, "MIGRATION_SET_FROZEN")).toBe("VERIFIED");
    expect(statusDe(snapshot.gates, "HUMAN_APPROVAL_VALID")).toBe("VERIFIED");
    for (const chave of ["BACKUP_VERIFIED", "SCHEMA_SAFETY_PASS", "PROD_BASELINE_VERIFIED"]) {
      expect(statusDe(snapshot.gates, chave), chave).toBe("UNKNOWN");
    }
    const todosAplicaveis = ALWAYS_REQUIRED_READINESS_GATES.every((chave) => (
      snapshot.gates.some((gate) => gate.key === chave && gate.applicable === true)
    ));
    expect(todosAplicaveis).toBe(true);
    expect(snapshot.ready).toBe(false);
    expect(snapshot.overallStatus).not.toBe("READY");
  });
});
