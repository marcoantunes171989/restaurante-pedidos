// ════════════════════════════════════════════════════════════
//  Função serverless /api/maintenance (Microgate 08-B2-A + B15-A2).
//
//  GET            leitura pública, sem Bearer: só a projeção mínima da view
//                 public.vw_app_maintenance_public (migration 140).
//  GET ?scope=admin        estado administrativo completo. Bearer + Super Admin
//                 (401 sem sessão válida, 403 sem super admin).
//  GET ?scope=db-readiness snapshot de readiness do banco (PDB-I1C1).
//                 Só Super Admin, só leitura.
//  GET ?scope=db-plans | db-plan   leitura do ciclo de vida do plano de
//                 banco (PDB-I1C2).
//  POST           Bearer + Super Admin. action "start" | "notice" chamam as
//                 RPCs das migrations 153/156; action "db-plan-*" cria,
//                 valida, aprova, agenda ou cancela o plano (sem executar
//                 migration, backup ou manutenção).
//
//  O ator (id/e-mail) sempre vem da sessão autenticada e o target_sha da
//  release real no servidor; nunca do corpo da requisição.
// ════════════════════════════════════════════════════════════

import { SHA_RE, clean } from "../server/release-core.js";
import { findActiveRelease, getRelease, isReleaseUuid } from "../server/release-store.js";
import { failClosedSnapshot } from "../server/db-release-readiness.js";
import { evaluateDbReleaseReadiness } from "../server/db-release-readiness-store.js";
import {
  noticeMaintenanceOrchestration,
  readMaintenanceAdminState,
  readMaintenanceState,
  startMaintenanceOrchestration,
} from "../server/maintenance-store.js";
import {
  approveDbReleasePlan,
  cancelDbReleasePlan,
  createDbReleasePlan,
  getDbReleasePlan,
  listDbReleasePlans,
  scheduleDbReleasePlan,
  validateDbReleasePlan,
} from "../server/db-release-plan.js";

const ALLOWED_METHODS = "GET, POST, OPTIONS";

const baseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

// ───────────── erros das RPCs ─────────────

// Código do erro da RPC (o "details" do raise exception) → status HTTP.
// Código desconhecido cai em 500 (fail-closed).
const RPC_ERROR_STATUS = {
  STATE_CONFLICT: 409,
  VERSION_CONFLICT: 409,
  NOT_FOUND: 404,
  TARGET_MISMATCH: 409,
  ACTIVE_RELEASE_CONFLICT: 409,
  INVALID_TRANSITION: 409,
};

const statusForRpcError = (code) => RPC_ERROR_STATUS[code] || 500;

// Responde a falha de uma RPC de orquestração.
function respondRpcFailure(res, result, action) {
  const code = result.code || "MAINTENANCE_ORCHESTRATION_FAILED";
  return json(res, statusForRpcError(code), { ok: false, error: code, action });
}

// ───────────── sessão e autorização ─────────────

function operatorFromUser(user) {
  const email = clean(user?.email, 160)?.toLowerCase() || null;
  const userId = isReleaseUuid(user?.id) ? user.id : null;
  return { userId, email };
}

// Busca o usuário dono do token no Auth do Supabase. Devolve { user } ou
// { failure } com o status/erro já definidos.
async function loadSessionUser(token) {
  try {
    const response = await fetch(`${baseUrl()}/auth/v1/user`, {
      headers: { apikey: serviceKey(), authorization: `Bearer ${token}` },
    });
    if (!response.ok) return { failure: { status: 401, error: "Token inválido." } };
    return { user: await response.json() };
  } catch {
    return { failure: { status: 500, error: "Erro interno ao validar sessão." } };
  }
}

// Busca o perfil do operador em tab_usuarios pelo e-mail. No ilike, "_" e "%"
// são curingas: sem o escape, um e-mail parecido casaria com o de outra pessoa.
async function loadOperatorProfile(email) {
  const filtro = encodeURIComponent(email.replace(/[\\%_*]/g, "\\$&"));
  try {
    const response = await fetch(
      `${baseUrl()}/rest/v1/tab_usuarios?email=ilike.${filtro}&select=ativo,super_admin,loja_id,ids_acesso&limit=1`,
      { headers: { apikey: serviceKey(), authorization: `Bearer ${serviceKey()}` } },
    );
    if (!response.ok) return { failure: { status: 500, error: "Erro interno ao validar operador." } };
    const rows = await response.json();
    return { profile: rows?.[0] };
  } catch {
    return { failure: { status: 500, error: "Erro interno ao validar operador." } };
  }
}

// Super Admin = super_admin === true, ou conta sem loja própria cujo
// ids_acesso contém "admin". Mesma regra de api/releases.js e
// api/ambientes.js; nenhuma flag do frontend é confiável.
const isSuperAdminProfile = (profile) =>
  profile.super_admin === true
  || (profile.loja_id == null && Array.isArray(profile.ids_acesso) && profile.ids_acesso.includes("admin"));

// Resolve a requisição em { status: 200, operator } ou { status, error }.
async function checkAuth(req) {
  const header = req.headers.authorization || req.headers.Authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return { status: 401, error: "Token ausente." };
  if (!serviceKey() || !baseUrl()) return { status: 500, error: "Configuração do servidor indisponível." };

  const session = await loadSessionUser(token);
  if (session.failure) return session.failure;

  const operator = operatorFromUser(session.user);
  if (!operator.email) return { status: 401, error: "Token inválido." };

  const found = await loadOperatorProfile(operator.email);
  if (found.failure) return found.failure;

  const { profile } = found;
  if (!profile || profile.ativo === false || !isSuperAdminProfile(profile)) {
    return { status: 403, error: "Acesso restrito ao Super Admin." };
  }
  return { status: 200, operator };
}

// Autentica como Super Admin; se falhar, já responde e devolve null.
async function requireSuperAdmin(req, res) {
  const auth = await checkAuth(req);
  if (auth.status === 200) return auth;
  json(res, auth.status, { error: auth.error });
  return null;
}

// ───────────── corpo da requisição ─────────────

// Aceita corpo vazio ({}), JSON em string ou objeto já parseado; qualquer
// outra coisa (array, escalar, JSON inválido) é rejeitada.
function parseBody(req) {
  const raw = req.body;
  if (raw == null || raw === "") return { ok: true, body: {} };

  let body = raw;
  if (typeof raw === "string") {
    try {
      body = JSON.parse(raw);
    } catch {
      return { ok: false };
    }
  }
  const isPlainObject = body != null && typeof body === "object" && !Array.isArray(body);
  return isPlainObject ? { ok: true, body } : { ok: false };
}

// Contexto montado no servidor, sem dado cru do browser.
const orchestrationMetadata = () => ({ source: "maintenance-admin-ui" });

const operatorActor = (operator) => ({
  userId: operator?.userId || null,
  email: operator?.email || null,
});

// ───────────── GET ─────────────

async function handlePublicGet(res) {
  const result = await readMaintenanceState();
  // Só o código sanitizado sai daqui: nada de corpo do PostgREST, hint,
  // stack, URL, credencial ou SQL.
  if (!result.ok) return json(res, 503, { ok: false, error: result.error });

  return json(res, 200, { ok: true, state: result.state, generatedAt: new Date().toISOString() });
}

async function handleAdminGet(req, res) {
  if (!(await requireSuperAdmin(req, res))) return;

  const result = await readMaintenanceAdminState();
  if (!result.ok) return json(res, 503, { ok: false, error: result.error });

  return json(res, 200, { ok: true, state: result.state, generatedAt: new Date().toISOString() });
}

async function handleDbReadinessGet(req, res) {
  if (!(await requireSuperAdmin(req, res))) return;

  const shaInformado = clean(req.query?.releaseSha, 64);
  const releaseSha = SHA_RE.test(shaInformado || "") ? shaInformado : null;

  const planIdInformado = clean(req.query?.planId, 80);
  if (planIdInformado && !isReleaseUuid(planIdInformado)) {
    return json(res, 400, { ok: false, error: "PLAN_ID_INVALID", action: "db-readiness" });
  }
  const planId = planIdInformado || null;

  const agendado = clean(req.query?.scheduled, 8)?.toLowerCase();
  const scheduled = agendado === "1" || agendado === "true";

  let readiness;
  try {
    readiness = await evaluateDbReleaseReadiness({ releaseSha, planId, scheduled });
  } catch {
    readiness = failClosedSnapshot({ releaseSha, planId, scheduled });
  }

  return json(res, 200, {
    ok: true,
    action: "db-readiness",
    readiness,
    generatedAt: readiness?.evaluatedAt || new Date().toISOString(),
  });
}

// ───────────── plano de banco (GET e POST) ─────────────

// Campos que o browser nunca pode mandar: o plano é montado no servidor.
const PLAN_FORBIDDEN_FIELDS = Object.freeze([
  "sql",
  "migrationSql",
  "statement",
  "statements",
  "migrations",
  "filename",
  "gitBlob",
  "sha256",
  "bytes",
  "classification",
  "backupId",
  "executor",
  "serviceRole",
  "supabaseUrl",
  "environmentUrl",
]);

function hasForbiddenPlanPayload(body) {
  if (!body || typeof body !== "object") return false;
  return PLAN_FORBIDDEN_FIELDS.some((campo) => Object.prototype.hasOwnProperty.call(body, campo));
}

// Converte o resultado do store do plano na resposta HTTP.
function planJson(res, result, action) {
  if (!result?.ok) {
    return json(res, result?.status ? result.status : 500, {
      ok: false,
      error: result?.error || "PLAN_STORE_UNAVAILABLE",
      action,
    });
  }

  const payload = { ok: true, action, generatedAt: new Date().toISOString() };
  if (result.plan) {
    payload.plan = result.plan;
    payload.alreadyApplied = result.alreadyApplied === true;
  }
  if (result.plans) payload.plans = result.plans;
  return json(res, 200, payload);
}

async function handleDbPlansGet(req, res) {
  if (!(await requireSuperAdmin(req, res))) return;
  return planJson(res, await listDbReleasePlans(), "db-plans");
}

async function handleDbPlanGet(req, res) {
  if (!(await requireSuperAdmin(req, res))) return;

  const id = clean(req.query?.id, 80);
  if (!isReleaseUuid(id)) {
    return json(res, 400, { ok: false, error: "PLAN_ID_INVALID", action: "db-plan" });
  }
  return planJson(res, await getDbReleasePlan(id), "db-plan");
}

// action do POST → função do store e entrada montada a partir do corpo.
const PLAN_ACTIONS = new Map([
  ["db-plan-create", {
    run: createDbReleasePlan,
    input: (body) => ({
      targetReleaseSha: clean(body.targetReleaseSha, 64),
      baseSha: clean(body.baseSha, 64),
      environment: clean(body.environment, 8),
    }),
  }],
  ["db-plan-validate", {
    run: validateDbReleasePlan,
    input: (body) => ({ id: clean(body.id, 80) }),
  }],
  ["db-plan-approve", {
    run: approveDbReleasePlan,
    input: (body) => ({ id: clean(body.id, 80), confirmation: clean(body.confirmation, 40) }),
  }],
  ["db-plan-schedule", {
    run: scheduleDbReleasePlan,
    input: (body) => ({
      id: clean(body.id, 80),
      confirmation: clean(body.confirmation, 40),
      scheduledAt: typeof body.scheduledAt === "string" ? body.scheduledAt : null,
    }),
  }],
  ["db-plan-cancel", {
    run: cancelDbReleasePlan,
    input: (body) => ({ id: clean(body.id, 80), confirmation: clean(body.confirmation, 40) }),
  }],
]);

// Devolve null quando a action não é de plano, para o POST seguir adiante.
async function handleDbPlanPost(body, res, operator) {
  if (hasForbiddenPlanPayload(body)) {
    return json(res, 400, { ok: false, error: "CLIENT_MIGRATION_PAYLOAD_FORBIDDEN", action: body?.action || null });
  }

  const action = clean(body.action, 40);
  const handler = PLAN_ACTIONS.get(action);
  if (!handler) return null;

  const result = await handler.run(handler.input(body), { actor: operatorActor(operator) });
  return planJson(res, result, action);
}

// ───────────── POST: start e notice ─────────────

// START: a tela nunca digita release_id/target_sha. O releaseId é o da
// release ativa já selecionada e o target_sha vem sempre da release real.
async function handleStart(body, res, operator) {
  const releaseId = clean(body.releaseId, 80);
  if (!isReleaseUuid(releaseId)) {
    return json(res, 400, { ok: false, error: "RELEASE_ID_INVALIDO", action: "start" });
  }
  const reason = clean(body.reason, 300);

  const loaded = await getRelease(releaseId);
  if (!loaded.ok || !loaded.row) {
    return json(res, 404, { ok: false, error: "NOT_FOUND", action: "start" });
  }

  const active = await findActiveRelease();
  if (!active.ok) {
    return json(res, 503, { ok: false, error: "MAINTENANCE_ORCHESTRATION_FAILED", action: "start" });
  }
  // Só a release ativa pode iniciar manutenção.
  if (!active.row || active.row.id !== loaded.row.id) {
    return json(res, 404, { ok: false, error: "NOT_FOUND", action: "start" });
  }

  const result = await startMaintenanceOrchestration({
    releaseId: active.row.id,
    targetSha: active.row.target_sha,
    actorUserId: operator?.userId || null,
    actorEmail: operator?.email || null,
    reason,
    metadata: orchestrationMetadata(),
  });
  if (!result.ok) return respondRpcFailure(res, result, "start");

  return json(res, 200, { ok: true, action: "start", generatedAt: new Date().toISOString() });
}

// NOTICE: expectedVersion vem do último estado administrativo carregado pela
// tela; a RPC faz o CAS de verdade.
async function handleNotice(body, res, operator) {
  const expectedVersion = Number(body.expectedVersion);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
    return json(res, 400, { ok: false, error: "EXPECTED_VERSION_INVALIDO", action: "notice" });
  }

  const messagePublic = clean(body.messagePublic, 500);
  if (!messagePublic) {
    return json(res, 400, { ok: false, error: "MESSAGE_PUBLIC_OBRIGATORIO", action: "notice" });
  }

  const reason = clean(body.reason, 300);

  let scheduledFor = null;
  if (body.scheduledFor != null && body.scheduledFor !== "") {
    const data = new Date(body.scheduledFor);
    if (Number.isNaN(data.getTime())) {
      return json(res, 400, { ok: false, error: "SCHEDULED_FOR_INVALIDO", action: "notice" });
    }
    scheduledFor = data.toISOString();
  }

  const result = await noticeMaintenanceOrchestration({
    expectedVersion,
    actorUserId: operator?.userId || null,
    actorEmail: operator?.email || null,
    reason,
    messagePublic,
    scheduledFor,
    metadata: orchestrationMetadata(),
  });
  if (!result.ok) return respondRpcFailure(res, result, "notice");

  return json(res, 200, { ok: true, action: "notice", generatedAt: new Date().toISOString() });
}

async function handlePost(req, res) {
  const auth = await requireSuperAdmin(req, res);
  if (!auth) return;

  const parsed = parseBody(req);
  if (!parsed.ok) return json(res, 400, { error: "body_invalido" });

  const action = clean(parsed.body.action, 40);
  if (action === "start") return handleStart(parsed.body, res, auth.operator);
  if (action === "notice") return handleNotice(parsed.body, res, auth.operator);

  const planResult = await handleDbPlanPost(parsed.body, res, auth.operator);
  if (planResult !== null) return planResult;
  return json(res, 400, { error: "action_invalida" });
}

// ───────────── handler ─────────────

const GET_SCOPES = {
  admin: handleAdminGet,
  "db-readiness": handleDbReadinessGet,
  "db-plans": handleDbPlansGet,
  "db-plan": handleDbPlanGet,
};

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Allow", ALLOWED_METHODS);
    return res.end();
  }

  if (req.method === "GET") {
    const scope = clean(req.query?.scope, 20);
    const handleScope = Object.hasOwn(GET_SCOPES, scope) ? GET_SCOPES[scope] : null;
    return handleScope ? handleScope(req, res) : handlePublicGet(res);
  }

  if (req.method === "POST") return handlePost(req, res);

  res.setHeader("Allow", ALLOWED_METHODS);
  return json(res, 405, { error: "method_not_allowed" });
}
