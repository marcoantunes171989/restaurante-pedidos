// ════════════════════════════════════════════════════════════
//  Registro de releases (app_release_runs) e sua timeline
//  (app_release_events), lado servidor.
//  Usa só SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY. Nunca exporta a service
//  role nem manda credencial ao cliente.
// ════════════════════════════════════════════════════════════

import crypto from "node:crypto";

const TABLE = "app_release_runs";
const EVENTS_TABLE = "app_release_events";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ERROR_MESSAGE_MAX = 240;
const EVENT_METADATA_MAX_JSON_BYTES = 4000;

// MICROGATE-07: tipos de evento da timeline. Só entram os que têm caminho
// real de emissão no backend; nenhum evento fictício é criado.
const EVENT_TYPES = new Set([
  "RELEASE_REQUESTED",
  "RELEASE_SCHEDULED",
  "RELEASE_VALIDATION_STARTED",
  "RELEASE_DISPATCHED",
  "RELEASE_RUNNING",
  "RELEASE_SUCCEEDED",
  "RELEASE_FAILED",
  "RELEASE_BLOCKED",
  "RELEASE_CANCELED",
  "RELEASE_REQUEUED",
]);

// Quem disparou a transição de estado.
const EVENT_SOURCES = new Set(["api", "executor", "github_reconcile"]);

// createRelease é o único ponto que grava o estado inicial (sem status_from).
const CREATE_STATUS_TO_EVENT_TYPE = new Map([
  ["REQUESTED", "RELEASE_REQUESTED"],
  ["SCHEDULED", "RELEASE_SCHEDULED"],
]);

// transitionRelease só recebe os estados abaixo. SCHEDULED aqui é sempre um
// requeue (VALIDATING -> SCHEDULED); a criação inicial passa por createRelease.
const TRANSITION_STATUS_TO_EVENT_TYPE = new Map([
  ["SCHEDULED", "RELEASE_REQUEUED"],
  ["VALIDATING", "RELEASE_VALIDATION_STARTED"],
  ["DISPATCHED", "RELEASE_DISPATCHED"],
  ["RUNNING", "RELEASE_RUNNING"],
  ["SUCCEEDED", "RELEASE_SUCCEEDED"],
  ["FAILED", "RELEASE_FAILED"],
  ["BLOCKED", "RELEASE_BLOCKED"],
  ["CANCELED", "RELEASE_CANCELED"],
]);

const TERMINAL_STATUSES = ["SUCCEEDED", "FAILED", "BLOCKED", "CANCELED"];

export const ACTIVE_RELEASE_STATUSES = [
  "REQUESTED",
  "SCHEDULED",
  "WAITING",
  "VALIDATING",
  "DISPATCHED",
  "RUNNING",
];

export const CANCELABLE_RELEASE_STATUSES = ["REQUESTED", "SCHEDULED", "WAITING"];

export const DEFAULT_HISTORY_LIMIT = 20;
export const MAX_HISTORY_LIMIT = 50;

const supabaseUrl = () => process.env.SUPABASE_URL || "";
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const viteSupabaseUrl = () => process.env.VITE_SUPABASE_URL || "";

const nowIso = () => new Date().toISOString();

const clean = (value, max = 200) => (value == null ? null : String(value).trim().slice(0, max) || null);

const orNull = (value) => value || null;

const REGISTRY_UNAVAILABLE = "RELEASE_REGISTRY_UNAVAILABLE";

// ───────────── chave de serviço e diagnóstico ─────────────

const PROJECT_REF_RE = /^([a-z0-9-]{1,63})\.supabase\.co$/i;

// Só o project-ref do host Supabase (ex.: "zzixvyspwszewhxzusot"); nunca a
// URL completa.
function extractProjectRef(url) {
  if (typeof url !== "string" || !url) return null;
  try {
    const match = new URL(url.trim()).hostname.match(PROJECT_REF_RE);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

const SECRET_KEY_PREFIX = "sb_secret_";
const JWT_SHAPE_RE = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

// Payload do JWT (segunda parte, base64url), ou null se não decodificar.
function decodeJwtPayload(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

// Classifica a service key sem nunca registrar o conteúdo dela:
//   "secret"  chave moderna sb_secret_... (só apikey)
//   "legacy"  JWT legado com role=service_role (apikey + Bearer)
//   "invalid" qualquer outro formato ou role diferente (fail closed)
export function classifyServiceKey(key) {
  if (typeof key !== "string" || !key) return { kind: "invalid" };
  if (key.startsWith(SECRET_KEY_PREFIX)) return { kind: "secret", key };
  if (JWT_SHAPE_RE.test(key) && decodeJwtPayload(key)?.role === "service_role") {
    return { kind: "legacy", key };
  }
  return { kind: "invalid" };
}

// Cabeçalhos de autenticação server-side a partir da service key. Devolve null
// (fail closed) se a chave não for reconhecida como service_role: nesse caso
// nenhuma chamada REST deve ser feita.
export function buildServiceRoleHeaders({ json = false, prefer } = {}) {
  const { kind, key } = classifyServiceKey(serviceKey());
  if (kind === "invalid") return null;

  const headers = { apikey: key, Accept: "application/json" };
  if (kind === "legacy") headers.authorization = `Bearer ${key}`;
  if (json) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  return headers;
}

// Campos de diagnóstico comuns a qualquer estágio. Nunca incluem a chave, parte
// dela, JWT, headers nem a URL completa do Supabase.
function baseDiagnosticFields() {
  const url = supabaseUrl();
  const key = serviceKey();
  return {
    supabaseUrlConfigured: Boolean(url),
    serviceKeyConfigured: Boolean(key),
    serviceKeyKind: key ? classifyServiceKey(key).kind : "missing",
    supabaseProjectRef: extractProjectRef(url),
    viteSupabaseProjectRef: extractProjectRef(viteSupabaseUrl()),
  };
}

function buildDiagnostic(stage, {
  requestAttempted,
  httpStatus = null,
  postgrestCode = null,
  networkError = null,
} = {}) {
  return {
    stage,
    requestAttempted,
    httpStatus,
    postgrestCode,
    networkError,
    ...baseDiagnosticFields(),
  };
}

// Diagnóstico do estágio em que a chamada falhou, já sanitizado: nunca traz
// message/details/hint, corpo bruto, URL completa, headers nem credenciais.
const diagnosticFromResult = (result) =>
  result?.diagnostic || buildDiagnostic(null, { requestAttempted: false });

const registryUnavailable = (result) =>
  ({ ok: false, error: REGISTRY_UNAVAILABLE, diagnostic: diagnosticFromResult(result) });

const POSTGREST_CODE_RE = /^[A-Za-z0-9_-]{1,20}$/;

function sanitizePostgrestCode(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return POSTGREST_CODE_RE.test(trimmed) ? trimmed : null;
}

// ───────────── valores e linhas ─────────────

export function isReleaseUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

export function clampHistoryLimit(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_HISTORY_LIMIT;
  return Math.min(MAX_HISTORY_LIMIT, Math.floor(parsed));
}

// Mensagem de erro curta e sem credenciais (Bearer, sk_live_ e JWTs).
export function sanitizeErrorMessage(value) {
  const text = clean(value, ERROR_MESSAGE_MAX);
  if (!text) return null;
  return text
    .replace(/Bearer\s+\S+/gi, "[redacted]")
    .replace(/sk_live_\S+/gi, "[redacted]")
    .replace(/eyJ[A-Za-z0-9_-]{10,}/g, "[redacted]");
}

// Projeção pública de uma linha do registro.
export function toPublicRelease(row) {
  if (!row) return null;
  const migrations = Array.isArray(row.migrations_applied) ? row.migrations_applied : [];
  return {
    releaseId: row.id,
    mode: row.mode,
    status: row.status,
    baseSha: row.base_sha,
    targetSha: row.target_sha,
    scheduledAt: orNull(row.scheduled_at),
    workflowRunId: orNull(row.workflow_run_id),
    githubRunId: row.github_run_id ?? null,
    githubRunUrl: orNull(row.github_run_url),
    vercelDeploymentId: orNull(row.vercel_deployment_id),
    vercelDeploymentUrl: orNull(row.vercel_deployment_url),
    requestedBy: {
      userId: orNull(row.requested_by_user_id),
      email: orNull(row.requested_by_email),
    },
    createdAt: orNull(row.created_at),
    updatedAt: orNull(row.updated_at),
    dispatchedAt: orNull(row.dispatched_at),
    completedAt: orNull(row.completed_at),
    canceledAt: orNull(row.canceled_at),
    resultCode: orNull(row.result_code),
    errorMessage: sanitizeErrorMessage(row.error_message),
    migrationsApplied: migrations.map((m) => ({
      file: m.file,
      appliedAt: orNull(m.appliedAt),
      rolledBackAt: orNull(m.rolledBackAt),
    })),
  };
}

// Metadata da timeline: só objeto plano serializável e abaixo do teto de
// tamanho. Nunca lança, para não derrubar a transição real de estado.
function sanitizeEventMetadata(metadata) {
  if (metadata == null || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  let serialized;
  try {
    serialized = JSON.stringify(metadata);
  } catch {
    return null;
  }
  if (!serialized || serialized.length > EVENT_METADATA_MAX_JSON_BYTES) return null;
  return JSON.parse(serialized);
}

// ───────────── chamada REST ─────────────

async function parseJson(response) {
  const raw = await response.text().catch(() => "");
  if (!raw) return { body: null, raw: "" };
  try {
    return { body: JSON.parse(raw), raw };
  } catch {
    return { body: null, raw };
  }
}

// PostgREST devolve lista (return=representation) ou objeto; pega a primeira linha.
function firstRow(body) {
  if (Array.isArray(body)) return body[0] || null;
  return body && typeof body === "object" ? body : null;
}

function isUniqueConflict(status, body) {
  if (status === 409) return true;
  return (body?.code || body?.error) === "23505";
}

// Falha antes de qualquer chamada, com o estágio no diagnóstico.
const restFailure = (stage, details) =>
  ({ ok: false, error: REGISTRY_UNAVAILABLE, diagnostic: buildDiagnostic(stage, details) });

async function restRequest(query, { method = "GET", body, prefer, table = TABLE } = {}) {
  if (!supabaseUrl()) return restFailure("SUPABASE_URL_MISSING", { requestAttempted: false });

  const headers = buildServiceRoleHeaders({ json: body !== undefined, prefer });
  if (!headers) return restFailure("SERVICE_KEY_INVALID", { requestAttempted: false });

  try {
    const response = await fetch(`${supabaseUrl()}/rest/v1/${table}${query}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const parsed = await parseJson(response);
    return {
      ok: response.ok,
      status: response.status,
      body: parsed.body,
      raw: parsed.raw,
      diagnostic: buildDiagnostic("POSTGREST_RESPONSE", {
        requestAttempted: true,
        httpStatus: response.status,
        postgrestCode: sanitizePostgrestCode(parsed.body?.code),
      }),
    };
  } catch {
    return restFailure("FETCH_NETWORK_ERROR", { requestAttempted: true, networkError: true });
  }
}

// ───────────── timeline de eventos ─────────────

// MICROGATE-07: grava um evento append-only na timeline (app_release_events).
// Nunca lança: falhar aqui não pode derrubar a transição real de estado em
// app_release_runs. Só createRelease, transitionRelease e
// claimReleaseForValidation chamam, pois são os únicos pontos que mudam o
// estado de uma release.
export async function appendReleaseEvent({
  releaseId,
  eventType,
  statusFrom = null,
  statusTo = null,
  actorUserId = null,
  actorEmail = null,
  source,
  message = null,
  metadata = null,
} = {}) {
  if (!isReleaseUuid(releaseId) || !EVENT_TYPES.has(eventType) || !EVENT_SOURCES.has(source)) {
    return { ok: false, error: "RELEASE_EVENT_INVALID_INPUT" };
  }

  const result = await restRequest("", {
    method: "POST",
    prefer: "return=minimal",
    table: EVENTS_TABLE,
    body: {
      id: crypto.randomUUID(),
      release_id: releaseId,
      event_type: eventType,
      status_from: clean(statusFrom, 40),
      status_to: clean(statusTo, 40),
      actor_user_id: isReleaseUuid(actorUserId) ? actorUserId : null,
      actor_email: clean(actorEmail, 160)?.toLowerCase() || null,
      source,
      message: sanitizeErrorMessage(message),
      metadata: sanitizeEventMetadata(metadata),
    },
  });
  if (!result.ok) {
    return { ok: false, error: "RELEASE_EVENT_WRITE_FAILED", diagnostic: diagnosticFromResult(result) };
  }
  return { ok: true };
}

// ───────────── criação e leitura ─────────────

export async function createRelease(input) {
  const result = await restRequest("", {
    method: "POST",
    prefer: "return=representation",
    body: {
      id: input.id,
      mode: input.mode,
      status: input.status || "REQUESTED",
      base_sha: input.baseSha,
      target_sha: input.targetSha,
      scheduled_at: orNull(input.scheduledAt),
      workflow_run_id: orNull(input.workflowRunId),
      github_run_id: input.githubRunId ?? null,
      github_run_url: orNull(input.githubRunUrl),
      vercel_deployment_id: orNull(input.vercelDeploymentId),
      vercel_deployment_url: orNull(input.vercelDeploymentUrl),
      requested_by_user_id: orNull(input.requestedByUserId),
      requested_by_email: orNull(input.requestedByEmail),
      result_code: orNull(input.resultCode),
      error_message: sanitizeErrorMessage(input.errorMessage),
    },
  });

  // Segunda release ativa viola o índice único: conflito, não erro de rede.
  if (isUniqueConflict(result.status, result.body)) {
    return { ok: false, conflict: true, error: "RELEASE_ALREADY_IN_PROGRESS" };
  }
  if (!result.ok) return registryUnavailable(result);

  const row = firstRow(result.body);
  if (!row?.id) return registryUnavailable(result);

  const eventType = CREATE_STATUS_TO_EVENT_TYPE.get(row.status);
  if (eventType) {
    await appendReleaseEvent({
      releaseId: row.id,
      eventType,
      statusFrom: null,
      statusTo: row.status,
      actorUserId: orNull(row.requested_by_user_id),
      actorEmail: orNull(row.requested_by_email),
      source: "api",
    });
  }
  return { ok: true, row };
}

export async function getRelease(id) {
  if (!isReleaseUuid(id)) return { ok: false, error: "RELEASE_NOT_FOUND" };

  const result = await restRequest(`?id=eq.${encodeURIComponent(id)}&select=*&limit=1`);
  if (!result.ok) return registryUnavailable(result);

  const row = firstRow(result.body);
  return row ? { ok: true, row } : { ok: false, error: "RELEASE_NOT_FOUND" };
}

export async function listReleases({ limit = DEFAULT_HISTORY_LIMIT } = {}) {
  const safeLimit = clampHistoryLimit(limit);
  const result = await restRequest(`?select=*&order=created_at.desc&limit=${safeLimit}`);
  if (!result.ok || !Array.isArray(result.body)) return registryUnavailable(result);
  return { ok: true, rows: result.body, limit: safeLimit };
}

// Release em andamento, se houver. Aqui a falha NÃO leva diagnóstico
// (comportamento de sempre; quem chama só decide entre 503 e prosseguir).
export async function findActiveRelease() {
  const result = await restRequest(
    `?status=in.(${ACTIVE_RELEASE_STATUSES.join(",")})&select=*&order=created_at.desc&limit=1`,
  );
  if (!result.ok) return { ok: false, error: REGISTRY_UNAVAILABLE };
  return { ok: true, row: firstRow(result.body) };
}

// ───────────── atualização e transição ─────────────

// PATCH com filtro opcional de status de origem. Sem linha afetada (status
// já mudou) devolve unchanged/RELEASE_STATUS_CONFLICT.
export async function updateRelease(id, patch, { fromStatuses } = {}) {
  if (!isReleaseUuid(id)) return { ok: false, error: "RELEASE_NOT_FOUND" };

  const filters = [`id=eq.${encodeURIComponent(id)}`];
  if (Array.isArray(fromStatuses) && fromStatuses.length > 0) {
    filters.push(`status=in.(${fromStatuses.join(",")})`);
  }

  const body = { ...patch, updated_at: patch.updated_at || nowIso() };
  if (Object.prototype.hasOwnProperty.call(body, "error_message")) {
    body.error_message = sanitizeErrorMessage(body.error_message);
  }

  const result = await restRequest(`?${filters.join("&")}`, {
    method: "PATCH",
    prefer: "return=representation",
    body,
  });
  if (!result.ok) return registryUnavailable(result);

  const row = firstRow(result.body);
  return row ? { ok: true, row } : { ok: false, unchanged: true, error: "RELEASE_STATUS_CONFLICT" };
}

// Move a release para `status` (a partir de `fromStatuses`), carimbando
// dispatched_at/canceled_at/completed_at quando cabe. Se `event` vier e a
// transição realmente aconteceu, grava o evento na timeline; um retry
// idempotente que não casa fromStatuses não gera evento duplicado.
export async function transitionRelease(id, {
  fromStatuses,
  status,
  resultCode = null,
  errorMessage = null,
  extra = {},
  event = null,
} = {}) {
  const patch = {
    status,
    result_code: resultCode,
    error_message: errorMessage,
    ...extra,
  };
  if (status === "DISPATCHED" && !patch.dispatched_at) patch.dispatched_at = nowIso();
  if (status === "CANCELED" && !patch.canceled_at) patch.canceled_at = nowIso();
  if (TERMINAL_STATUSES.includes(status) && !patch.completed_at) patch.completed_at = nowIso();

  const result = await updateRelease(id, patch, { fromStatuses });

  const eventType = result.ok && event ? TRANSITION_STATUS_TO_EVENT_TYPE.get(status) : undefined;
  if (eventType) {
    await appendReleaseEvent({
      releaseId: id,
      eventType,
      statusFrom: event.statusFrom ?? null,
      statusTo: status,
      actorUserId: event.actorUserId ?? null,
      actorEmail: event.actorEmail ?? null,
      source: event.source,
      message: event.message ?? null,
      metadata: event.metadata ?? null,
    });
  }
  return result;
}

// ───────────── candidatos do scheduler (RELEASE-AUTO-06B) ─────────────
// Scheduler nativo: Supabase HML Cron → /api/releases-executor. Usa só colunas
// que já existem em app_release_runs (mode, status, scheduled_at, updated_at).

// Primeira linha de uma consulta de candidato do executor (no máximo uma
// release por chamada).
async function findScheduledCandidate(query) {
  const result = await restRequest(query);
  if (!result.ok) return registryUnavailable(result);
  return { ok: true, row: firstRow(result.body) };
}

// Release SCHEDULED cujo scheduled_at já venceu (<= agora); a mais antiga
// primeiro.
export async function findDueScheduledRelease(agoraIso) {
  return findScheduledCandidate(
    `?mode=eq.scheduled&status=eq.SCHEDULED&scheduled_at=lte.${encodeURIComponent(agoraIso)}&select=*&order=scheduled_at.asc&limit=1`,
  );
}

// Release VALIDATING parada há mais que o timeout de recuperação (claim
// perdido por execução interrompida). Deixa o executor retomar com
// idempotent=true em vez de a release ficar presa para sempre.
export async function findStaleValidatingRelease(staleBeforeIso) {
  return findScheduledCandidate(
    `?mode=eq.scheduled&status=eq.VALIDATING&updated_at=lte.${encodeURIComponent(staleBeforeIso)}&select=*&order=updated_at.asc&limit=1`,
  );
}

// Claim atômico (CAS) de um candidato lido por findDueScheduledRelease ou
// findStaleValidatingRelease: o PATCH só vale se id+status+updated_at ainda
// forem os lidos. Se outro executor já pegou a linha, updated_at mudou e
// nenhuma linha é afetada: claimLost (fail closed, sem chamar o GitHub).
// Serve para SCHEDULED -> VALIDATING e para renovar um VALIDATING parado.
export async function claimReleaseForValidation(release) {
  if (!release || !isReleaseUuid(release.id) || !release.status || !release.updated_at) {
    return { ok: false, error: "RELEASE_NOT_FOUND" };
  }

  const filters = [
    `id=eq.${encodeURIComponent(release.id)}`,
    `status=eq.${encodeURIComponent(release.status)}`,
    `updated_at=eq.${encodeURIComponent(release.updated_at)}`,
  ];
  const result = await restRequest(`?${filters.join("&")}`, {
    method: "PATCH",
    prefer: "return=representation",
    body: { status: "VALIDATING", updated_at: nowIso() },
  });
  if (!result.ok) return registryUnavailable(result);

  const row = firstRow(result.body);
  if (!row) return { ok: false, claimLost: true, error: "CLAIM_LOST" };

  // Renovar um claim VALIDATING parado é o mesmo ciclo de validação
  // continuando: só gera evento quando a release ainda não estava VALIDATING.
  if (release.status !== "VALIDATING") {
    await appendReleaseEvent({
      releaseId: row.id,
      eventType: "RELEASE_VALIDATION_STARTED",
      statusFrom: release.status,
      statusTo: "VALIDATING",
      source: "executor",
    });
  }
  return { ok: true, row };
}
