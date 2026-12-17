// ════════════════════════════════════════════════════════════
//  PDB-I1A — Contrato estático do Production Database Orchestrator.
//
//  Source comum futuro para I1C. Somente constantes congeladas e
//  helpers puros. Sem rede, sem DB, sem segredo, sem executor.
// ════════════════════════════════════════════════════════════

// Lista congelada de valores.
const lista = (...valores) => Object.freeze(valores);

// Pares [de, para] encadeados: cadeia("A","B","C") => [["A","B"],["B","C"]].
const cadeia = (...fases) => Object.freeze(
  fases.slice(1).map((fase, i) => [fases[i], fase]),
);

const transicao = (action, from, to) => Object.freeze({ action, from, to });

const gate = (key, applicability = "always") => Object.freeze({
  key,
  required: true,
  applicability,
});

export const PLAN_KINDS = lista("APP_RELEASE", "DB_MIGRATION");

export const LOGIN_GATE_STATES = lista("OPEN", "CLOSED");

// Fases do fluxo de app (legado); o fluxo de banco acrescenta BACKING_UP e MIGRATING.
export const LEGACY_MAINTENANCE_PHASES = lista(
  "NORMAL",
  "NOTICE",
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "SMOKE",
  "RECOVERING",
  "ABORTING",
  "FAILED",
  "CANCELED",
);

export const MAINTENANCE_PHASES = lista(
  ...LEGACY_MAINTENANCE_PHASES,
  "BACKING_UP",
  "MIGRATING",
);

export const DB_PLAN_STATUSES = lista(
  "DRAFT",
  "VALIDATED",
  "APPROVED",
  "SCHEDULED",
  "RUNNING",
  "BLOCKED",
  "FAILED",
  "RECOVERY_REQUIRED",
  "SUCCEEDED",
  "CANCELED",
);

/** Transições de plano acionáveis por Super Admin via API (PDB-I1C2). */
export const PLAN_USER_ACTIONS = lista(
  "db-plan-create",
  "db-plan-validate",
  "db-plan-approve",
  "db-plan-schedule",
  "db-plan-cancel",
);

export const PLAN_APPROVE_CONFIRMATION = "APROVAR";
export const PLAN_SCHEDULE_CONFIRMATION = "AGENDAR";
export const PLAN_CANCEL_CONFIRMATION = "CANCELAR";

export const PLAN_EXECUTOR_OWNED_STATUSES = lista(
  "RUNNING",
  "BLOCKED",
  "FAILED",
  "RECOVERY_REQUIRED",
  "SUCCEEDED",
);

export const PLAN_CANCELABLE_STATUSES = lista(
  "DRAFT",
  "VALIDATED",
  "APPROVED",
  "SCHEDULED",
);

export const PLAN_FROZEN_STATUSES = lista(
  "VALIDATED",
  "APPROVED",
  "SCHEDULED",
  "RUNNING",
  "BLOCKED",
  "FAILED",
  "RECOVERY_REQUIRED",
  "SUCCEEDED",
);

export const PLAN_USER_TRANSITIONS = lista(
  transicao("VALIDATE", "DRAFT", "VALIDATED"),
  transicao("APPROVE", "VALIDATED", "APPROVED"),
  transicao("SCHEDULE", "APPROVED", "SCHEDULED"),
  transicao("CANCEL", "DRAFT", "CANCELED"),
  transicao("CANCEL", "VALIDATED", "CANCELED"),
  transicao("CANCEL", "APPROVED", "CANCELED"),
  transicao("CANCEL", "SCHEDULED", "CANCELED"),
);

export const PLAN_LIFECYCLE_EVENT_TYPES = lista(
  "DB_PLAN_CREATED",
  "DB_PLAN_VALIDATED",
  "DB_PLAN_APPROVED",
  "DB_PLAN_SCHEDULED",
);

export const FUTURE_EXECUTE_NOW_BOUNDARY = "EXECUTE_NOW_APPROVAL";

export const BACKUP_STATUSES = lista(
  "REQUESTED",
  "RUNNING",
  "COMPLETED",
  "VERIFYING",
  "VERIFIED",
  "FAILED",
);

export const EXECUTION_STATUSES = lista(
  "REQUESTED",
  "PREPARING",
  "DRAINING",
  "BACKING_UP",
  "MIGRATING",
  "VERIFYING",
  "RECOVERY_REQUIRED",
  "FAILED",
  "SUCCEEDED",
  "CANCELED",
);

export const EXECUTION_STEP_STATUSES = lista(
  "PENDING",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "SKIPPED",
  "CANCELED",
);

export const EXECUTION_STEP_TYPES = lista(
  "PREFLIGHT",
  "LOGIN_GATE_CLOSE",
  "FENCE",
  "DRAIN",
  "QUIESCE",
  "BACKUP",
  "BACKUP_VERIFY",
  "MIGRATE",
  "SCHEMA_VALIDATE",
  "SMOKE",
  "LOGIN_GATE_OPEN",
  "RECOVERY",
);

export const SCHEMA_CLASSIFICATIONS = lista("SAFE_AUTO", "REVIEW_REQUIRED", "PROHIBITED");

export const SCHEMA_VALIDATION_RESULTS = lista("PASS", "FAIL");

export const DB_ENVIRONMENTS = lista("HML", "PROD");

export const READINESS_GATE_STATUSES = lista(
  "VERIFIED",
  "PENDING",
  "BLOCKED",
  "FAILED",
  "UNKNOWN",
  "STALE",
);

export const READINESS_APPLICABILITY = Object.freeze({
  ALWAYS: "always",
  SCHEDULED: "scheduled",
});

/** Lista canônica única PDB-A2. Sempre 16 + 1 condicional de janela. */
export const CANONICAL_READINESS_GATES = lista(
  gate("GIT_SHA_MATCH"),
  gate("HML_VALIDATED"),
  gate("PROD_BASELINE_VERIFIED"),
  gate("MIGRATION_SET_FROZEN"),
  gate("MIGRATION_IDENTITY_VERIFIED"),
  gate("SCHEMA_SAFETY_PASS"),
  gate("NO_DML"),
  gate("NO_DESTRUCTIVE_DDL"),
  gate("BACKUP_VERIFIED"),
  gate("LOGIN_GATE_CLOSED"),
  gate("ACTIVE_SESSION_COUNT_ZERO"),
  gate("IN_FLIGHT_OPERATION_COUNT_ZERO"),
  gate("WRITE_FENCE_ACTIVE"),
  gate("EXECUTOR_HEALTHY"),
  gate("LOCK_ACQUIRED"),
  gate("HUMAN_APPROVAL_VALID"),
  gate("SCHEDULE_WINDOW_VALID", "scheduled"),
);

const chavesDosGates = (filtro) => Object.freeze(
  CANONICAL_READINESS_GATES.filter(filtro).map((item) => item.key),
);

export const REQUIRED_READINESS_GATES = chavesDosGates(() => true);

export const ALWAYS_REQUIRED_READINESS_GATES = chavesDosGates(
  (item) => item.applicability === READINESS_APPLICABILITY.ALWAYS,
);

export const CONDITIONAL_READINESS_GATES = chavesDosGates(
  (item) => item.applicability !== READINESS_APPLICABILITY.ALWAYS,
);

export const DB_MAINTENANCE_EVENT_TYPES = lista(
  "DB_PLAN_CREATED",
  "DB_PLAN_VALIDATED",
  "DB_PLAN_APPROVED",
  "DB_PLAN_SCHEDULED",
  "DB_PREFLIGHT_PASSED",
  "DB_PREFLIGHT_BLOCKED",
  "LOGIN_GATE_CLOSED",
  "LOGIN_GATE_OPENED",
  "SESSION_DRAIN_STARTED",
  "SESSION_DRAIN_COMPLETED",
  "BACKUP_REQUESTED",
  "BACKUP_STARTED",
  "BACKUP_COMPLETED",
  "BACKUP_VERIFYING",
  "BACKUP_VERIFIED",
  "BACKUP_FAILED",
  "DB_MIGRATION_STARTED",
  "DB_MIGRATION_APPLIED",
  "DB_MIGRATION_RECONCILED",
  "DB_SCHEMA_VALIDATION_PASSED",
  "DB_SCHEMA_VALIDATION_FAILED",
  "DB_RECOVERY_REQUIRED",
  "DB_RELEASE_SUCCEEDED",
  "DB_RELEASE_FAILED",
);

export const LEGACY_MAINTENANCE_EVENT_TYPES = lista(
  "NOTICE_STARTED",
  "NOTICE_TICK",
  "FENCE_STARTED",
  "DRAIN_STARTED",
  "OPERATION_BEGUN",
  "OPERATION_DRAINED",
  "OPERATION_EXPIRED",
  "QUIESCENCE_REACHED",
  "QUIESCENCE_PROBE_PASSED",
  "RELEASE_STARTED",
  "SMOKE_STARTED",
  "RECOVERY_STARTED",
  "MAINTENANCE_COMPLETED",
  "MAINTENANCE_ABORTED",
  "MAINTENANCE_FAILED",
  "MAINTENANCE_CANCELED",
  "ORCHESTRATION_STARTED",
  "MAINTENANCE_REOPENED",
);

export const MAINTENANCE_EVENT_TYPES = lista(
  ...LEGACY_MAINTENANCE_EVENT_TYPES,
  ...DB_MAINTENANCE_EVENT_TYPES,
);

/**
 * PDB-I2D1 (migration 162) — 11 eventos de runtime do executor DB. O contrato
 * de 42 valores da migration 160 (MAINTENANCE_EVENT_TYPES) permanece congelado;
 * o superset de 53 valores é RUNTIME_MAINTENANCE_EVENT_TYPES. Não adicionados
 * por já existir equivalente: aborto usa MAINTENANCE_ABORTED; preflight usa
 * DB_PREFLIGHT_PASSED.
 */
export const DB_RUNTIME_EVENT_TYPES = lista(
  "DB_EXECUTION_CLAIMED",
  "DB_LOCK_ACQUIRED",
  "DB_LOCK_RELEASED",
  "DB_WRITE_FENCE_VERIFIED",
  "DB_MIGRATION_FAILED",
  "DB_MIGRATION_AMBIGUOUS",
  "DB_SMOKE_PASSED",
  "DB_SMOKE_FAILED",
  "DB_EXECUTOR_HEARTBEAT_STALE",
  "DB_EXECUTION_RECONCILED",
  "DB_MAINTENANCE_PHASE_CHANGED",
);

export const RUNTIME_MAINTENANCE_EVENT_TYPES = lista(
  ...MAINTENANCE_EVENT_TYPES,
  ...DB_RUNTIME_EVENT_TYPES,
);

// Caminho feliz de uma liberação de app, mais as saídas de falha/cancelamento.
export const APP_HAPPY_PATH = cadeia(
  "NORMAL",
  "NOTICE",
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "SMOKE",
  "NORMAL",
);

export const APP_STRUCTURAL_EDGES = lista(
  ...APP_HAPPY_PATH.map((aresta) => [...aresta]),
  ["SMOKE", "RECOVERING"],
  ["RECOVERING", "FAILED"],
  ["RELEASING", "ABORTING"],
  ["ABORTING", "FAILED"],
  ["FENCING", "FAILED"],
  ["DRAINING", "FAILED"],
  ["NORMAL", "CANCELED"],
  ["NOTICE", "CANCELED"],
  ["QUIESCENT", "FAILED"],
);

export const DB_HAPPY_PATH = cadeia(
  "NORMAL",
  "NOTICE",
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "BACKING_UP",
  "MIGRATING",
  "SMOKE",
  "NORMAL",
);

export const DB_STRUCTURAL_EDGES_RESERVED = lista(
  ["QUIESCENT", "BACKING_UP"],
  ["BACKING_UP", "MIGRATING"],
  ["MIGRATING", "SMOKE"],
  ["BACKING_UP", "FAILED"],
  ["MIGRATING", "FAILED"],
);

export const SHA1_RE = /^[0-9a-f]{40}$/;
export const SHA256_RE = /^[0-9a-f]{64}$/;

export const CONTROL_PLANE_TABLES = lista(
  "app_db_release_plans",
  "app_db_release_plan_migrations",
  "app_db_release_executions",
  "app_db_release_execution_steps",
  "app_backup_runs",
  "app_schema_validation_results",
);

const contem = (valores, valor) => valores.includes(valor);
const temAresta = (arestas, de, para) => arestas.some(([a, b]) => a === de && b === para);

export function isReadinessGateStatus(value) {
  return contem(READINESS_GATE_STATUSES, value);
}

export function isCanonicalReadinessGate(key) {
  return contem(REQUIRED_READINESS_GATES, key);
}

export function isPlanKind(value) {
  return contem(PLAN_KINDS, value);
}

export function isLoginGateState(value) {
  return contem(LOGIN_GATE_STATES, value);
}

export function isMaintenancePhase(value) {
  return contem(MAINTENANCE_PHASES, value);
}

export function isDbPlanStatus(value) {
  return contem(DB_PLAN_STATUSES, value);
}

export function isPlanExecutorOwnedStatus(value) {
  return contem(PLAN_EXECUTOR_OWNED_STATUSES, value);
}

export function isPlanCancelableStatus(value) {
  return contem(PLAN_CANCELABLE_STATUSES, value);
}

// `action` ausente (null/undefined) aceita qualquer ação na aresta.
export function isLegalPlanUserTransition(fromStatus, toStatus, action) {
  return PLAN_USER_TRANSITIONS.some((edge) => (
    edge.from === fromStatus
    && edge.to === toStatus
    && (action == null || edge.action === action)
  ));
}

export function canRequestPlanExecution(status) {
  return status === "APPROVED";
}

export function isBackupStatus(value) {
  return contem(BACKUP_STATUSES, value);
}

export function isExecutionStatus(value) {
  return contem(EXECUTION_STATUSES, value);
}

export function isSchemaClassification(value) {
  return contem(SCHEMA_CLASSIFICATIONS, value);
}

export function isSchemaValidationResult(value) {
  return contem(SCHEMA_VALIDATION_RESULTS, value);
}

export function isDbEnvironment(value) {
  return contem(DB_ENVIRONMENTS, value);
}

export function isMaintenanceEventType(value) {
  return contem(MAINTENANCE_EVENT_TYPES, value);
}

export function isRuntimeMaintenanceEventType(value) {
  return contem(RUNTIME_MAINTENANCE_EVENT_TYPES, value);
}

export function isAppHappyPathEdge(fromPhase, toPhase) {
  return temAresta(APP_HAPPY_PATH, fromPhase, toPhase);
}

export function isDbHappyPathEdge(fromPhase, toPhase) {
  return temAresta(DB_HAPPY_PATH, fromPhase, toPhase);
}

export function isAppStructuralEdge(fromPhase, toPhase) {
  return temAresta(APP_STRUCTURAL_EDGES, fromPhase, toPhase);
}

export function isReservedDbStructuralEdge(fromPhase, toPhase) {
  return temAresta(DB_STRUCTURAL_EDGES_RESERVED, fromPhase, toPhase);
}

// Um estado de manutenção nunca pode estar ligado a um release de app e a um plano de banco ao mesmo tempo.
export function appAndDbBindingCannotCoexist({ releaseId, dbPlanId } = {}) {
  return !(releaseId != null && dbPlanId != null);
}

export function isUnboundLegacyState({
  releaseId = null,
  targetSha = null,
  dbPlanId = null,
  planKind = null,
} = {}) {
  return releaseId == null && targetSha == null && dbPlanId == null && planKind == null;
}

export function isAppReleaseBinding({
  releaseId = null,
  targetSha = null,
  dbPlanId = null,
  planKind = null,
} = {}) {
  return (
    releaseId != null &&
    targetSha != null &&
    dbPlanId == null &&
    (planKind == null || planKind === "APP_RELEASE")
  );
}

export function isDbMigrationBinding({
  releaseId = null,
  targetSha = null,
  dbPlanId = null,
  planKind = null,
} = {}) {
  return (
    releaseId == null &&
    targetSha != null &&
    dbPlanId != null &&
    planKind === "DB_MIGRATION"
  );
}

export function isValidBindingState(binding = {}) {
  return (
    isUnboundLegacyState(binding) ||
    isAppReleaseBinding(binding) ||
    isDbMigrationBinding(binding)
  );
}
