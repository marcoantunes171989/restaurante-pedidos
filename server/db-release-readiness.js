// ════════════════════════════════════════════════════════════
//  PDB-I1C1 — Agregação server-authoritative de readiness DB.
//
//  Módulo puro: sem fetch, sem ambiente de processo, sem DB, sem segredo.
//  I/O fica em server/db-release-readiness-store.js.
//  O frontend nunca calcula "ready" — só consome este snapshot.
// ════════════════════════════════════════════════════════════

import { HEARTBEAT_INTERVAL_SECONDS, isActiveSessionCountZero } from "./session-admission-contract.js";
import {
  ALWAYS_REQUIRED_READINESS_GATES,
  CANONICAL_READINESS_GATES,
  CONDITIONAL_READINESS_GATES,
  READINESS_APPLICABILITY,
  REQUIRED_READINESS_GATES,
  SHA1_RE,
  isCanonicalReadinessGate,
  isLoginGateState,
  isMaintenancePhase,
  isReadinessGateStatus,
} from "./db-release-contract.js";
import { frozenPlanIdentity } from "./db-release-plan-hash.js";
import { isSafetyEvidenceBound } from "./db-migration-safety.js";
import { expectedProjectRefFor } from "./db-backup-contract.js";
import { evaluateBackupEvidenceForReadiness } from "./db-backup-verification.js";
import { deriveExecutionGates } from "./db-release-executor-lease.js";
import { evaluateWriteFenceCoverage } from "./db-release-write-fence-coverage.js";

export const READINESS_EVIDENCE_VERSION = 1;

/** TTL de evidência runtime: heartbeat canônico de sessão (45s), não um TTL inventado. */
export const RUNTIME_EVIDENCE_FRESHNESS_MS = HEARTBEAT_INTERVAL_SECONDS * 1000;

export const SNAPSHOT_FRESHNESS_MS = RUNTIME_EVIDENCE_FRESHNESS_MS;

export const GATE_FRESHNESS_KIND = Object.freeze({
  GIT_SHA_MATCH: "static_sha",
  HML_VALIDATED: "generation_bound",
  PROD_BASELINE_VERIFIED: "baseline_generation",
  MIGRATION_SET_FROZEN: "static_sha",
  MIGRATION_IDENTITY_VERIFIED: "static_sha",
  SCHEMA_SAFETY_PASS: "static_sha",
  NO_DML: "static_sha",
  NO_DESTRUCTIVE_DDL: "static_sha",
  BACKUP_VERIFIED: "execution_bound",
  LOGIN_GATE_CLOSED: "runtime",
  ACTIVE_SESSION_COUNT_ZERO: "runtime",
  IN_FLIGHT_OPERATION_COUNT_ZERO: "runtime",
  WRITE_FENCE_ACTIVE: "runtime",
  EXECUTOR_HEALTHY: "runtime",
  LOCK_ACQUIRED: "runtime",
  HUMAN_APPROVAL_VALID: "plan_generation",
  SCHEDULE_WINDOW_VALID: "execution_bound",
});

export const WRITE_FENCE_PHASES = Object.freeze([
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "BACKING_UP",
  "MIGRATING",
]);

export const BLOCKING_GATE_STATUSES = Object.freeze([
  "PENDING",
  "BLOCKED",
  "FAILED",
  "UNKNOWN",
  "STALE",
]);

// Quanto maior, pior: worstStatus escolhe o de maior severidade.
const STATUS_SEVERITY = Object.freeze({
  VERIFIED: 0,
  PENDING: 1,
  UNKNOWN: 2,
  STALE: 3,
  BLOCKED: 4,
  FAILED: 5,
});

const SECRET_KEY_RE = /token|secret|password|authorization|apikey|api_key|service.?role|bearer|private.?key/i;
const JWT_RE = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

const CANONICAL_BY_KEY = Object.freeze(
  Object.fromEntries(CANONICAL_READINESS_GATES.map((meta) => [meta.key, meta])),
);

// ── Utilitários de tempo e texto ────────────────────────────

const isoFromMs = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

// Aceita número (ms) ou texto de data; qualquer outra coisa vira null.
function parseTimeMs(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// Mensagem curta e sem cara de segredo (token, JWT...); senão descarta.
function cleanMessage(value, max = 240) {
  if (value == null) return null;
  const text = String(value).trim().slice(0, max);
  if (!text) return null;
  if (SECRET_KEY_RE.test(text) || JWT_RE.test(text)) return null;
  return text;
}

function cleanReasonCode(value) {
  if (typeof value !== "string") return "EVIDENCE_UNKNOWN";
  const code = value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 80);
  return code || "EVIDENCE_UNKNOWN";
}

// ── Predicados simples ──────────────────────────────────────

export function isBlockingStatus(status) {
  return BLOCKING_GATE_STATUSES.includes(status);
}

export function isWriteFencePhase(phase) {
  return WRITE_FENCE_PHASES.includes(phase);
}

export function gateSatisfiesReadiness(gate) {
  if (!gate || gate.applicable === false) return true;
  if (gate.required === false) return true;
  return gate.status === "VERIFIED";
}

export function worstStatus(statuses) {
  let worst = "VERIFIED";
  let worstScore = -1;
  for (const status of statuses) {
    if (!isReadinessGateStatus(status)) continue;
    const score = STATUS_SEVERITY[status] ?? -1;
    if (score > worstScore) {
      worst = status;
      worstScore = score;
    }
  }
  return worst;
}

// ── Normalização e frescor ──────────────────────────────────

export function normalizeGate(input = {}) {
  const key = isCanonicalReadinessGate(input.key) ? input.key : null;
  const meta = key ? CANONICAL_BY_KEY[key] : null;
  const status = isReadinessGateStatus(input.status) ? input.status : "UNKNOWN";
  const applicable = input.applicable !== false && meta?.applicability
    ? meta.applicability === READINESS_APPLICABILITY.ALWAYS || input.applicable === true
    : Boolean(input.applicable);
  const expiresAt = isoFromMs(parseTimeMs(input.expiresAt ?? input.freshUntil));
  return {
    key: key || (typeof input.key === "string" ? input.key.slice(0, 80) : "UNKNOWN_GATE"),
    status: key ? status : "UNKNOWN",
    required: meta ? meta.required : input.required !== false,
    applicable: meta ? applicable : false,
    reasonCode: cleanReasonCode(input.reasonCode),
    message: cleanMessage(input.message),
    evidenceAt: isoFromMs(parseTimeMs(input.evidenceAt)),
    expiresAt,
    freshUntil: expiresAt,
    freshness: GATE_FRESHNESS_KIND[key] || null,
  };
}

export function evaluateSnapshotFreshness({ evaluatedAt, nowMs = Date.now(), stale = false } = {}) {
  if (stale === true) return { stale: true, reasonCode: "SNAPSHOT_STALE" };
  const evaluatedMs = parseTimeMs(evaluatedAt);
  if (!Number.isFinite(evaluatedMs)) {
    return { stale: true, reasonCode: "SNAPSHOT_EVALUATED_AT_MISSING" };
  }
  if (nowMs - evaluatedMs > SNAPSHOT_FRESHNESS_MS) {
    return { stale: true, reasonCode: "SNAPSHOT_STALE" };
  }
  return { stale: false, reasonCode: null };
}

// Gate VERIFIED sem validade explícita (e não estático) vira STALE.
export function applyGateFreshness(gate, nowMs = Date.now()) {
  const normalized = normalizeGate(gate);
  if (normalized.status !== "VERIFIED") return normalized;
  if (GATE_FRESHNESS_KIND[normalized.key] === "static_sha") {
    return { ...normalized, expiresAt: null, freshUntil: null };
  }
  const untilMs = parseTimeMs(normalized.expiresAt);
  // Sem validade explícita, ou já vencida, a evidência não vale mais.
  // (Comparação mantida nesta polaridade: com nowMs inválido nada vence.)
  const vencida = !Number.isFinite(untilMs) || untilMs <= nowMs;
  if (!vencida) return normalized;
  return {
    ...normalized,
    status: "STALE",
    reasonCode: "EVIDENCE_STALE",
    message: normalized.message || "Evidência vencida ou sem validade explícita.",
  };
}

// ── Montagem da lista canônica de gates ─────────────────────

// Gate sintético criado pelo próprio servidor (sem evidência do chamador).
function syntheticGate(meta, applicable, nowMs, status, reasonCode, message) {
  return applyGateFreshness({
    key: meta.key,
    status,
    required: meta.required,
    applicable,
    reasonCode,
    message,
    evidenceAt: isoFromMs(nowMs),
    expiresAt: isoFromMs(nowMs + RUNTIME_EVIDENCE_FRESHNESS_MS),
  }, nowMs);
}

export function assembleCanonicalGates(partialGates = [], { scheduled = false, nowMs = Date.now() } = {}) {
  // Primeira ocorrência de cada chave canônica vale; repetidas marcam a chave como duplicada.
  const primeiraPorChave = new Map();
  const duplicadas = new Set();
  const canonicos = partialGates.filter((partial) => isCanonicalReadinessGate(partial?.key));
  for (const partial of canonicos) {
    if (primeiraPorChave.has(partial.key)) duplicadas.add(partial.key);
    else primeiraPorChave.set(partial.key, partial);
  }

  return CANONICAL_READINESS_GATES.map((meta) => {
    const scheduledOnly = meta.applicability === READINESS_APPLICABILITY.SCHEDULED;
    const applicable = meta.applicability === READINESS_APPLICABILITY.ALWAYS
      || (scheduledOnly && scheduled === true);
    const partial = primeiraPorChave.get(meta.key);

    if (duplicadas.has(meta.key)) {
      return syntheticGate(
        meta, applicable, nowMs, "FAILED",
        "DUPLICATE_GATE_KEY", "Chave de gate duplicada na evidência.",
      );
    }
    if (!applicable) {
      const vindoDaEvidencia = partial?.status && partial.status !== "VERIFIED";
      return normalizeGate({
        key: meta.key,
        status: vindoDaEvidencia ? partial.status : "PENDING",
        required: meta.required,
        applicable: false,
        reasonCode: partial?.reasonCode || "GATE_NOT_APPLICABLE",
        message: partial?.message || "Gate condicional não aplicável nesta avaliação.",
        evidenceAt: partial?.evidenceAt || isoFromMs(nowMs),
        expiresAt: null,
      });
    }
    if (!partial) {
      return syntheticGate(
        meta, true, nowMs, "UNKNOWN",
        "MISSING_GATE_EVIDENCE", "Gate canônico ausente na evidência.",
      );
    }
    return applyGateFreshness({
      ...partial,
      key: meta.key,
      required: meta.required,
      applicable: true,
    }, nowMs);
  });
}

export function computeOverallReadiness(gates, { stale = false } = {}) {
  if (stale) return { ready: false, overallStatus: "STALE" };
  const applicable = gates.filter((gate) => gate.applicable !== false && gate.required !== false);
  const janelaAplicavel = gates.some((gate) => gate.key === "SCHEDULE_WINDOW_VALID" && gate.applicable);
  const esperados = ALWAYS_REQUIRED_READINESS_GATES.length + (janelaAplicavel ? 1 : 0);
  const ready = applicable.length > 0
    && applicable.every((gate) => gate.status === "VERIFIED")
    && applicable.length === esperados;
  if (ready) return { ready: true, overallStatus: "READY" };
  return {
    ready: false,
    overallStatus: worstStatus(applicable.map((gate) => gate.status)),
  };
}

// ── Construtores de gate parcial ────────────────────────────

// Gate com evidência datada. `expiresMs` null => sem validade.
function evidenceGate(key, status, reasonCode, message, atMs, expiresMs) {
  return {
    key,
    status,
    reasonCode,
    message,
    evidenceAt: isoFromMs(atMs),
    expiresAt: isoFromMs(expiresMs),
  };
}

// Gate de placeholder: nem data de evidência tem.
const placeholderGate = (key, reasonCode, message, status = "UNKNOWN") => (
  { key, status, reasonCode, message }
);

// Runtime: vale pela janela de heartbeat a partir da evidência.
const runtimeVerified = (key, reasonCode, message, atMs) => (
  evidenceGate(key, "VERIFIED", reasonCode, message, atMs, atMs + RUNTIME_EVIDENCE_FRESHNESS_MS)
);

// Sem data de evidência, a validade conta a partir de agora.
const runtimeGate = (key, status, reasonCode, message, atMs) => (
  evidenceGate(key, status, reasonCode, message, atMs, (atMs || Date.now()) + RUNTIME_EVIDENCE_FRESHNESS_MS)
);

// Plano: gate estático (sem validade) ou preso à geração do plano (janela de heartbeat).
const planStaticGate = (key, status, reasonCode, message, atMs) => (
  evidenceGate(key, status, reasonCode, message, atMs, null)
);

const planGenerationGate = (key, status, reasonCode, message, atMs) => (
  evidenceGate(key, status, reasonCode, message, atMs, atMs + RUNTIME_EVIDENCE_FRESHNESS_MS)
);

// ── Git ─────────────────────────────────────────────────────

export function deriveGitGates(git, { releaseSha, nowMs } = {}) {
  const evaluatedAt = parseTimeMs(git?.evaluatedAt) ?? nowMs;
  const bloqueio = (status, reasonCode, message) => [
    runtimeGate("GIT_SHA_MATCH", status, reasonCode, message, evaluatedAt),
  ];

  if (!git || git.ok !== true) {
    return bloqueio("UNKNOWN", git?.errorCode || "GITHUB_UNAVAILABLE", "Evidência Git indisponível.");
  }
  const observed = SHA1_RE.test(git.releaseSha || "") ? git.releaseSha : null;
  const requested = SHA1_RE.test(releaseSha || "") ? releaseSha : null;
  if (git.drift === true || (requested && observed && requested !== observed)) {
    return bloqueio("BLOCKED", "SHA_DRIFT", "SHA de release divergiu da evidência Git.");
  }
  if (!observed) {
    return bloqueio("UNKNOWN", "RELEASE_SHA_MISSING", "SHA de release ausente na evidência Git.");
  }
  if (requested === observed) {
    return [{
      key: "GIT_SHA_MATCH",
      status: "VERIFIED",
      reasonCode: "GIT_SHA_MATCHED",
      message: "SHA de release coincide com a evidência Git.",
      evidenceAt: isoFromMs(evaluatedAt),
      expiresAt: null,
    }];
  }
  return bloqueio("PENDING", "RELEASE_SHA_NOT_FROZEN", "SHA observado, mas nenhum SHA congelado foi informado.");
}

// ── Manutenção ──────────────────────────────────────────────

function loginGateOf(maintenance, evaluatedAt) {
  const key = "LOGIN_GATE_CLOSED";
  const { loginGate } = maintenance;
  if (!isLoginGateState(loginGate)) {
    return runtimeGate(key, "UNKNOWN", "LOGIN_GATE_MISSING", "Login gate ausente ou inválido.", evaluatedAt);
  }
  if (loginGate === "CLOSED") {
    return runtimeVerified(key, "LOGIN_GATE_CLOSED", "Login gate fechado.", evaluatedAt);
  }
  return runtimeGate(key, "BLOCKED", "LOGIN_GATE_OPEN", "Login gate aberto.", evaluatedAt);
}

function writeFenceOf(maintenance, evaluatedAt, nowMs) {
  const key = "WRITE_FENCE_ACTIVE";
  const { phase } = maintenance;
  if (!isMaintenancePhase(phase)) {
    return runtimeGate(key, "UNKNOWN", "MAINTENANCE_PHASE_INVALID", "Phase de manutenção inválida.", evaluatedAt);
  }
  if (!isWriteFencePhase(phase) || !maintenance.fenceEffectiveAt) {
    return runtimeGate(key, "BLOCKED", "WRITE_FENCE_INACTIVE", "Write fence não está ativo.", evaluatedAt);
  }
  // PDB-I2C2 — fence ativo por phase NÃO basta: todo caminho de escrita
  // requerido precisa estar coberto (evidência de cobertura completa).
  const coverage = evaluateWriteFenceCoverage(maintenance.writeFenceCoverage, { nowMs });
  if (coverage.complete) {
    return runtimeVerified(key, "WRITE_FENCE_ACTIVE", "Write fence ativo com cobertura completa de escrita.", evaluatedAt);
  }
  return runtimeGate(
    key,
    coverage.uncovered.length === 0 ? "UNKNOWN" : "BLOCKED",
    coverage.reasonCode,
    "Write fence ativo, mas a cobertura dos caminhos de escrita não está completa.",
    evaluatedAt,
  );
}

export function deriveMaintenanceGates(maintenance, { nowMs } = {}) {
  const evaluatedAt = parseTimeMs(maintenance?.evaluatedAt) ?? nowMs;
  if (!maintenance || maintenance.ok !== true) {
    const code = maintenance?.errorCode || "MAINTENANCE_STATE_UNAVAILABLE";
    const message = "Estado de manutenção indisponível.";
    return [
      runtimeGate("LOGIN_GATE_CLOSED", "UNKNOWN", code, message, evaluatedAt),
      runtimeGate("WRITE_FENCE_ACTIVE", "UNKNOWN", code, message, evaluatedAt),
    ];
  }
  return [
    loginGateOf(maintenance, evaluatedAt),
    writeFenceOf(maintenance, evaluatedAt, nowMs),
  ];
}

// ── Sessões e operações em voo ──────────────────────────────

export function deriveSessionZeroGate(session, { nowMs, maintenance = null, requireGeneration = false } = {}) {
  const key = "ACTIVE_SESSION_COUNT_ZERO";
  const evaluatedAt = parseTimeMs(session?.evaluatedAt) ?? nowMs;
  const gate = (status, reasonCode, message) => runtimeGate(key, status, reasonCode, message, evaluatedAt);

  if (!session || session.ok !== true || session.unavailable === true) {
    return gate(
      "UNKNOWN",
      session?.errorCode || "SESSION_ZERO_PROOF_UNAVAILABLE",
      "Prova canônica de session-zero indisponível.",
    );
  }
  const alive = Number(session.aliveSessionCount);
  const heartbeatAfterClose = Number(session.heartbeatAfterGateCloseCount);
  if (!Number.isFinite(alive) || !Number.isFinite(heartbeatAfterClose)) {
    return gate("UNKNOWN", "SESSION_ZERO_PROOF_INVALID", "Prova canônica de session-zero incompleta.");
  }

  // PDB-I2C2 — a prova precisa pertencer à geração ATUAL da manutenção.
  const hasMaintenance = maintenance?.ok === true;
  const proofEpoch = session.maintenanceEpoch;
  const proofGeneration = session.maintenanceGeneration;
  const proofHasGeneration = Number.isInteger(proofEpoch) && Number.isInteger(proofGeneration);
  if (hasMaintenance && requireGeneration && !proofHasGeneration) {
    return gate(
      "UNKNOWN",
      "SESSION_PROOF_GENERATION_MISSING",
      "Prova de session-zero sem epoch/generation da manutenção.",
    );
  }
  const outraGeracao = proofEpoch !== maintenance?.epoch || proofGeneration !== maintenance?.version;
  if (hasMaintenance && proofHasGeneration && outraGeracao) {
    return gate(
      "STALE",
      "SESSION_PROOF_GENERATION_MISMATCH",
      "Prova de session-zero pertence a outra geração da manutenção.",
    );
  }

  const zero = isActiveSessionCountZero({
    aliveSessionCount: alive,
    heartbeatAfterGateCloseCount: heartbeatAfterClose,
  });
  if (zero) {
    return runtimeVerified(key, key, "Prova canônica confirma zero sessões vivas.", evaluatedAt);
  }
  return gate(
    "BLOCKED",
    alive > 0 ? "ALIVE_SESSIONS_PRESENT" : "HEARTBEAT_AFTER_GATE_CLOSE",
    "Prova canônica não confirma session-zero.",
  );
}

export function deriveInFlightGate(inFlight, { nowMs } = {}) {
  const key = "IN_FLIGHT_OPERATION_COUNT_ZERO";
  const evaluatedAt = parseTimeMs(inFlight?.evaluatedAt) ?? nowMs;
  if (!inFlight || inFlight.ok !== true) {
    return runtimeGate(
      key,
      "UNKNOWN",
      inFlight?.errorCode || "IN_FLIGHT_REGISTRY_UNAVAILABLE",
      "Registry de operações em voo indisponível.",
      evaluatedAt,
    );
  }
  const count = Number(inFlight.inFlightCount);
  if (Number.isFinite(count) && count > 0) {
    return runtimeGate(
      key,
      "BLOCKED",
      "IN_FLIGHT_OPERATIONS_PRESENT",
      "Há operações em voo no registry de manutenção.",
      evaluatedAt,
    );
  }
  // PDB-I2C2 — zero só é AUTORITATIVO com contagem inteira e cobertura
  // completa do registry. "Nenhuma linha" de um registry parcial não prova nada.
  if (count === 0 && inFlight.coverageComplete === true) {
    return runtimeVerified(
      key,
      "IN_FLIGHT_ZERO_AUTHORITATIVE",
      "Registry de operações com cobertura completa e zero operações em voo.",
      evaluatedAt,
    );
  }
  return runtimeGate(
    key,
    "UNKNOWN",
    "IN_FLIGHT_COVERAGE_INCOMPLETE",
    "Coverage de in-flight ainda não é autoritativa.",
    evaluatedAt,
  );
}

// ── Gates ainda sem implementação ───────────────────────────

// [chave, reasonCode, mensagem, status (opcional, padrão UNKNOWN)]
const UNIMPLEMENTED_GATES = [
  ["HML_VALIDATED", "HML_VALIDATION_UNIMPLEMENTED", "Validação HML ainda não implementada."],
  ["PROD_BASELINE_VERIFIED", "PROD_BASELINE_UNIMPLEMENTED", "Baseline PROD ainda não implementada."],
  ["MIGRATION_SET_FROZEN", "MIGRATION_SET_UNIMPLEMENTED", "Congelamento do set de migrations ainda não implementado."],
  ["MIGRATION_IDENTITY_VERIFIED", "MIGRATION_IDENTITY_UNIMPLEMENTED", "Identidade de migrations ainda não implementada."],
  ["SCHEMA_SAFETY_PASS", "SCHEMA_SAFETY_UNIMPLEMENTED", "Validador de schema ainda não implementado."],
  ["NO_DML", "SCHEMA_SAFETY_UNIMPLEMENTED", "Prova NO_DML exige evidência explícita de schema safety."],
  ["NO_DESTRUCTIVE_DDL", "SCHEMA_SAFETY_UNIMPLEMENTED", "Prova NO_DESTRUCTIVE_DDL exige evidência explícita de schema safety."],
  ["HUMAN_APPROVAL_VALID", "HUMAN_APPROVAL_PENDING", "Aprovação humana plan/generation-specific ainda não existe.", "PENDING"],
  ["EXECUTOR_HEALTHY", "EXECUTOR_UNIMPLEMENTED", "Executor DB ainda não implementado."],
  ["LOCK_ACQUIRED", "LOCK_UNIMPLEMENTED", "Lock de execução DB ainda não implementado."],
  ["SCHEDULE_WINDOW_VALID", "SCHEDULE_WINDOW_UNIMPLEMENTED", "Janela de schedule ainda não implementada."],
];

export function deriveUnimplementedGates({ omitKeys = [] } = {}) {
  const omit = new Set(omitKeys);
  return UNIMPLEMENTED_GATES
    .filter(([key]) => !omit.has(key))
    .map(([key, reasonCode, message, status]) => placeholderGate(key, reasonCode, message, status));
}

// ── Plano ───────────────────────────────────────────────────

// A identidade gravada no plano ainda gera o plan_hash gravado?
function planIdentityMatches(plan) {
  if (!plan || plan.ok !== true) return false;
  if (!Array.isArray(plan.migrations) || plan.migrations.length === 0) return false;
  const frozen = frozenPlanIdentity({
    environment: plan.environment,
    targetReleaseSha: plan.targetReleaseSha,
    baseSha: plan.baseSha,
    migrations: plan.migrations,
  });
  return frozen.ok === true && frozen.planHash === plan.planHash;
}

// Status em que a aprovação humana continua amarrada ao plan_hash.
// RUNNING: a aprovação já foi consumida pelo claim/executor (só o
// executor grava RUNNING) e continua vinculada ao mesmo plan_hash.
const APPROVAL_BOUND_STATUSES = ["APPROVED", "SCHEDULED", "RUNNING"];

export function derivePlanGates(plan, { nowMs = Date.now() } = {}) {
  if (!plan || plan.absent === true) return [];
  const evaluatedAt = parseTimeMs(plan.evaluatedAt) ?? nowMs;
  if (plan.ok !== true) {
    const code = plan.errorCode || "PLAN_EVIDENCE_UNAVAILABLE";
    const message = "Evidência de plano indisponível.";
    return [
      planStaticGate("MIGRATION_SET_FROZEN", "UNKNOWN", code, message, evaluatedAt),
      planStaticGate("MIGRATION_IDENTITY_VERIFIED", "UNKNOWN", code, message, evaluatedAt),
      planGenerationGate("HUMAN_APPROVAL_VALID", "UNKNOWN", code, message, evaluatedAt),
    ];
  }

  const isDraft = plan.status === "DRAFT";
  const frozenOk = !isDraft && planIdentityMatches(plan);
  let frozen;
  if (isDraft) {
    frozen = ["PENDING", "MIGRATION_SET_NOT_FROZEN", "Plano ainda em DRAFT — identidade não congelada."];
  } else if (frozenOk) {
    frozen = ["VERIFIED", "MIGRATION_IDENTITY_FROZEN", "Identidade de migrations congelada no plano."];
  } else {
    frozen = ["BLOCKED", "PLAN_HASH_MISMATCH", "Identidade congelada ausente ou divergente do plan_hash."];
  }

  const approvalBound = frozenOk
    && APPROVAL_BOUND_STATUSES.includes(plan.status)
    && Boolean(plan.approvedAt)
    && Boolean(plan.approvedBy);
  const approval = approvalBound
    ? ["VERIFIED", "HUMAN_APPROVAL_BOUND", "Aprovação humana amarrada ao plan_hash congelado."]
    : ["PENDING", "HUMAN_APPROVAL_PENDING", "Aprovação humana plan/generation-specific pendente."];

  const gates = [
    planStaticGate("MIGRATION_SET_FROZEN", ...frozen, evaluatedAt),
    planStaticGate("MIGRATION_IDENTITY_VERIFIED", ...frozen, evaluatedAt),
    planGenerationGate("HUMAN_APPROVAL_VALID", ...approval, evaluatedAt),
  ];
  if (plan.status === "SCHEDULED") {
    gates.push(planGenerationGate(
      "SCHEDULE_WINDOW_VALID",
      "PENDING",
      "SCHEDULE_INTENT_RECORDED",
      "Timestamp de agenda persistido. Executor de janela ainda não existe.",
      evaluatedAt,
    ));
  }
  return gates;
}

// ── Schema safety ───────────────────────────────────────────

// Os três gates de schema safety com o mesmo status/motivo/mensagem.
const schemaSafetyTrio = (status, reasonCode, message, atMs) => [
  planStaticGate("SCHEMA_SAFETY_PASS", status, reasonCode, message, atMs),
  planStaticGate("NO_DML", status, reasonCode, message, atMs),
  planStaticGate("NO_DESTRUCTIVE_DDL", status, reasonCode, message, atMs),
];

export function deriveSchemaSafetyGates(safety, { nowMs = Date.now(), plan = null } = {}) {
  if (!safety || safety.absent === true) return [];
  const evaluatedAt = parseTimeMs(safety.evaluatedAt) ?? nowMs;
  if (safety.ok !== true) {
    return schemaSafetyTrio(
      "UNKNOWN",
      safety.errorCode || "SCHEMA_SAFETY_EVIDENCE_UNAVAILABLE",
      "Evidência de schema safety indisponível.",
      evaluatedAt,
    );
  }
  const bound = isSafetyEvidenceBound(safety, {
    planHash: plan?.planHash || safety.planHash || null,
    identities: plan?.migrations || null,
  });
  if (!bound.bound) {
    return schemaSafetyTrio(
      bound.reasonCode === "SCHEMA_SAFETY_EVIDENCE_MISSING" ? "UNKNOWN" : "STALE",
      bound.reasonCode,
      "Evidência de schema safety ausente ou stale.",
      evaluatedAt,
    );
  }

  const dmlOk = Number(safety.dmlCount || 0) === 0;
  const destructiveOk = Number(safety.destructiveDdlCount || 0) === 0;
  const dmlGate = dmlOk
    ? planStaticGate("NO_DML", "VERIFIED", "NO_DML", "Analisador não encontrou DML top-level/executado.", evaluatedAt)
    : planStaticGate("NO_DML", "FAILED", "DML_PRESENT", "DML top-level ou executado na migration.", evaluatedAt);
  const destructiveGate = destructiveOk
    ? planStaticGate("NO_DESTRUCTIVE_DDL", "VERIFIED", "NO_DESTRUCTIVE_DDL", "Analisador não encontrou DDL destrutivo.", evaluatedAt)
    : planStaticGate("NO_DESTRUCTIVE_DDL", "FAILED", "DESTRUCTIVE_DDL_PRESENT", "DDL destrutivo presente.", evaluatedAt);
  const passGate = (status, reasonCode, message) => (
    planStaticGate("SCHEMA_SAFETY_PASS", status, reasonCode, message, evaluatedAt)
  );

  if (safety.hasProhibited === true || safety.overallClassification === "PROHIBITED") {
    return [
      passGate("FAILED", "SCHEMA_SAFETY_PROHIBITED", "Analisador classificou a migration set como PROHIBITED."),
      dmlGate,
      destructiveGate,
    ];
  }
  if (safety.requiresReview === true || safety.overallClassification === "REVIEW_REQUIRED" || safety.allSafe !== true) {
    return [
      passGate(
        "PENDING",
        "SCHEMA_REVIEW_REQUIRED",
        "REVIEW_REQUIRED não verifica SCHEMA_SAFETY_PASS para execução automática.",
      ),
      dmlGate,
      destructiveGate,
    ];
  }
  return [
    passGate(
      "VERIFIED",
      "SCHEMA_SAFETY_PASS",
      "Set classificado SAFE_AUTO com identidade e validator version válidos.",
    ),
    dmlGate,
    destructiveGate,
  ];
}

// ── Backup ──────────────────────────────────────────────────

/**
 * PDB-I2B — BACKUP_VERIFIED a partir de evidência explícita e READ-ONLY.
 * Só snapshot lógico VERIFIED em L2, vinculado a plano/execução/correlação/
 * quiescência, satisfaz. PITR L1 e managed daily nunca. Sem adapter → UNKNOWN.
 */
export function deriveBackupGates(backup, {
  nowMs = Date.now(),
  plan = null,
  binding = null,
  maintenance = null,
} = {}) {
  const evaluatedAt = parseTimeMs(backup?.evaluatedAt) ?? nowMs;
  const planOk = plan?.ok === true && plan.id && plan.environment;
  const expected = planOk && binding
    ? {
      planId: plan.id,
      environment: plan.environment,
      targetReleaseSha: plan.targetReleaseSha,
      projectRef: binding.projectRef ?? expectedProjectRefFor(plan.environment),
      executionId: binding.executionId ?? null,
      correlationId: binding.correlationId ?? null,
      quiescenceAt: binding.quiescenceAt ?? null,
    }
    : null;
  let outcome = evaluateBackupEvidenceForReadiness(backup, expected);
  if (outcome.status === "VERIFIED" && maintenance?.ok === true) {
    // A quiescência observada agora precisa ser a mesma em que o backup foi tirado.
    const observed = parseTimeMs(maintenance.quiescentAt);
    const esperada = parseTimeMs(expected?.quiescenceAt);
    if (observed != null && esperada != null && observed !== esperada) {
      outcome = {
        status: "STALE",
        reasonCode: "BACKUP_EVIDENCE_STALE",
        message: "Quiescência atual difere da quiescência do backup — evidência vencida.",
      };
    }
  }
  return [planGenerationGate("BACKUP_VERIFIED", outcome.status, outcome.reasonCode, outcome.message, evaluatedAt)];
}

// ── Agregação ───────────────────────────────────────────────

export function deriveGatesFromEvidence(evidence = {}, context = {}) {
  const nowMs = Number.isFinite(context.nowMs) ? context.nowMs : Date.now();
  const scheduled = context.scheduled === true;
  const planGates = derivePlanGates(evidence.plan, { nowMs });
  const safetyGates = deriveSchemaSafetyGates(evidence.schemaSafety, { nowMs, plan: evidence.plan });
  const backupGates = deriveBackupGates(evidence.backup, {
    nowMs,
    plan: evidence.plan,
    binding: evidence.backupBinding,
    maintenance: evidence.maintenance,
  });
  // PDB-I2C1: LOCK_ACQUIRED / EXECUTOR_HEALTHY só saem de evidência de posse
  // real (lock + lease). Sem evidence.execution o placeholder UNKNOWN permanece.
  const executionGates = deriveExecutionGates(evidence.execution, { nowMs });
  const jaCobertos = [...planGates, ...safetyGates, ...backupGates, ...executionGates];
  const partial = [
    ...deriveGitGates(evidence.git, { releaseSha: context.releaseSha, nowMs }),
    ...deriveMaintenanceGates(evidence.maintenance, { nowMs }),
    deriveSessionZeroGate(evidence.sessionZero, {
      nowMs,
      maintenance: evidence.maintenance,
      requireGeneration: context.requireSessionGeneration === true,
    }),
    deriveInFlightGate(evidence.inFlight, { nowMs }),
    ...jaCobertos,
    ...deriveUnimplementedGates({ omitKeys: jaCobertos.map((gate) => gate.key) }),
  ];
  if (Array.isArray(evidence.overrides)) partial.push(...evidence.overrides);
  return assembleCanonicalGates(partial, { scheduled, nowMs });
}

// ── Snapshot ────────────────────────────────────────────────

const pickSha = (value) => (SHA1_RE.test(value || "") ? value : null);

// Remove chaves com cara de segredo e valores com cara de JWT, em qualquer profundidade.
export function sanitizeValue(value, key = "") {
  if (SECRET_KEY_RE.test(key)) return undefined;
  if (typeof value === "string" && JWT_RE.test(value)) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item)).filter((item) => item !== undefined);
  }
  if (value && typeof value === "object") {
    const limpo = {};
    for (const [chave, filho] of Object.entries(value)) {
      const resultado = sanitizeValue(filho, chave);
      if (resultado !== undefined) limpo[chave] = resultado;
    }
    return limpo;
  }
  return value;
}

export function sanitizeReadinessSnapshot(snapshot) {
  return sanitizeValue(snapshot) || failClosedSnapshot({ nowMs: Date.now() });
}

export function failClosedSnapshot({
  nowMs = Date.now(),
  releaseSha = null,
  baseSha = null,
  planId = null,
  scheduled = false,
  reasonCode = "READINESS_EVALUATION_FAILED",
  message = "Avaliação de readiness falhou fechada.",
} = {}) {
  const evaluatedAt = isoFromMs(nowMs);
  const expiresAt = isoFromMs(nowMs + RUNTIME_EVIDENCE_FRESHNESS_MS);
  const gates = assembleCanonicalGates(
    REQUIRED_READINESS_GATES.map((key) => ({
      key,
      status: "UNKNOWN",
      reasonCode,
      message,
      evidenceAt: evaluatedAt,
      expiresAt,
    })),
    { scheduled, nowMs },
  );
  return sanitizeReadinessSnapshot({
    ready: false,
    overallStatus: "UNKNOWN",
    evaluatedAt,
    evidenceVersion: READINESS_EVIDENCE_VERSION,
    generation: null,
    releaseSha: pickSha(releaseSha),
    baseSha: pickSha(baseSha),
    planId: planId || null,
    scheduled: scheduled === true,
    stale: false,
    gates,
  });
}

export function buildReadinessSnapshot({
  evidence = {},
  releaseSha = null,
  baseSha = null,
  planId = null,
  scheduled = false,
  generation = null,
  nowMs = Date.now(),
  stale = false,
} = {}) {
  const evaluatedAt = isoFromMs(nowMs);
  const freshness = evaluateSnapshotFreshness({ evaluatedAt, nowMs, stale });
  const gates = deriveGatesFromEvidence(evidence, { releaseSha, scheduled, nowMs });
  const overall = computeOverallReadiness(gates, { stale: freshness.stale });
  const git = evidence.git || {};
  const versaoManutencao = evidence.maintenance?.version;
  return sanitizeReadinessSnapshot({
    ready: overall.ready,
    overallStatus: overall.overallStatus,
    evaluatedAt,
    evidenceVersion: READINESS_EVIDENCE_VERSION,
    generation: Number.isInteger(generation)
      ? generation
      : (Number.isInteger(versaoManutencao) ? versaoManutencao : null),
    releaseSha: pickSha(releaseSha) || pickSha(git.releaseSha),
    baseSha: pickSha(baseSha) || pickSha(git.baseSha),
    planId: planId || null,
    scheduled: scheduled === true,
    stale: freshness.stale,
    gates,
  });
}

export {
  ALWAYS_REQUIRED_READINESS_GATES,
  CANONICAL_READINESS_GATES,
  CONDITIONAL_READINESS_GATES,
  REQUIRED_READINESS_GATES,
};
