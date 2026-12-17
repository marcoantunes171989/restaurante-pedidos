import { describe, expect, it } from "vitest";
import {
  ALWAYS_REQUIRED_READINESS_GATES,
  APP_HAPPY_PATH,
  APP_STRUCTURAL_EDGES,
  BACKUP_STATUSES,
  CONDITIONAL_READINESS_GATES,
  CONTROL_PLANE_TABLES,
  DB_ENVIRONMENTS,
  DB_HAPPY_PATH,
  DB_MAINTENANCE_EVENT_TYPES,
  DB_PLAN_STATUSES,
  EXECUTION_STATUSES,
  EXECUTION_STEP_STATUSES,
  EXECUTION_STEP_TYPES,
  LEGACY_MAINTENANCE_EVENT_TYPES,
  LEGACY_MAINTENANCE_PHASES,
  LOGIN_GATE_STATES,
  MAINTENANCE_EVENT_TYPES,
  MAINTENANCE_PHASES,
  PLAN_KINDS,
  READINESS_GATE_STATUSES,
  REQUIRED_READINESS_GATES,
  SCHEMA_CLASSIFICATIONS,
  SCHEMA_VALIDATION_RESULTS,
  SHA1_RE,
  SHA256_RE,
  appAndDbBindingCannotCoexist,
  isAppHappyPathEdge,
  isAppReleaseBinding,
  isAppStructuralEdge,
  isBackupStatus,
  isCanonicalReadinessGate,
  isDbHappyPathEdge,
  isDbMigrationBinding,
  isDbPlanStatus,
  isExecutionStatus,
  isLoginGateState,
  isMaintenanceEventType,
  isMaintenancePhase,
  isPlanKind,
  isReadinessGateStatus,
  isReservedDbStructuralEdge,
  isSchemaClassification,
  isUnboundLegacyState,
  isValidBindingState,
} from "../../server/db-release-contract.js";
import { lerFonte, sha1De } from "./helpers/pdbLiberacao.js";

const fonteContrato = lerFonte("server/db-release-contract.js");

describe("contrato da liberação — conjuntos congelados", () => {
  it("expõe os tipos de plano APP_RELEASE e DB_MIGRATION", () => {
    expect(PLAN_KINDS).toEqual(["APP_RELEASE", "DB_MIGRATION"]);
    expect(isPlanKind("APP_RELEASE")).toBe(true);
    expect(isPlanKind("DB_MIGRATION")).toBe(true);
    expect(isPlanKind("RELEASING")).toBe(false);
  });

  it("expõe o portão de login OPEN e CLOSED", () => {
    expect(LOGIN_GATE_STATES).toEqual(["OPEN", "CLOSED"]);
    expect(isLoginGateState("OPEN")).toBe(true);
    expect(isLoginGateState("CLOSED")).toBe(true);
    expect(isLoginGateState("FENCING")).toBe(false);
  });

  it("preserva as 11 fases legadas e acrescenta BACKING_UP e MIGRATING", () => {
    expect(LEGACY_MAINTENANCE_PHASES).toHaveLength(11);
    expect(LEGACY_MAINTENANCE_PHASES).toContain("RELEASING");
    expect(LEGACY_MAINTENANCE_PHASES).not.toContain("BACKING_UP");
    expect(MAINTENANCE_PHASES).toEqual([...LEGACY_MAINTENANCE_PHASES, "BACKING_UP", "MIGRATING"]);
    for (const fase of ["RELEASING", "BACKING_UP", "MIGRATING"]) {
      expect(isMaintenancePhase(fase)).toBe(true);
    }
  });

  it("congela os status de plano, backup, execução e classificação", () => {
    expect(DB_PLAN_STATUSES).toEqual([
      "DRAFT", "VALIDATED", "APPROVED", "SCHEDULED", "RUNNING",
      "BLOCKED", "FAILED", "RECOVERY_REQUIRED", "SUCCEEDED", "CANCELED",
    ]);
    expect(BACKUP_STATUSES).toEqual([
      "REQUESTED", "RUNNING", "COMPLETED", "VERIFYING", "VERIFIED", "FAILED",
    ]);
    expect(EXECUTION_STATUSES).toEqual([
      "REQUESTED", "PREPARING", "DRAINING", "BACKING_UP", "MIGRATING",
      "VERIFYING", "RECOVERY_REQUIRED", "FAILED", "SUCCEEDED", "CANCELED",
    ]);
    expect(SCHEMA_CLASSIFICATIONS).toEqual(["SAFE_AUTO", "REVIEW_REQUIRED", "PROHIBITED"]);
    expect(SCHEMA_VALIDATION_RESULTS).toEqual(["PASS", "FAIL"]);

    expect(isDbPlanStatus("DRAFT")).toBe(true);
    expect(isBackupStatus("VERIFIED")).toBe(true);
    expect(isExecutionStatus("MIGRATING")).toBe(true);
    expect(isSchemaClassification("PROHIBITED")).toBe(true);
  });

  it("congela 16 gates sempre exigidos, 1 condicional (PDB-A2) e os ambientes HML e PROD", () => {
    expect(REQUIRED_READINESS_GATES).toHaveLength(17);
    expect(ALWAYS_REQUIRED_READINESS_GATES).toHaveLength(16);
    expect(CONDITIONAL_READINESS_GATES).toEqual(["SCHEDULE_WINDOW_VALID"]);
    expect(REQUIRED_READINESS_GATES).toEqual([
      "GIT_SHA_MATCH",
      "HML_VALIDATED",
      "PROD_BASELINE_VERIFIED",
      "MIGRATION_SET_FROZEN",
      "MIGRATION_IDENTITY_VERIFIED",
      "SCHEMA_SAFETY_PASS",
      "NO_DML",
      "NO_DESTRUCTIVE_DDL",
      "BACKUP_VERIFIED",
      "LOGIN_GATE_CLOSED",
      "ACTIVE_SESSION_COUNT_ZERO",
      "IN_FLIGHT_OPERATION_COUNT_ZERO",
      "WRITE_FENCE_ACTIVE",
      "EXECUTOR_HEALTHY",
      "LOCK_ACQUIRED",
      "HUMAN_APPROVAL_VALID",
      "SCHEDULE_WINDOW_VALID",
    ]);
    expect(READINESS_GATE_STATUSES).toEqual(["VERIFIED", "PENDING", "BLOCKED", "FAILED", "UNKNOWN", "STALE"]);
    expect(isReadinessGateStatus("UNKNOWN")).toBe(true);
    expect(isCanonicalReadinessGate("BACKUP_VERIFIED")).toBe(true);
    expect(isCanonicalReadinessGate("BACKUP_READY")).toBe(false);
    expect(DB_ENVIRONMENTS).toEqual(["HML", "PROD"]);
    expect(CONTROL_PLANE_TABLES).toHaveLength(6);
  });

  it("amplia os tipos de evento sem remover os 18 legados", () => {
    expect(LEGACY_MAINTENANCE_EVENT_TYPES).toHaveLength(18);
    expect(DB_MAINTENANCE_EVENT_TYPES).toHaveLength(24);
    expect(MAINTENANCE_EVENT_TYPES).toHaveLength(42);
    expect(MAINTENANCE_EVENT_TYPES.slice(0, 18)).toEqual([...LEGACY_MAINTENANCE_EVENT_TYPES]);
    for (const tipo of ["ORCHESTRATION_STARTED", "DB_RELEASE_SUCCEEDED", "RELEASE_STARTED"]) {
      expect(isMaintenanceEventType(tipo)).toBe(true);
    }
  });
});

describe("contrato da liberação — máquinas de estado congeladas", () => {
  it("preserva o caminho feliz do app: QUIESCENT, RELEASING, SMOKE e NORMAL", () => {
    expect(isAppHappyPathEdge("QUIESCENT", "RELEASING")).toBe(true);
    expect(isAppHappyPathEdge("RELEASING", "SMOKE")).toBe(true);
    expect(isAppHappyPathEdge("SMOKE", "NORMAL")).toBe(true);
    expect(isAppHappyPathEdge("QUIESCENT", "BACKING_UP")).toBe(false);
    expect(APP_HAPPY_PATH.at(-3)).toEqual(["QUIESCENT", "RELEASING"]);
  });

  it("documenta o caminho feliz do banco: QUIESCENT, BACKING_UP, MIGRATING, SMOKE e NORMAL", () => {
    expect(isDbHappyPathEdge("QUIESCENT", "BACKING_UP")).toBe(true);
    expect(isDbHappyPathEdge("BACKING_UP", "MIGRATING")).toBe(true);
    expect(isDbHappyPathEdge("MIGRATING", "SMOKE")).toBe(true);
    expect(isDbHappyPathEdge("QUIESCENT", "RELEASING")).toBe(false);
    expect(DB_HAPPY_PATH).not.toContainEqual(["QUIESCENT", "RELEASING"]);
  });

  it("não reaproveita RELEASING como MIGRATING", () => {
    expect(isAppHappyPathEdge("QUIESCENT", "MIGRATING")).toBe(false);
    expect(isDbHappyPathEdge("QUIESCENT", "RELEASING")).toBe(false);
    expect(isReservedDbStructuralEdge("QUIESCENT", "RELEASING")).toBe(false);
    expect(isReservedDbStructuralEdge("QUIESCENT", "BACKING_UP")).toBe(true);
  });

  it("preserva as 16 arestas estruturais do app", () => {
    expect(APP_STRUCTURAL_EDGES).toHaveLength(16);
    expect(isAppStructuralEdge("QUIESCENT", "RELEASING")).toBe(true);
    expect(isAppStructuralEdge("QUIESCENT", "BACKING_UP")).toBe(false);
  });
});

describe("contrato da liberação — vínculo (binding)", () => {
  const alvoApp = sha1De("a");

  it("aceita o estado legado sem vínculo", () => {
    expect(isUnboundLegacyState({})).toBe(true);
    expect(isValidBindingState({})).toBe(true);
  });

  it("aceita APP_RELEASE legado (planKind nulo) e explícito", () => {
    const legado = { releaseId: "rel-1", targetSha: alvoApp };
    expect(isAppReleaseBinding(legado)).toBe(true);
    expect(isAppReleaseBinding({ ...legado, planKind: "APP_RELEASE" })).toBe(true);
  });

  it("aceita DB_MIGRATION e rejeita APP e DB ao mesmo tempo", () => {
    const vinculoBanco = { dbPlanId: "plan-1", targetSha: sha1De("b"), planKind: "DB_MIGRATION" };
    expect(isDbMigrationBinding(vinculoBanco)).toBe(true);

    expect(appAndDbBindingCannotCoexist({ releaseId: "rel-1", dbPlanId: "plan-1" })).toBe(false);
    expect(isValidBindingState({
      releaseId: "rel-1",
      targetSha: alvoApp,
      dbPlanId: "plan-1",
      planKind: "DB_MIGRATION",
    })).toBe(false);
  });
});

describe("contrato da liberação — pureza", () => {
  it("não acessa rede, banco nem segredo", () => {
    for (const proibido of [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bWebSocket\b/,
      /createClient\s*\(/,
      /from ["']@supabase/,
      /process\.env/,
      /SUPABASE_SERVICE_ROLE_KEY/,
      /Bearer\s+/,
      /apply_migration/,
      /execute_sql/,
    ]) {
      expect(fonteContrato).not.toMatch(proibido);
    }
  });

  it("exporta as expressões de identidade SHA-1 e SHA-256", () => {
    expect(SHA1_RE.test("a".repeat(40))).toBe(true);
    expect(SHA1_RE.test("A".repeat(40))).toBe(false);
    expect(SHA256_RE.test("b".repeat(64))).toBe(true);
    expect(SHA256_RE.test("b".repeat(40))).toBe(false);
  });

  it("congela tipos e status de passo sem trazer o executor", () => {
    expect(EXECUTION_STEP_TYPES).toContain("BACKUP");
    expect(EXECUTION_STEP_TYPES).toContain("MIGRATE");
    expect(EXECUTION_STEP_STATUSES).toContain("PENDING");
    expect(fonteContrato).not.toMatch(/pg_dump/);
    expect(fonteContrato).not.toMatch(/createBackup/);
  });
});
