// ════════════════════════════════════════════════════════════
//  Função serverless /api/releases (RELEASE-AUTO-04).
//  Plano de controle das releases Homologação → Produção. Só POST, com
//  Bearer + Super Admin (mesma condição de api/ambientes.js).
//
//  Ações:
//   preflight     compara HML x PROD no GitHub (somente leitura).
//   promote       valida, ensaia e aplica as migrations no PROD, liga o aviso
//                 de manutenção e dispara o workflow_dispatch do GitHub
//                 Actions. Esta função NÃO atualiza a main (sem PATCH em refs,
//                 push nem Contents API).
//   schedule      (RELEASE-AUTO-06B) revalida o preflight e grava a release já
//                 como mode=scheduled/status=SCHEDULED. O claim e o dispatch
//                 reais ficam em /api/releases-executor, chamado pelo Supabase
//                 Cron (HML).
//   cancel        encerra só no registro uma release agendada pendente; não
//                 chama serviço externo.
//   history, status, migration_sql   leituras do registro e do GitHub.
//
//  A automação de banco segue bloqueada (DATABASE_STATUS).
// ════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import {
  DATABASE_STATUS,
  DISPLAY_TIMEZONE,
  SHA_RE,
  aplicarMigrationsDaRelease,
  clean,
  destravarReleaseInterrompida,
  executeReleaseCandidate,
  isReleaseReady,
  lerMigrationNoSha,
  parseScheduledAt,
  reconcileReleaseGithub,
  resolverMigrationsParaAutomacao,
  reverterMigrationsAplicadas,
  runPreflight,
  simularMigrationsDaRelease,
} from "../server/release-core.js";
import {
  CANCELABLE_RELEASE_STATUSES,
  clampHistoryLimit,
  createRelease,
  findActiveRelease,
  getRelease,
  isReleaseUuid,
  listReleases,
  toPublicRelease,
  transitionRelease,
  updateRelease,
} from "../server/release-store.js";
import { checarProducao } from "../server/release-prod-check.js";
import { desligarManutencaoProd, ligarManutencaoProd } from "../server/release-prod-manutencao.js";

const ALLOWED_METHODS = "OPTIONS, POST";
const PROMOTION_CONFIRMATION = "PROMOVER";
const SCHEDULE_CONFIRMATION = "AGENDAR";
const CANCEL_CONFIRMATION = "CANCELAR";

const baseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const generatedAt = () => new Date().toISOString();
const databasePayload = () => DATABASE_STATUS;

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

// Resposta de erro padrão { ok: false, error, action, ...extras }.
const reject = (res, status, error, action, extras = {}) =>
  json(res, status, { ok: false, error, action, ...extras });

// ───────────── sessão e autorização ─────────────

function operatorFromUser(user) {
  const email = clean(user?.email, 160)?.toLowerCase() || null;
  const userId = isReleaseUuid(user?.id) ? user.id : null;
  return { userId, email };
}

// Busca o usuário dono do token no Auth do Supabase. Devolve { user } ou
// { failure } com status/erro já definidos.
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
// ids_acesso contém "admin" (mesma regra de api/ambientes.js). Nenhuma flag do
// frontend é confiável.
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

// ───────────── peças comuns das respostas ─────────────

// Diagnóstico sanitizado do estágio do registro, já calculado em
// server/release-store.js (nunca traz message/details/hint, corpo bruto, URL
// completa, headers nem credenciais).
const EMPTY_REGISTRY_DIAGNOSTIC = () => ({
  stage: null,
  requestAttempted: false,
  httpStatus: null,
  postgrestCode: null,
  networkError: null,
  supabaseUrlConfigured: false,
  serviceKeyConfigured: false,
  serviceKeyKind: "missing",
  supabaseProjectRef: null,
  viteSupabaseProjectRef: null,
});

const registryDiagnosticPayload = (result) => result?.diagnostic || EMPTY_REGISTRY_DIAGNOSTIC();

function notReadyPayload(preflight, action = "promote") {
  return {
    ok: false,
    error: "RELEASE_NOT_READY",
    action,
    releaseReady: false,
    source: preflight.source,
    destination: preflight.destination,
    compare: preflight.compare,
    targetSha: preflight.targetSha,
    requestedTargetSha: preflight.requestedTargetSha,
    commits: preflight.commits,
    filesChanged: preflight.filesChanged,
    blockers: preflight.blockers,
    database: databasePayload(),
    generatedAt: preflight.generatedAt || generatedAt(),
  };
}

// Registro indisponível: 503 com o diagnóstico do estágio que falhou.
const registryUnavailable = (res, action, result) =>
  reject(res, 503, "RELEASE_REGISTRY_UNAVAILABLE", action, {
    registryDiagnostic: registryDiagnosticPayload(result),
  });

// Confere a confirmação digitada e o SHA pedido (comum a promote e schedule).
// Se algo faltar, já responde 409 e devolve null; senão devolve o SHA limpo.
function readConfirmedTarget(reqBody, res, { confirmation, confirmationError, action }) {
  if (reqBody.confirmation !== confirmation) {
    reject(res, 409, confirmationError, action);
    return null;
  }
  const requestedTargetSha = clean(reqBody.targetSha, 64);
  if (!SHA_RE.test(requestedTargetSha || "")) {
    reject(res, 409, "TARGET_SHA_REQUIRED", action);
    return null;
  }
  return requestedTargetSha;
}

// ───────────── promote ─────────────

const FAILABLE_STATUSES = ["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"];

async function markReleaseFailure(releaseId, { status = "FAILED", resultCode, errorMessage, extra } = {}) {
  await transitionRelease(releaseId, {
    fromStatuses: [...FAILABLE_STATUSES],
    status,
    resultCode,
    errorMessage,
    ...(extra ? { extra } : {}),
  });
}

const PROMOTE_ERROR_HTTP_STATUS = new Map([
  ["RELEASE_NOT_READY", 409],
  ["GITHUB_RELEASE_UNAVAILABLE", 503],
  ["RELEASE_STATUS_UNAVAILABLE", 503],
  ["RELEASE_ALREADY_IN_PROGRESS", 409],
]);

const promoteErrorStatus = (error) => PROMOTE_ERROR_HTTP_STATUS.get(error) ?? 502;

// Como a release fica no registro quando o disparo falha.
function promoteFailureState(error) {
  if (error === "RELEASE_ALREADY_IN_PROGRESS" || error === "RELEASE_NOT_READY") {
    return { status: "BLOCKED", resultCode: error };
  }
  return { status: "FAILED", resultCode: error || "WORKFLOW_DISPATCH_FAILED" };
}

// Aplica as migrations no PROD (RELEASE-AUTO-07), transacional por arquivo.
// Se uma falhar, as já aplicadas nesta tentativa são revertidas antes de
// devolver o erro. Devolve { blocked: true } (resposta já enviada) quando a
// promoção deve parar aqui, ou { applied } com as migrations aplicadas.
async function applyMigrationsOrBlock(res, releaseId, migrations) {
  const aplicacao = await aplicarMigrationsDaRelease(migrations);
  if (!aplicacao.ok) {
    const reverteuTudo = aplicacao.rollbackOk !== false;
    await transitionRelease(releaseId, {
      fromStatuses: ["REQUESTED"],
      status: "BLOCKED",
      resultCode: aplicacao.error,
      errorMessage: reverteuTudo
        ? `Migration ${aplicacao.file} falhou; as já aplicadas nesta tentativa foram revertidas no PROD.`
        : `Migration ${aplicacao.file} falhou e não foi possível reverter tudo no PROD — confira manualmente.`,
      extra: { migrations_applied: aplicacao.migrationsApplied },
    });
    await desligarManutencaoProd();
    json(res, 409, {
      ok: false,
      error: aplicacao.error,
      action: "promote",
      file: aplicacao.file,
      detail: aplicacao.detail || null,
      rollbackOk: aplicacao.rollbackOk,
    });
    return { blocked: true };
  }

  await updateRelease(releaseId, { migrations_applied: aplicacao.migrationsApplied }, { fromStatuses: ["REQUESTED"] });
  return { applied: aplicacao.migrationsApplied };
}

// O disparo do workflow falhou: desfaz as migrations desta tentativa (se
// houver), marca a release, desliga o aviso e responde.
async function failPromotion(res, releaseId, result, migrationsAplicadas) {
  const failure = promoteFailureState(result.error);
  if (migrationsAplicadas.length > 0) {
    const reversao = await reverterMigrationsAplicadas(migrationsAplicadas);
    failure.resultCode = reversao.ok ? "WORKFLOW_FAILED_DB_ROLLED_BACK" : "WORKFLOW_FAILED_DB_ROLLBACK_FAILED";
    failure.errorMessage = reversao.ok
      ? "O disparo da publicação falhou; as migrations aplicadas foram revertidas no PROD."
      : "O disparo da publicação falhou e não foi possível reverter todas as migrations no PROD — confira manualmente.";
    failure.extra = { migrations_applied: reversao.migrationsApplied };
  }
  await markReleaseFailure(releaseId, failure);
  await desligarManutencaoProd();

  const httpStatus = promoteErrorStatus(result.error);
  if (result.error === "RELEASE_NOT_READY") {
    return json(res, httpStatus, notReadyPayload(result.preflight, "promote"));
  }
  return reject(res, httpStatus, result.error || "WORKFLOW_DISPATCH_FAILED", "promote");
}

async function handlePromote(reqBody, res, operator) {
  const requestedTargetSha = readConfirmedTarget(reqBody, res, {
    confirmation: PROMOTION_CONFIRMATION,
    confirmationError: "PROMOTION_CONFIRMATION_REQUIRED",
    action: "promote",
  });
  if (!requestedTargetSha) return;

  const preflight = await runPreflight(requestedTargetSha);
  if (!isReleaseReady(preflight, requestedTargetSha)) {
    return json(res, 409, notReadyPayload(preflight, "promote"));
  }

  // Resolve o SQL (e o rollback) de cada migration ANTES de mexer em qualquer
  // coisa: bloqueia cedo se faltar o bloco "-- Rollback:" ou se o GitHub não
  // responder.
  const resolucao = await resolverMigrationsParaAutomacao(preflight.migrations, preflight.targetSha);
  if (!resolucao.ok) {
    return reject(res, 409, resolucao.error, "promote", {
      file: resolucao.file || null,
      detail: resolucao.detail || null,
    });
  }

  // Ensaio geral no PROD (migration 294): todas as pendentes + rollbacks numa
  // transação sempre desfeita. Se falhar, nada mudou e a tela mostra o motivo.
  const simulacao = await simularMigrationsDaRelease(resolucao.migrations);
  if (!simulacao.ok) {
    return reject(res, 409, simulacao.error || "SIMULACAO_FALHOU", "promote", {
      file: simulacao.file || null,
      fase: simulacao.fase || null,
      detail: simulacao.detail || null,
    });
  }

  // Ninguém pode estar usando a produção durante a atualização.
  const prod = await checarProducao();
  if (!prod.ok) return reject(res, 503, prod.error || "PROD_CHECK_UNAVAILABLE", "promote");
  if (prod.online > 0) return reject(res, 409, "USERS_ONLINE", "promote", { online: prod.online });

  // Liga o aviso "Sistema em atualização" no PROD (RELEASE-AUTO-08): cobre a
  // janela entre a checagem acima e o fim do deploy. É camada extra de UX (a
  // garantia principal é o checarProducao); se falhar, a publicação segue sem
  // o aviso.
  await ligarManutencaoProd();

  // Uma atualização anterior interrompida (conexão, reinício) pode ter ficado
  // presa em REQUESTED; destrava antes de criar esta, para um incidente velho
  // nunca bloquear a tentativa nova.
  await destravarReleaseInterrompida();

  const releaseId = crypto.randomUUID();
  const created = await createRelease({
    id: releaseId,
    mode: "immediate",
    status: "REQUESTED",
    baseSha: preflight.destination.sha,
    targetSha: preflight.source.sha,
    requestedByUserId: operator?.userId || null,
    requestedByEmail: operator?.email || null,
  });
  if (created.conflict) {
    // Outra publicação está em andamento: o aviso de manutenção é dela.
    return reject(res, 409, "RELEASE_ALREADY_IN_PROGRESS", "promote");
  }
  if (!created.ok) {
    await desligarManutencaoProd();
    return registryUnavailable(res, "promote", created);
  }

  // Sem SQL pendente, não chama o PROD à toa.
  let migrationsAplicadas = [];
  if (resolucao.migrations.length > 0) {
    const aplicacao = await applyMigrationsOrBlock(res, releaseId, resolucao.migrations);
    if (aplicacao.blocked) return;
    migrationsAplicadas = aplicacao.applied;
  }

  const result = await executeReleaseCandidate({ requestedTargetSha, releaseId });
  if (!result.ok) return failPromotion(res, releaseId, result, migrationsAplicadas);

  await transitionRelease(releaseId, {
    fromStatuses: ["REQUESTED"],
    status: "DISPATCHED",
    extra: {
      github_run_id: result.githubRunId ?? null,
      github_run_url: result.githubRunUrl || null,
    },
  });

  return json(res, 202, {
    ok: true,
    action: "promote",
    status: "DISPATCHED",
    releaseId,
    baseSha: result.baseSha,
    targetSha: result.targetSha,
    workflow: result.workflow,
    database: databasePayload(),
    generatedAt: generatedAt(),
  });
}

// ───────────── schedule ─────────────

// RELEASE-AUTO-06B: grava a release direto como mode=scheduled/SCHEDULED. O
// claim atômico e o dispatch idempotente do GitHub ficam em
// /api/releases-executor (Supabase Cron). Aqui só há o preflight read-only.
async function handleSchedule(reqBody, res, operator) {
  const requestedTargetSha = readConfirmedTarget(reqBody, res, {
    confirmation: SCHEDULE_CONFIRMATION,
    confirmationError: "SCHEDULE_CONFIRMATION_REQUIRED",
    action: "schedule",
  });
  if (!requestedTargetSha) return;

  const scheduled = parseScheduledAt(reqBody.scheduledAt);
  if (!scheduled.ok) return reject(res, 409, "INVALID_SCHEDULE_TIME", "schedule");

  const preflight = await runPreflight(requestedTargetSha);
  if (!isReleaseReady(preflight, requestedTargetSha)) {
    return json(res, 409, notReadyPayload(preflight, "schedule"));
  }

  // O executor agendado só publica o código, não roda migrations no PROD.
  if ((preflight.migrations || []).some((m) => m.escopo !== "hml")) {
    return reject(res, 409, "SCHEDULE_WITH_MIGRATIONS", "schedule");
  }

  const baseSha = preflight.destination.sha;
  const targetSha = preflight.source.sha;
  const releaseId = crypto.randomUUID();

  const created = await createRelease({
    id: releaseId,
    mode: "scheduled",
    status: "SCHEDULED",
    baseSha,
    targetSha,
    scheduledAt: scheduled.utc,
    requestedByUserId: operator?.userId || null,
    requestedByEmail: operator?.email || null,
  });
  if (created.conflict) return reject(res, 409, "RELEASE_ALREADY_IN_PROGRESS", "schedule");
  if (!created.ok) return registryUnavailable(res, "schedule", created);

  return json(res, 202, {
    ok: true,
    action: "schedule",
    status: "SCHEDULED",
    releaseId,
    baseSha,
    targetSha,
    scheduledAtUtc: scheduled.utc,
    displayTimezone: DISPLAY_TIMEZONE,
    database: databasePayload(),
    generatedAt: generatedAt(),
  });
}

// ───────────── cancel ─────────────

// Resposta de release cancelada (a já cancelada e a recém-cancelada).
const canceledResponse = (res, releaseId, row) =>
  json(res, 200, {
    ok: true,
    action: "cancel",
    status: "CANCELED",
    releaseId,
    release: toPublicRelease(row),
    database: databasePayload(),
    generatedAt: generatedAt(),
  });

// Cancelamento é só local: a transição de status é o único efeito real (não
// existe mais orquestrador externo a notificar — RELEASE-AUTO-06A).
async function handleCancel(reqBody, res) {
  if (reqBody.confirmation !== CANCEL_CONFIRMATION) {
    return reject(res, 409, "CANCEL_CONFIRMATION_REQUIRED", "cancel");
  }

  const releaseId = clean(reqBody.releaseId, 80);
  if (!isReleaseUuid(releaseId)) return reject(res, 404, "RELEASE_NOT_FOUND", "cancel");

  const loaded = await getRelease(releaseId);
  if (!loaded.ok || !loaded.row) return reject(res, 404, "RELEASE_NOT_FOUND", "cancel");

  const { row } = loaded;
  if (row.status === "CANCELED") return canceledResponse(res, releaseId, row);

  if (row.mode !== "scheduled" || !CANCELABLE_RELEASE_STATUSES.includes(row.status)) {
    return reject(res, 409, "RELEASE_NOT_CANCELABLE", "cancel", { status: row.status });
  }

  const updated = await transitionRelease(releaseId, {
    fromStatuses: CANCELABLE_RELEASE_STATUSES,
    status: "CANCELED",
    resultCode: "CANCELED_BY_OPERATOR",
  });
  if (!updated.ok) return reject(res, 409, "RELEASE_NOT_CANCELABLE", "cancel");

  return canceledResponse(res, releaseId, updated.row);
}

// ───────────── history, status e migration_sql ─────────────

async function handleHistory(reqBody, res) {
  const limit = clampHistoryLimit(reqBody.limit);
  const listed = await listReleases({ limit });
  if (!listed.ok) return registryUnavailable(res, "history", listed);

  return json(res, 200, {
    ok: true,
    action: "history",
    limit: listed.limit,
    items: listed.rows.map(toPublicRelease),
    database: databasePayload(),
    generatedAt: generatedAt(),
  });
}

async function handleStatus(reqBody, res) {
  const releaseId = clean(reqBody.releaseId, 80);
  if (releaseId && !isReleaseUuid(releaseId)) return reject(res, 404, "RELEASE_NOT_FOUND", "status");

  // Destrava antes de ler uma release presa em REQUESTED por interrupção:
  // assim ela some do "em andamento" no próximo ciclo de polling, sem o
  // operador precisar tentar publicar de novo.
  await destravarReleaseInterrompida();

  let release = null;
  if (releaseId) {
    const loaded = await getRelease(releaseId);
    if (!loaded.ok || !loaded.row) return reject(res, 404, "RELEASE_NOT_FOUND", "status");
    const reconciled = await reconcileReleaseGithub(loaded.row);
    release = reconciled.row || loaded.row;
  }

  const active = await findActiveRelease();
  if (!active.ok) return reject(res, 503, "RELEASE_REGISTRY_UNAVAILABLE", "status");
  const activeRelease = toPublicRelease(active.row);

  if (!releaseId) {
    return json(res, 200, {
      ok: true,
      action: "status",
      activeRelease,
      database: databasePayload(),
      generatedAt: generatedAt(),
    });
  }

  return json(res, 200, {
    ok: true,
    action: "status",
    releaseId,
    status: release.status,
    release: toPublicRelease(release),
    activeRelease,
    database: databasePayload(),
    generatedAt: generatedAt(),
  });
}

const MIGRATION_SQL_ERROR_STATUS = new Map([
  ["MIGRATION_INVALIDA", 400],
  ["MIGRATION_NAO_ENCONTRADA", 404],
]);

// Script de uma migration no SHA de homologação (para rodar à mão no PROD).
async function handleMigrationSql(reqBody, res) {
  const file = clean(reqBody.file, 120);
  const sha = clean(reqBody.targetSha, 64);
  const lido = await lerMigrationNoSha(file, sha);
  if (!lido.ok) {
    return reject(res, MIGRATION_SQL_ERROR_STATUS.get(lido.error) ?? 503, lido.error, "migration_sql");
  }
  return json(res, 200, { ok: true, action: "migration_sql", file: lido.file, targetSha: lido.sha, sql: lido.sql });
}

// ───────────── preflight ─────────────

async function handlePreflight(reqBody, res) {
  const payload = await runPreflight(clean(reqBody.targetSha, 64));
  const prod = await checarProducao();
  const prodCheck = prod.ok
    ? { ok: true, online: prod.online, emManutencao: prod.emManutencao, checkedAt: prod.checkedAt }
    : { ok: false, error: prod.error || "PROD_CHECK_UNAVAILABLE" };
  return json(res, 200, { ...payload, prodCheck });
}

// ───────────── handler ─────────────

// action → tratador (corpo, res, operador); os que não precisam do operador
// simplesmente o ignoram.
const ACTIONS = new Map([
  ["cancel", handleCancel],
  ["history", handleHistory],
  ["status", handleStatus],
  ["schedule", handleSchedule],
  ["promote", handlePromote],
  ["migration_sql", handleMigrationSql],
  ["preflight", handlePreflight],
]);

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Allow", ALLOWED_METHODS);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    res.setHeader("Access-Control-Allow-Methods", ALLOWED_METHODS);
    return res.end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", ALLOWED_METHODS);
    return json(res, 405, { error: "method_not_allowed" });
  }

  const auth = await checkAuth(req);
  if (auth.status !== 200) return json(res, auth.status, { error: auth.error });

  const parsed = parseBody(req);
  if (!parsed.ok) return json(res, 400, { error: "body_invalido" });

  const run = ACTIONS.get(clean(parsed.body.action, 40));
  if (!run) return json(res, 400, { error: "action_invalida" });
  return run(parsed.body, res, auth.operator);
}
