// ════════════════════════════════════════════════════════════
//  PDB-I1C2 — Hash determinístico da identidade de um plano DB.
//
//  Módulo puro: sem fetch, sem DB, sem process.env, sem executor.
//  Canonicalização (PLAN_HASH_CANONICAL_VERSION = 1):
//    UTF-8 JSON compacto (sem espaços), chaves em ordem alfabética.
//    Top-level:
//      baseSha, environment, migrations, targetReleaseSha, v
//    Cada migration:
//      bytes, classification, filename, gitBlob, order, sha256
//    migrations ordenadas por `order` crescente (1..N, contíguo).
//    gitBlob ausente serializa como null.
//    Hex em minúsculo. Inteiros em decimal JSON.
//  Hash: SHA-256 hex lowercase do canonical JSON.
//  Classification entra no hash para impedir aprovação com
//  semântica de segurança diferente.
// ════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import {
  SHA1_RE,
  SHA256_RE,
  isDbEnvironment,
  isSchemaClassification,
} from "./db-release-contract.js";

export const PLAN_HASH_CANONICAL_VERSION = 1;
export const PLAN_HASH_ALGORITHM = "sha256";
export const MIGRATION_FILENAME_RE = /^[0-9A-Za-z._-]+\.sql$/;

const AMBIGUOUS = "MIGRATION_INVENTORY_AMBIGUOUS";

const str = (value) => JSON.stringify(value);

// Uma migration na forma canônica: campos já em ordem alfabética.
function canonicalMigration(row) {
  const campos = [
    `"bytes":${row.bytes}`,
    `"classification":${str(row.classification)}`,
    `"filename":${str(row.filename)}`,
    `"gitBlob":${row.gitBlob == null ? "null" : str(row.gitBlob)}`,
    `"order":${row.order}`,
    `"sha256":${str(row.sha256)}`,
  ];
  return `{${campos.join(",")}}`;
}

export function canonicalizePlanIdentity({
  environment,
  targetReleaseSha,
  baseSha,
  migrations = [],
} = {}) {
  const lista = Array.isArray(migrations) ? migrations : [];
  const partes = [
    `"baseSha":${str(baseSha)}`,
    `"environment":${str(environment)}`,
    `"migrations":[${lista.map(canonicalMigration).join(",")}]`,
    `"targetReleaseSha":${str(targetReleaseSha)}`,
    `"v":${PLAN_HASH_CANONICAL_VERSION}`,
  ];
  return `{${partes.join(",")}}`;
}

export function computePlanHash(identity) {
  const canonical = canonicalizePlanIdentity(identity);
  return crypto.createHash(PLAN_HASH_ALGORITHM).update(canonical, "utf8").digest("hex");
}

// Hex minúsculo se bater com o padrão; null caso contrário.
function cleanHex(value, pattern) {
  if (typeof value !== "string") return null;
  const hex = value.trim().toLowerCase();
  return pattern.test(hex) ? hex : null;
}

// Valida e normaliza uma linha do inventário; devolve null se for ambígua.
function normalizeRow(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const order = Number(raw.order ?? raw.migrationOrder ?? raw.migration_order);
  if (!Number.isInteger(order) || order <= 0) return null;

  const filename = typeof raw.filename === "string" ? raw.filename.trim() : "";
  if (!MIGRATION_FILENAME_RE.test(filename)) return null;

  const sha256 = cleanHex(raw.sha256, SHA256_RE);
  if (!sha256) return null;

  const bytes = Number(raw.bytes);
  if (!Number.isInteger(bytes) || bytes < 0) return null;

  const classification = raw.classification;
  if (!isSchemaClassification(classification)) return null;

  const blobBruto = raw.gitBlob ?? raw.git_blob ?? null;
  const gitBlob = blobBruto == null ? null : cleanHex(blobBruto, SHA1_RE);
  if (blobBruto != null && !gitBlob) return null;

  return { order, filename, gitBlob, sha256, bytes, classification };
}

export function normalizeFrozenMigrations(input) {
  if (!Array.isArray(input)) return { ok: false, error: AMBIGUOUS };
  if (input.length === 0) return { ok: false, error: "MIGRATION_INVENTORY_EMPTY" };

  const vistos = { order: new Set(), filename: new Set(), sha256: new Set() };
  const normalized = [];

  for (const raw of input) {
    const row = normalizeRow(raw);
    if (!row) return { ok: false, error: AMBIGUOUS };
    const repetido = vistos.order.has(row.order)
      || vistos.filename.has(row.filename)
      || vistos.sha256.has(row.sha256);
    if (repetido) return { ok: false, error: AMBIGUOUS };
    vistos.order.add(row.order);
    vistos.filename.add(row.filename);
    vistos.sha256.add(row.sha256);
    normalized.push(row);
  }

  // A sequência precisa ser contígua: 1..N depois de ordenar.
  normalized.sort((a, b) => a.order - b.order);
  const contigua = normalized.every((row, index) => row.order === index + 1);
  if (!contigua) return { ok: false, error: AMBIGUOUS };
  return { ok: true, migrations: normalized };
}

// Monta { ok, identity, canonical, planHash } a partir de ambiente + SHAs + migrations.
function buildIdentity({ environment, targetReleaseSha, baseSha }, resolveMigrations) {
  if (!isDbEnvironment(environment)) return { ok: false, error: "ENVIRONMENT_INVALID" };
  const target = cleanHex(targetReleaseSha, SHA1_RE);
  const base = cleanHex(baseSha, SHA1_RE);
  if (!target || !base) return { ok: false, error: "SHA_INVALID" };
  const migrations = resolveMigrations();
  if (!migrations.ok) return migrations;
  const identity = {
    environment,
    targetReleaseSha: target,
    baseSha: base,
    migrations: migrations.migrations,
  };
  return {
    ok: true,
    identity,
    canonical: canonicalizePlanIdentity(identity),
    planHash: computePlanHash(identity),
  };
}

export function frozenPlanIdentity({ environment, targetReleaseSha, baseSha, migrations }) {
  return buildIdentity(
    { environment, targetReleaseSha, baseSha },
    () => normalizeFrozenMigrations(migrations),
  );
}

export function draftPlanHash({ environment, targetReleaseSha, baseSha }) {
  return buildIdentity(
    { environment, targetReleaseSha, baseSha },
    () => ({ ok: true, migrations: [] }),
  );
}
