// ════════════════════════════════════════════════════════════
//  PDB-I1C2 — Persistência server-side do plano de release DB.
//
//  Control plane interno (app_db_release_plans / migrations / events).
//  Sempre usa SUPABASE_URL da aplicação — environment do plano é
//  metadado (HML|PROD), NÃO um seletor de conexão.
//  Sem DELETE. Sem executor. Sem backup. Sem parser de schema.
//  Testes devem mockar estas funções. Nenhuma chamada live neste gate.
// ════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import { buildServiceRoleHeaders, isReleaseUuid } from "./release-store.js";
import { PLAN_LIFECYCLE_EVENT_TYPES, isMaintenanceEventType } from "./db-release-contract.js";

const PLANS_TABLE = "app_db_release_plans";
const MIGRATIONS_TABLE = "app_db_release_plan_migrations";
const EVENTS_TABLE = "app_maintenance_events";

const PLAN_SELECT = [
  "id",
  "environment",
  "target_release_sha",
  "base_sha",
  "plan_hash",
  "status",
  "scheduled_at",
  "created_at",
  "updated_at",
  "created_by",
  "approved_at",
  "approved_by",
  "readiness_generation",
  "migration_count",
].join(",");

const MIGRATION_SELECT = [
  "id",
  "plan_id",
  "migration_order",
  "filename",
  "git_blob",
  "sha256",
  "bytes",
  "classification",
  "created_at",
].join(",");

const STORE_UNAVAILABLE = "PLAN_STORE_UNAVAILABLE";

const supabaseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";

// Lê o corpo como JSON; corpo vazio ou inválido vira null.
async function readJsonBody(response) {
  try {
    const raw = await response.text();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Chamada REST ao Supabase com a service role; falha de rede/config vira status 0.
async function restRequest(query, { method = "GET", body, prefer, table, json = true } = {}) {
  const headers = buildServiceRoleHeaders({ json, prefer });
  if (!headers || !supabaseUrl()) {
    return { ok: false, error: STORE_UNAVAILABLE, status: 0 };
  }
  let response;
  try {
    response = await fetch(`${supabaseUrl()}/rest/v1/${table}${query}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    return { ok: false, error: STORE_UNAVAILABLE, status: 0 };
  }
  return {
    ok: response.ok,
    status: response.status,
    body: await readJsonBody(response),
  };
}

// Leitura simples (GET sem corpo) de uma tabela.
const restGet = (table, query) => restRequest(query, { method: "GET", table, json: false });

// Primeira linha devolvida (o PostgREST responde array com return=representation).
const firstRow = (body) => (Array.isArray(body) ? body[0] : body);

export async function readCanonicalMigrationInventory() {
  return {
    ok: false,
    errorCode: "MIGRATION_INVENTORY_UNAVAILABLE",
    migrations: [],
  };
}

export async function createPlanRow(row) {
  const result = await restRequest("", {
    method: "POST",
    prefer: "return=representation",
    table: PLANS_TABLE,
    body: row,
  });
  if (!result.ok) return { ok: false, error: STORE_UNAVAILABLE };
  const created = firstRow(result.body);
  if (!created?.id) return { ok: false, error: STORE_UNAVAILABLE };
  return { ok: true, row: created };
}

export async function getPlanRow(id) {
  if (!isReleaseUuid(id)) return { ok: false, error: "PLAN_ID_INVALID" };
  const result = await restGet(
    PLANS_TABLE,
    `?select=${PLAN_SELECT}&id=eq.${encodeURIComponent(id)}&limit=2`,
  );
  if (!result.ok) return { ok: false, error: STORE_UNAVAILABLE };
  // Exatamente uma linha; zero ou duplicada conta como não encontrada.
  if (!Array.isArray(result.body) || result.body.length !== 1) {
    return { ok: false, error: "PLAN_NOT_FOUND" };
  }
  return { ok: true, row: result.body[0] };
}

export async function listPlanRows({ limit = 50 } = {}) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const result = await restGet(
    PLANS_TABLE,
    `?select=${PLAN_SELECT}&order=created_at.desc&limit=${safeLimit}`,
  );
  if (!result.ok || !Array.isArray(result.body)) return { ok: false, error: STORE_UNAVAILABLE };
  return { ok: true, rows: result.body };
}

export async function listPlanMigrationRows(planId) {
  if (!isReleaseUuid(planId)) return { ok: false, error: "PLAN_ID_INVALID" };
  const result = await restGet(
    MIGRATIONS_TABLE,
    `?select=${MIGRATION_SELECT}&plan_id=eq.${encodeURIComponent(planId)}&order=migration_order.asc&limit=500`,
  );
  if (!result.ok || !Array.isArray(result.body)) return { ok: false, error: STORE_UNAVAILABLE };
  return { ok: true, rows: result.body };
}

export async function insertPlanMigrationRows(planId, rows) {
  if (!isReleaseUuid(planId)) return { ok: false, error: "PLAN_ID_INVALID" };
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: "MIGRATION_INVENTORY_EMPTY" };
  }
  const result = await restRequest("", {
    method: "POST",
    prefer: "return=minimal",
    table: MIGRATIONS_TABLE,
    body: rows,
  });
  if (result.status === 409) return { ok: false, error: "PLAN_CONFLICT" };
  if (!result.ok) return { ok: false, error: STORE_UNAVAILABLE };
  return { ok: true };
}

export async function transitionPlanRow({
  id,
  fromStatus,
  expectedUpdatedAt,
  expectedPlanHash,
  patch,
} = {}) {
  if (!isReleaseUuid(id) || !fromStatus || !patch || typeof patch !== "object") {
    return { ok: false, error: "PLAN_CONFLICT" };
  }
  // O PATCH só vale se o plano ainda estiver no estado/versão que o chamador viu.
  const filters = [
    `id=eq.${encodeURIComponent(id)}`,
    `status=eq.${encodeURIComponent(fromStatus)}`,
  ];
  if (expectedUpdatedAt) filters.push(`updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}`);
  if (expectedPlanHash) filters.push(`plan_hash=eq.${encodeURIComponent(expectedPlanHash)}`);

  const result = await restRequest(`?${filters.join("&")}`, {
    method: "PATCH",
    prefer: "return=representation",
    table: PLANS_TABLE,
    body: patch,
  });
  if (!result.ok) return { ok: false, error: STORE_UNAVAILABLE };
  const updated = firstRow(result.body);
  if (!updated?.id) return { ok: false, error: "PLAN_CONFLICT" };
  return { ok: true, row: updated };
}

// E-mail do ator: minúsculo, até 160 caracteres; vazio vira null.
function cleanActorEmail(actorEmail) {
  if (typeof actorEmail !== "string") return null;
  return actorEmail.trim().toLowerCase().slice(0, 160) || null;
}

export async function appendPlanEvent({
  planId,
  eventType,
  actorUserId = null,
  actorEmail = null,
  message = null,
  metadata = null,
} = {}) {
  const tipoValido = PLAN_LIFECYCLE_EVENT_TYPES.includes(eventType);
  if (!isReleaseUuid(planId) || !tipoValido || !isMaintenanceEventType(eventType)) {
    return { ok: false, error: "PLAN_EVENT_INVALID_INPUT" };
  }
  const extra = metadata && typeof metadata === "object" ? metadata : {};
  const result = await restRequest("", {
    method: "POST",
    prefer: "return=minimal",
    table: EVENTS_TABLE,
    body: {
      id: crypto.randomUUID(),
      maintenance_epoch: 0,
      release_id: null,
      event_type: eventType,
      source: "api",
      actor_user_id: isReleaseUuid(actorUserId) ? actorUserId : null,
      actor_email: cleanActorEmail(actorEmail),
      message: typeof message === "string" ? message.slice(0, 240) : null,
      metadata: { planId, ...extra },
    },
  });
  if (!result.ok) return { ok: false, error: "PLAN_EVENT_WRITE_FAILED" };
  return { ok: true };
}

export async function readPlanEvidence({ planId, nowMs = Date.now() } = {}) {
  const evaluatedAt = new Date(nowMs).toISOString();
  if (!isReleaseUuid(planId)) {
    return { ok: false, errorCode: "PLAN_ID_INVALID", evaluatedAt };
  }
  const loaded = await getPlanRow(planId);
  if (!loaded.ok) {
    return {
      ok: false,
      errorCode: loaded.error || "PLAN_EVIDENCE_UNAVAILABLE",
      evaluatedAt,
    };
  }
  const migrations = await listPlanMigrationRows(planId);
  if (!migrations.ok) {
    return { ok: false, errorCode: "PLAN_EVIDENCE_UNAVAILABLE", evaluatedAt };
  }
  const plan = loaded.row;
  return {
    ok: true,
    id: plan.id,
    status: plan.status,
    environment: plan.environment,
    targetReleaseSha: plan.target_release_sha,
    baseSha: plan.base_sha,
    planHash: plan.plan_hash,
    scheduledAt: plan.scheduled_at,
    approvedAt: plan.approved_at,
    approvedBy: plan.approved_by,
    readinessGeneration: plan.readiness_generation,
    updatedAt: plan.updated_at,
    migrations: migrations.rows.map((row) => ({
      order: row.migration_order,
      filename: row.filename,
      gitBlob: row.git_blob ?? null,
      sha256: row.sha256,
      bytes: row.bytes,
      classification: row.classification,
    })),
    evaluatedAt,
  };
}
