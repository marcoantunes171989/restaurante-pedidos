// ════════════════════════════════════════════════════════════
//  PDB-I1C1 — Adapters read-only de evidência de readiness DB.
//
//  Somente GET PostgREST / RPC STABLE / GitHub preflight GET.
//  Nenhuma mutação de manutenção, plano, backup, schema ou Git.
// ════════════════════════════════════════════════════════════

import { SHA_RE, runPreflight } from "./release-core.js";
import { buildServiceRoleHeaders } from "./release-store.js";
import { ZERO_PROOF_RPC } from "./session-admission-contract.js";
import { isLoginGateState, isMaintenancePhase } from "./db-release-contract.js";
import {
  buildReadinessSnapshot,
  failClosedSnapshot,
} from "./db-release-readiness.js";
import { readPlanEvidence } from "./db-release-plan-store.js";
import { buildCurrentCodeCoverageEvidence, evaluateWriteFenceCoverage } from "./db-release-write-fence-coverage.js";

const STATE_TABLE = "app_maintenance_state";
const OPERATIONS_TABLE = "app_maintenance_operations";

const READINESS_STATE_SELECT = [
  "phase",
  "version",
  "epoch",
  "release_id",
  "target_sha",
  "login_gate",
  "plan_kind",
  "db_plan_id",
  "fence_effective_at",
  "quiet_since",
  "quiescent_at",
  "updated_at",
].join(",");

const supabaseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";

const nowIso = (nowMs = Date.now()) => new Date(nowMs).toISOString();

// ── Validação de campos de linha ────────────────────────────

const isValidIsoTimestamp = (value) => (
  typeof value === "string" && value !== "" && !Number.isNaN(new Date(value).getTime())
);

// Opcional: ausente (null/undefined) vale; presente precisa ser data válida.
const isValidOptionalTimestamp = (value) => value == null || isValidIsoTimestamp(value);

const isValidOptionalString = (value) => value == null || typeof value === "string";

const isCountOrEpoch = (value) => Number.isInteger(value) && value >= 0;

// ── Git ─────────────────────────────────────────────────────

export async function readGitReadinessEvidence({ releaseSha, nowMs = Date.now() } = {}) {
  const gitUnavailable = (evaluatedAt) => ({ ok: false, errorCode: "GITHUB_UNAVAILABLE", evaluatedAt });
  try {
    const requested = SHA_RE.test(releaseSha || "") ? releaseSha : undefined;
    const preflight = await runPreflight(requested);
    const blockers = Array.isArray(preflight?.blockers) ? preflight.blockers : [];
    const evaluatedAt = preflight?.generatedAt || nowIso(nowMs);
    if (blockers.some((item) => item?.code === "GITHUB_UNAVAILABLE")) {
      return gitUnavailable(evaluatedAt);
    }
    const shaOf = (value) => (SHA_RE.test(value || "") ? value : null);
    const observedReleaseSha = shaOf(preflight?.source?.sha);
    const baseSha = shaOf(preflight?.destination?.sha);
    if (!observedReleaseSha || !baseSha) return gitUnavailable(evaluatedAt);
    return {
      ok: true,
      releaseSha: observedReleaseSha,
      baseSha,
      relation: {
        ahead: preflight.compare?.ahead ?? null,
        behind: preflight.compare?.behind ?? null,
        fastForward: preflight.compare?.fastForward === true,
        status: preflight.compare?.status || "UNKNOWN",
      },
      drift: blockers.some((item) => item?.code === "TARGET_SHA_CHANGED"),
      evaluatedAt,
    };
  } catch {
    return gitUnavailable(nowIso(nowMs));
  }
}

// ── Manutenção ──────────────────────────────────────────────

// Valida a linha única de app_maintenance_state; qualquer campo fora do contrato => null.
function normalizeMaintenanceEvidence(row, evaluatedAt) {
  if (!row || typeof row !== "object") return null;
  const loginGate = row.login_gate ?? null;
  const camposValidos = isMaintenancePhase(row.phase)
    && isCountOrEpoch(row.version)
    && isCountOrEpoch(row.epoch)
    && isValidIsoTimestamp(row.updated_at)
    && isValidOptionalTimestamp(row.fence_effective_at)
    && isValidOptionalTimestamp(row.quiet_since)
    && isValidOptionalTimestamp(row.quiescent_at)
    && isValidOptionalString(row.release_id)
    && isValidOptionalString(row.target_sha)
    && isValidOptionalString(row.plan_kind)
    && isValidOptionalString(row.db_plan_id)
    && (loginGate == null || isLoginGateState(loginGate));
  if (!camposValidos) return null;
  return {
    ok: true,
    phase: row.phase,
    version: row.version,
    epoch: row.epoch,
    loginGate,
    binding: {
      releaseId: row.release_id ?? null,
      targetSha: row.target_sha ?? null,
      planKind: row.plan_kind ?? null,
      dbPlanId: row.db_plan_id ?? null,
    },
    fenceEffectiveAt: row.fence_effective_at ?? null,
    quietSince: row.quiet_since ?? null,
    quiescentAt: row.quiescent_at ?? null,
    updatedAt: row.updated_at,
    evaluatedAt,
    // PDB-I2C2 — cobertura de escrita do REPOSITÓRIO atual (incompleta: gaps
    // conhecidos em db-release-write-fence-coverage). Nunca declarada completa aqui.
    writeFenceCoverage: buildCurrentCodeCoverageEvidence({ nowMs: Date.parse(evaluatedAt) }),
  };
}

// Chama o Supabase e lê o JSON; rede, status HTTP ou JSON inválido => { ok: false }.
async function fetchJson(url, init) {
  let response;
  try {
    response = await fetch(url, init);
  } catch {
    return { ok: false };
  }
  if (!response.ok) return { ok: false };
  try {
    return { ok: true, data: await response.json() };
  } catch {
    return { ok: false };
  }
}

export async function readMaintenanceReadinessEvidence({ nowMs = Date.now() } = {}) {
  const evaluatedAt = nowIso(nowMs);
  const baseUrl = supabaseUrl();
  const headers = buildServiceRoleHeaders();
  if (!baseUrl || !headers) {
    return { ok: false, errorCode: "MAINTENANCE_STATE_UNAVAILABLE", evaluatedAt };
  }
  const loaded = await fetchJson(
    `${baseUrl}/rest/v1/${STATE_TABLE}?select=${READINESS_STATE_SELECT}&scope=eq.global&limit=2`,
    { method: "GET", headers },
  );
  if (!loaded.ok) {
    return { ok: false, errorCode: "MAINTENANCE_STATE_UNAVAILABLE", evaluatedAt };
  }
  // Tem de existir exatamente uma linha global, e ela tem de obedecer ao contrato.
  const rows = loaded.data;
  const evidence = Array.isArray(rows) && rows.length === 1
    ? normalizeMaintenanceEvidence(rows[0], evaluatedAt)
    : null;
  if (!evidence) {
    return { ok: false, errorCode: "MAINTENANCE_STATE_INTEGRITY_ERROR", evaluatedAt };
  }
  return evidence;
}

// ── Sessões e operações em voo ──────────────────────────────

export async function readSessionZeroProof({ nowMs = Date.now() } = {}) {
  const evaluatedAt = nowIso(nowMs);
  const unavailable = (errorCode = "SESSION_ZERO_PROOF_UNAVAILABLE") => (
    { ok: false, unavailable: true, errorCode, evaluatedAt }
  );
  const baseUrl = supabaseUrl();
  const headers = buildServiceRoleHeaders({ json: true });
  if (!baseUrl || !headers) return unavailable();

  const loaded = await fetchJson(`${baseUrl}/rest/v1/rpc/${ZERO_PROOF_RPC}`, {
    method: "POST",
    headers,
    body: "{}",
  });
  if (!loaded.ok) return unavailable();

  const payload = loaded.data;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return unavailable("SESSION_ZERO_PROOF_INVALID");
  }
  return {
    ok: true,
    unavailable: false,
    aliveSessionCount: payload.alive_session_count,
    staleSessionCount: payload.stale_session_count,
    heartbeatAfterGateCloseCount: payload.heartbeat_after_gate_close_count,
    evaluatedAt: isValidIsoTimestamp(payload.evaluated_at) ? payload.evaluated_at : evaluatedAt,
    maintenanceEpoch: payload.maintenance_epoch ?? null,
    maintenanceGeneration: payload.maintenance_generation ?? null,
  };
}

export async function readInFlightOperationsEvidence({ nowMs = Date.now() } = {}) {
  const evaluatedAt = nowIso(nowMs);
  const unavailable = () => ({ ok: false, errorCode: "IN_FLIGHT_REGISTRY_UNAVAILABLE", evaluatedAt });
  const baseUrl = supabaseUrl();
  const headers = buildServiceRoleHeaders();
  if (!baseUrl || !headers) return unavailable();

  const loaded = await fetchJson(
    `${baseUrl}/rest/v1/${OPERATIONS_TABLE}?select=id&status=eq.IN_FLIGHT&limit=200`,
    { method: "GET", headers },
  );
  if (!loaded.ok || !Array.isArray(loaded.data)) return unavailable();
  return {
    ok: true,
    coverageComplete: false,
    inFlightCount: loaded.data.length,
    evaluatedAt,
  };
}

// ── Coleta e avaliação ──────────────────────────────────────

// Adapter que lança vira o fallback (já com errorCode), nunca derruba a coleta.
async function safeAdapter(label, fn, fallback) {
  try {
    return await fn();
  } catch {
    return { ...fallback, errorCode: fallback.errorCode || `${label}_FAILED` };
  }
}

export async function collectReadinessEvidence({
  releaseSha = null,
  planId = null,
  backupBinding = null,
  nowMs = Date.now(),
  adapters = {},
} = {}) {
  const evaluatedAt = nowIso(nowMs);
  const git = await safeAdapter(
    "GIT",
    () => (adapters.git || readGitReadinessEvidence)({ releaseSha, nowMs }),
    { ok: false, errorCode: "GITHUB_UNAVAILABLE", evaluatedAt },
  );
  let maintenance = await safeAdapter(
    "MAINTENANCE",
    () => (adapters.maintenance || readMaintenanceReadinessEvidence)({ nowMs }),
    { ok: false, errorCode: "MAINTENANCE_STATE_UNAVAILABLE", evaluatedAt },
  );
  const sessionZero = await safeAdapter(
    "SESSION_ZERO",
    () => (adapters.sessionZero || readSessionZeroProof)({ nowMs }),
    { ok: false, unavailable: true, errorCode: "SESSION_ZERO_PROOF_UNAVAILABLE", evaluatedAt },
  );
  let inFlight = await safeAdapter(
    "IN_FLIGHT",
    () => (adapters.inFlight || readInFlightOperationsEvidence)({ nowMs }),
    { ok: false, errorCode: "IN_FLIGHT_REGISTRY_UNAVAILABLE", evaluatedAt },
  );

  // PDB-I2D1 — CATALOG_PROBE (read-only, injetável). Sem adapter, permanece a
  // cobertura estática do repositório (INCOMPLETA por construção). Com adapter,
  // a evidência do CATÁLOGO substitui a estática; falha do probe => incompleta.
  // O gate de in-flight só ganha cobertura autoritativa se o registry estiver
  // completo E o inventário do catálogo estiver completo.
  if (typeof adapters.coverageProbe === "function") {
    const probe = await safeAdapter(
      "COVERAGE_PROBE",
      () => adapters.coverageProbe({ nowMs }),
      { ok: false, errorCode: "CATALOG_PROBE_UNAVAILABLE", evaluatedAt },
    );
    if (maintenance?.ok === true) maintenance = { ...maintenance, writeFenceCoverage: probe };
    if (inFlight?.ok === true) {
      const registryComplete = evaluateWriteFenceCoverage(probe, { nowMs }).registryComplete === true;
      inFlight = { ...inFlight, coverageComplete: registryComplete };
    }
  }

  let plan = { absent: true, ok: false, errorCode: "PLAN_EVIDENCE_ABSENT", evaluatedAt };
  if (planId) {
    plan = await safeAdapter(
      "PLAN",
      () => (adapters.plan || readPlanEvidence)({ planId, nowMs }),
      { ok: false, errorCode: "PLAN_EVIDENCE_UNAVAILABLE", evaluatedAt },
    );
  }
  let schemaSafety = { absent: true };
  if (typeof adapters.schemaSafety === "function") {
    schemaSafety = await safeAdapter(
      "SCHEMA_SAFETY",
      () => adapters.schemaSafety({ plan, nowMs }),
      { ok: false, errorCode: "SCHEMA_SAFETY_EVIDENCE_UNAVAILABLE", evaluatedAt },
    );
  }
  // PDB-I2B — evidência de backup: adapter injetável e READ-ONLY. Sem adapter → ausente (UNKNOWN).
  let backup = { absent: true };
  if (typeof adapters.backup === "function") {
    backup = await safeAdapter(
      "BACKUP",
      () => adapters.backup({ plan, backupBinding, nowMs }),
      { ok: false, errorCode: "BACKUP_STORE_UNAVAILABLE", evaluatedAt },
    );
  }
  return { git, maintenance, sessionZero, inFlight, plan, schemaSafety, backup, backupBinding };
}

export async function evaluateDbReleaseReadiness({
  releaseSha = null,
  baseSha = null,
  planId = null,
  backupBinding = null,
  scheduled = false,
  nowMs = Date.now(),
  adapters = {},
  stale = false,
} = {}) {
  try {
    const evidence = await collectReadinessEvidence({ releaseSha, planId, backupBinding, nowMs, adapters });
    const { plan } = evidence;
    return buildReadinessSnapshot({
      evidence,
      releaseSha: releaseSha || plan?.targetReleaseSha || null,
      baseSha: baseSha || evidence.git?.baseSha || plan?.baseSha || null,
      planId: planId || plan?.id || null,
      scheduled: scheduled === true || plan?.status === "SCHEDULED",
      generation: plan?.readinessGeneration ?? evidence.maintenance?.version ?? null,
      nowMs,
      stale,
    });
  } catch {
    return failClosedSnapshot({
      nowMs,
      releaseSha,
      baseSha,
      planId,
      scheduled,
      reasonCode: "READINESS_EVALUATION_FAILED",
      message: "Avaliação de readiness falhou fechada.",
    });
  }
}
