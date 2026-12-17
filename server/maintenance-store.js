// ════════════════════════════════════════════════════════════
//  Estado de manutenção (Microgate 08-B2-A / B15-A2), lado servidor.
//
//  - readMaintenanceState: leitura pública, só a view
//    public.vw_app_maintenance_public (migration 140).
//  - readMaintenanceAdminState: leitura administrativa direto da tabela
//    app_maintenance_state; só /api/maintenance com Bearer + Super Admin
//    chama.
//  - start/noticeMaintenanceOrchestration: escrita via as RPCs já existentes
//    das migrations 153/156. Nenhuma migration, tabela ou RPC nova.
//
//  Tudo usa service_role (buildServiceRoleHeaders) e nunca expõe a
//  credencial a quem chama.
// ════════════════════════════════════════════════════════════

import { buildServiceRoleHeaders } from "./release-store.js";

const VIEW = "vw_app_maintenance_public";
const STATE_TABLE = "app_maintenance_state";

// Colunas da leitura administrativa. Ficam de fora message_operator,
// abort_reason, created_by_* e updated_by_user_id: dado interno que a tela
// não precisa.
const ADMIN_SELECT = [
  "phase", "version", "epoch", "release_id", "target_sha", "reason",
  "notice_started_at", "scheduled_for", "fence_effective_at", "drain_started_at",
  "quiet_since", "quiescent_at", "release_started_at", "smoke_started_at",
  "recovering_at", "completed_at", "aborted_at", "timeout_at", "result_code",
  "message_public", "updated_by_email", "updated_at", "created_at",
].join(",");

// Exatamente as 7 colunas públicas da view; nunca acrescentar coluna da
// tabela bruta aqui.
const PUBLIC_SELECT = "phase,epoch,fence_effective_at,notice_started_at,scheduled_for,message_public,updated_at";

// phase é enum discreto (migration 140): nunca comparar/ordenar por texto.
const VALID_PHASES = new Set([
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
]);

const supabaseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";

// ───────────── validação das linhas ─────────────

const isIsoTimestamp = (value) =>
  typeof value === "string" && value !== "" && Number.isFinite(new Date(value).getTime());

const isNaturalInteger = (value) => Number.isInteger(value) && value >= 0;

// Opcional aqui é null explícito: undefined (coluna ausente) reprova.
const orNull = (isValid) => (value) => value === null || isValid(value);

const isString = (value) => typeof value === "string";

const isPhase = (value) => VALID_PHASES.has(value);

// Regras [coluna, validador] na ordem em que são conferidas. Qualquer desvio
// faz a linha inteira ser rejeitada (nunca se inventa valor padrão).
const PUBLIC_RULES = [
  ["phase", isPhase],
  ["epoch", isNaturalInteger],
  ["updated_at", isIsoTimestamp],
  ["fence_effective_at", orNull(isIsoTimestamp)],
  ["notice_started_at", orNull(isIsoTimestamp)],
  ["scheduled_for", orNull(isIsoTimestamp)],
  ["message_public", orNull(isString)],
];

const ADMIN_TIMESTAMP_COLUMNS = [
  "notice_started_at", "scheduled_for", "fence_effective_at", "drain_started_at",
  "quiet_since", "quiescent_at", "release_started_at", "smoke_started_at",
  "recovering_at", "completed_at", "aborted_at", "timeout_at",
];

const ADMIN_RULES = [
  ["phase", isPhase],
  ["version", isNaturalInteger],
  ["epoch", isNaturalInteger],
  ["updated_at", isIsoTimestamp],
  ["created_at", isIsoTimestamp],
  ...ADMIN_TIMESTAMP_COLUMNS.map((coluna) => [coluna, orNull(isIsoTimestamp)]),
  ["reason", orNull(isString)],
  ["result_code", orNull(isString)],
  ["message_public", orNull(isString)],
  ["updated_by_email", orNull(isString)],
  ["release_id", orNull(isString)],
  ["target_sha", orNull(isString)],
];

const isRowValid = (row, rules) =>
  Boolean(row) && typeof row === "object" && rules.every(([coluna, valido]) => valido(row[coluna]));

const orNullValue = (value) => value ?? null;

function normalizeRow(row) {
  if (!isRowValid(row, PUBLIC_RULES)) return null;
  return {
    phase: row.phase,
    epoch: row.epoch,
    fenceEffectiveAt: orNullValue(row.fence_effective_at),
    noticeStartedAt: orNullValue(row.notice_started_at),
    scheduledFor: orNullValue(row.scheduled_for),
    messagePublic: orNullValue(row.message_public),
    updatedAt: row.updated_at,
  };
}

function normalizeAdminRow(row) {
  if (!isRowValid(row, ADMIN_RULES)) return null;
  return {
    phase: row.phase,
    version: row.version,
    epoch: row.epoch,
    releaseId: orNullValue(row.release_id),
    targetSha: orNullValue(row.target_sha),
    reason: orNullValue(row.reason),
    noticeStartedAt: orNullValue(row.notice_started_at),
    scheduledFor: orNullValue(row.scheduled_for),
    fenceEffectiveAt: orNullValue(row.fence_effective_at),
    drainStartedAt: orNullValue(row.drain_started_at),
    quietSince: orNullValue(row.quiet_since),
    quiescentAt: orNullValue(row.quiescent_at),
    releaseStartedAt: orNullValue(row.release_started_at),
    smokeStartedAt: orNullValue(row.smoke_started_at),
    recoveringAt: orNullValue(row.recovering_at),
    completedAt: orNullValue(row.completed_at),
    abortedAt: orNullValue(row.aborted_at),
    timeoutAt: orNullValue(row.timeout_at),
    resultCode: orNullValue(row.result_code),
    messagePublic: orNullValue(row.message_public),
    updatedByEmail: orNullValue(row.updated_by_email),
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

// ───────────── leitura do singleton ─────────────

const falhaIndisponivel = () => ({ ok: false, error: "MAINTENANCE_STATE_UNAVAILABLE" });
const falhaIntegridade = () => ({ ok: false, error: "MAINTENANCE_STATE_INTEGRITY_ERROR" });

// GET de uma consulta que deve devolver EXATAMENTE 1 linha (o singleton).
// 0 ou 2+ linhas é falha de integridade; pedimos limit=2 justamente para
// enxergar a duplicidade em vez de escondê-la. Só leitura, sem escrita.
async function readSingleton(consulta, normalize) {
  const baseUrl = supabaseUrl();
  if (!baseUrl) return falhaIndisponivel();

  const headers = buildServiceRoleHeaders();
  if (!headers) return falhaIndisponivel();

  let response;
  try {
    response = await fetch(`${baseUrl}/rest/v1/${consulta}`, { method: "GET", headers });
  } catch {
    return falhaIndisponivel();
  }
  if (!response.ok) return falhaIndisponivel();

  let rows;
  try {
    rows = await response.json();
  } catch {
    return falhaIndisponivel();
  }

  if (!Array.isArray(rows) || rows.length !== 1) return falhaIntegridade();

  const state = normalize(rows[0]);
  return state ? { ok: true, state } : falhaIntegridade();
}

export async function readMaintenanceState() {
  return readSingleton(`${VIEW}?select=${PUBLIC_SELECT}&limit=2`, normalizeRow);
}

export async function readMaintenanceAdminState() {
  return readSingleton(`${STATE_TABLE}?select=${ADMIN_SELECT}&scope=eq.global&limit=2`, normalizeAdminRow);
}

// ───────────── RPCs de orquestração (migrations 153/156) ─────────────
// Retornam void: sucesso é HTTP 2xx sem corpo. Na falha o PostgREST manda
// {code, details, hint, message}; só "details" (código sanitizado do raise
// exception) é aproveitado, nunca message/hint/stack.

const KNOWN_RPC_ERROR_CODES = new Set([
  "NOT_FOUND",
  "STATE_CONFLICT",
  "VERSION_CONFLICT",
  "TARGET_MISMATCH",
  "ACTIVE_RELEASE_CONFLICT",
  "INVALID_TRANSITION",
]);

const knownRpcCode = (value) =>
  typeof value === "string" && KNOWN_RPC_ERROR_CODES.has(value) ? value : null;

async function callOrchestrationRpc(fnName, payload) {
  const baseUrl = supabaseUrl();
  if (!baseUrl) return { ok: false, code: null };

  const headers = buildServiceRoleHeaders({ json: true });
  if (!headers) return { ok: false, code: null };

  let response;
  try {
    response = await fetch(`${baseUrl}/rest/v1/rpc/${fnName}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false, code: null };
  }

  if (response.ok) return { ok: true };

  let body = null;
  try {
    body = await response.json();
  } catch {
    // corpo que não é JSON: o código fica indisponível
  }
  return { ok: false, code: knownRpcCode(body?.details) };
}

// app_maintenance_orchestration_start(uuid, text, uuid, text, text, jsonb).
// Ator vem sempre da sessão autenticada e targetSha da release já
// revalidada no servidor; nunca do corpo enviado pelo browser.
export async function startMaintenanceOrchestration({
  releaseId,
  targetSha,
  actorUserId,
  actorEmail,
  reason,
  metadata,
}) {
  return callOrchestrationRpc("app_maintenance_orchestration_start", {
    p_release_id: releaseId,
    p_target_sha: targetSha,
    p_actor_user_id: orNullValue(actorUserId),
    p_actor_email: orNullValue(actorEmail),
    p_reason: orNullValue(reason),
    p_metadata: orNullValue(metadata),
  });
}

// app_maintenance_orchestration_notice(integer, uuid, text, text, text, timestamptz, jsonb).
// expectedVersion vem do último estado carregado pela tela; quem faz o CAS
// de verdade é a RPC.
export async function noticeMaintenanceOrchestration({
  expectedVersion,
  actorUserId,
  actorEmail,
  reason,
  messagePublic,
  scheduledFor,
  metadata,
}) {
  return callOrchestrationRpc("app_maintenance_orchestration_notice", {
    p_expected_version: expectedVersion,
    p_actor_user_id: orNullValue(actorUserId),
    p_actor_email: orNullValue(actorEmail),
    p_reason: orNullValue(reason),
    p_message_public: orNullValue(messagePublic),
    p_scheduled_for: orNullValue(scheduledFor),
    p_metadata: orNullValue(metadata),
  });
}
