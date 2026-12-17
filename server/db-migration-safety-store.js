// ════════════════════════════════════════════════════════════
//  PDB-I2A — Adapter de persistência de evidência de schema safety.
//
//  Espelha app_schema_validation_results (migration 160).
//  Sem fetch, sem DB live, sem apply_migration. I/O só via store
//  injetável (memória nos testes / futuro control plane).
// ════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import { SCHEMA_VALIDATION_RESULTS, isSchemaClassification } from "./db-release-contract.js";
import {
  SCHEMA_SAFETY_VALIDATOR_VERSION,
  bindSafetyEvidence,
} from "./db-migration-safety.js";

// Códigos de achado que contam em cada contador agregado da evidência.
const DML_FINDING_CODES = new Set([
  "TOP_LEVEL_DML", "DO_DML", "CREATE_TABLE_AS", "SELECT_INTO", "CREATE_MATERIALIZED_VIEW",
]);
const DESTRUCTIVE_FINDING_CODES = new Set([
  "DROP_TABLE", "DROP_COLUMN", "ALTER_COLUMN_TYPE", "DESTRUCTIVE_DDL", "DESTRUCTIVE_CASCADE",
  "DROP_CONSTRAINT", "ALTER_TYPE",
]);

export function toValidationResultRow(analysis, {
  planId = null,
  planMigrationId = null,
  validatedAt = null,
  id = null,
} = {}) {
  if (!analysis || typeof analysis !== "object") return null;
  return {
    id: id || crypto.randomUUID(),
    plan_id: planId,
    plan_migration_id: planMigrationId,
    filename: analysis.filename,
    sha256: analysis.contentSha256 || analysis.identity?.sha256,
    git_blob: analysis.identity?.gitBlob ?? null,
    classification: analysis.classification,
    validator_version: analysis.validatorVersion || SCHEMA_SAFETY_VALIDATOR_VERSION,
    result: analysis.classification === "PROHIBITED" ? "FAIL" : "PASS",
    findings: Array.isArray(analysis.findings) ? analysis.findings : [],
    validated_at: validatedAt,
    created_at: validatedAt,
  };
}

// Motivo de recusa de uma linha de evidência, ou null quando ela é aceitável.
function rowRejection(row) {
  if (!isSchemaClassification(row.classification)) return "SCHEMA_SAFETY_EVIDENCE_INVALID";
  if (row.validator_version !== SCHEMA_SAFETY_VALIDATOR_VERSION) return "SCHEMA_SAFETY_VALIDATOR_STALE";
  if (!SCHEMA_VALIDATION_RESULTS.includes(row.result)) return "SCHEMA_SAFETY_EVIDENCE_INVALID";
  return null;
}

const identityOfRow = (row) => ({
  filename: row.filename,
  gitBlob: row.git_blob ?? null,
  sha256: row.sha256,
  bytes: row.bytes,
});

// Soma os contadores gravados na linha com os derivados dos códigos dos achados.
function countRowSignals(row) {
  const totals = {
    dml: Number(row.dml_count || 0),
    destructiveDdl: Number(row.destructive_ddl_count || 0),
    dynamicSql: Number(row.dynamic_sql_count || 0),
    uncertain: Number(row.uncertain_count || 0),
  };
  for (const item of Array.isArray(row.findings) ? row.findings : []) {
    const code = item?.code;
    if (DML_FINDING_CODES.has(code)) totals.dml += 1;
    if (DESTRUCTIVE_FINDING_CODES.has(code)) totals.destructiveDdl += 1;
    if (String(code || "").includes("DYNAMIC")) totals.dynamicSql += 1;
    if (code === "SQL_UNPARSEABLE_OR_UNCERTAIN") totals.uncertain += 1;
  }
  return totals;
}

export function rowsToSafetyEvidence(rows, { planHash = null, evaluatedAt = null } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, errorCode: "SCHEMA_SAFETY_EVIDENCE_MISSING", evaluatedAt };
  }
  const totals = { dml: 0, destructiveDdl: 0, dynamicSql: 0, uncertain: 0 };
  for (const row of rows) {
    const rejection = rowRejection(row);
    if (rejection) return { ok: false, errorCode: rejection, evaluatedAt };
    const signals = countRowSignals(row);
    for (const key of Object.keys(totals)) totals[key] += signals[key];
  }

  const classifications = rows.map((row) => row.classification);
  const hasProhibited = classifications.includes("PROHIBITED");
  const requiresReview = !hasProhibited && classifications.includes("REVIEW_REQUIRED");
  const allSafe = classifications.every((item) => item === "SAFE_AUTO");
  let overallClassification = "REVIEW_REQUIRED";
  if (hasProhibited) overallClassification = "PROHIBITED";
  else if (!requiresReview && allSafe) overallClassification = "SAFE_AUTO";

  return bindSafetyEvidence({
    analysis: {
      validatorVersion: SCHEMA_SAFETY_VALIDATOR_VERSION,
      overallClassification,
      allSafe,
      requiresReview,
      hasProhibited,
      dmlCount: totals.dml,
      destructiveDdlCount: totals.destructiveDdl,
      dynamicSqlCount: totals.dynamicSql,
      uncertainCount: totals.uncertain,
      results: rows.map((row) => ({ identity: identityOfRow(row) })),
    },
    planHash,
    identities: rows.map((row) => ({ ...identityOfRow(row), classification: row.classification })),
    evaluatedAt,
  });
}

export function createMemorySafetyStore() {
  const rows = [];
  return {
    rows,
    async insertValidationResults(records) {
      if (!Array.isArray(records) || records.length === 0) {
        return { ok: false, error: "SCHEMA_SAFETY_EVIDENCE_MISSING" };
      }
      for (const record of records) rows.push({ ...record });
      return { ok: true, count: records.length };
    },
    async listValidationResults({ planId = null, validatorVersion = SCHEMA_SAFETY_VALIDATOR_VERSION } = {}) {
      const filtered = rows.filter((row) => (
        (planId == null || row.plan_id === planId)
        && (validatorVersion == null || row.validator_version === validatorVersion)
      ));
      return { ok: true, rows: filtered.map((row) => ({ ...row })) };
    },
  };
}
