// ════════════════════════════════════════════════════════════
//  Vercel Serverless Function: /api/releases  (RELEASE-AUTO-04)
//  Control plane de releases Homologação → Production.
//
//  Preflight (GET GitHub, GITHUB_READ_TOKEN) permanece habilitado.
//  Promote dispara workflow_dispatch do GitHub Actions; NÃO atualiza
//  main a partir desta function (sem PATCH refs / push / Contents API).
//  Schedule (RELEASE-AUTO-06B) apenas revalida o preflight e cria o
//  registro app_release_runs diretamente como mode=scheduled,
//  status=SCHEDULED — nenhuma chamada externa além do preflight GitHub
//  read-only. O claim/dispatch real acontece em /api/releases-executor,
//  disparado pelo Supabase Cron (HML). Cancel continua disponível apenas
//  para encerrar localmente releases scheduled/requested pendentes do
//  registry — não invoca nenhum serviço externo. Database automation
//  continua blocked. Protegido: Bearer + Super Admin — mesma condição de
//  api/ambientes.js.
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

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

const baseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const ALLOWED_METHODS = "OPTIONS, POST";
const PROMOTION_CONFIRMATION = "PROMOVER";
const SCHEDULE_CONFIRMATION = "AGENDAR";
const CANCEL_CONFIRMATION = "CANCELAR";

function operatorFromUser(user) {
  const email = clean(user?.email, 160)?.toLowerCase() || null;
  const userId = isReleaseUuid(user?.id) ? user.id : null;
  return { userId, email };
}

function databasePayload() {
  return DATABASE_STATUS;
}

function generatedAt() {
  return new Date().toISOString();
}

// Diagnóstico sanitizado do estágio server-side (stage, requestAttempted,
// supabaseUrlConfigured, serviceKeyConfigured, serviceKeyKind,
// supabaseProjectRef, viteSupabaseProjectRef, httpStatus, postgrestCode,
// networkError) já calculado em server/release-store.js; nunca contém
// message/details/hint/raw body/URL completa/headers/credenciais.
function registryDiagnosticPayload(result) {
  return result?.diagnostic || {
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
  };
}

// Reaplica a MESMA condição de autorização de api/ambientes.js
// (e api/landing-analytics.js / isSuperAdmin): super_admin === true, OU (sem loja própria + ids_acesso
// contendo "admin"). Nenhuma flag do frontend é confiável.
async function checkAuth(req) {
  const auth = req.headers.authorization || req.headers.Authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return { status: 401, error: "Token ausente." };
  if (!serviceKey() || !baseUrl()) return { status: 500, error: "Configuração do servidor indisponível." };

  let user;
  try {
    const userResponse = await fetch(`${baseUrl()}/auth/v1/user`, {
      headers: { apikey: serviceKey(), authorization: `Bearer ${token}` },
    });
    if (!userResponse.ok) return { status: 401, error: "Token inválido." };
    user = await userResponse.json();
  } catch {
    return { status: 500, error: "Erro interno ao validar sessão." };
  }

  const operator = operatorFromUser(user);
  if (!operator.email) return { status: 401, error: "Token inválido." };
  // No ilike, "_" e "%" são curingas: sem o escape, um e-mail parecido casaria com o de outra pessoa.
  let rows;
  try {
    const response = await fetch(
      `${baseUrl()}/rest/v1/tab_usuarios?email=ilike.${encodeURIComponent(operator.email.replace(/[\\%_*]/g, "\\$&"))}&select=ativo,super_admin,loja_id,ids_acesso&limit=1`,
      { headers: { apikey: serviceKey(), authorization: `Bearer ${serviceKey()}` } },
    );
    if (!response.ok) return { status: 500, error: "Erro interno ao validar operador." };
    rows = await response.json();
  } catch {
    return { status: 500, error: "Erro interno ao validar operador." };
  }

  const profile = rows?.[0];
  if (!profile || profile.ativo === false) return { status: 403, error: "Acesso restrito ao Super Admin." };
  const authorized = profile.super_admin === true
    || (profile.loja_id == null && Array.isArray(profile.ids_acesso) && profile.ids_acesso.includes("admin"));
  if (!authorized) return { status: 403, error: "Acesso restrito ao Super Admin." };
  return { status: 200, operator };
}

function parseBody(req) {
  const raw = req.body;
  if (raw == null || raw === "") return { ok: true, body: {} };
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { ok: false };
      }
      return { ok: true, body: parsed };
    } catch {
      return { ok: false };
    }
  }
  if (typeof raw === "object" && !Array.isArray(raw)) return { ok: true, body: raw };
  return { ok: false };
}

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

async function markReleaseFailure(releaseId, { status = "FAILED", resultCode, errorMessage, extra } = {}) {
  await transitionRelease(releaseId, {
    fromStatuses: ["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"],
    status,
    resultCode,
    errorMessage,
    ...(extra ? { extra } : {}),
  });
}

function promoteErrorStatus(error) {
  if (error === "RELEASE_NOT_READY") return 409;
  if (error === "GITHUB_RELEASE_UNAVAILABLE") return 503;
  if (error === "RELEASE_STATUS_UNAVAILABLE") return 503;
  if (error === "RELEASE_ALREADY_IN_PROGRESS") return 409;
  return 502;
}

function promoteFailureState(error) {
  if (error === "RELEASE_ALREADY_IN_PROGRESS" || error === "RELEASE_NOT_READY") {
    return { status: "BLOCKED", resultCode: error };
  }
  return { status: "FAILED", resultCode: error || "WORKFLOW_DISPATCH_FAILED" };
}

async function handlePromote(reqBody, res, operator) {
  if (reqBody.confirmation !== PROMOTION_CONFIRMATION) {
    return json(res, 409, {
      ok: false,
      error: "PROMOTION_CONFIRMATION_REQUIRED",
      action: "promote",
    });
  }

  const requestedTargetSha = clean(reqBody.targetSha, 64);
  if (!SHA_RE.test(requestedTargetSha || "")) {
    return json(res, 409, {
      ok: false,
      error: "TARGET_SHA_REQUIRED",
      action: "promote",
    });
  }

  const preflight = await runPreflight(requestedTargetSha);
  if (!isReleaseReady(preflight, requestedTargetSha)) {
    return json(res, 409, notReadyPayload(preflight, "promote"));
  }

  // Migrations: resolve o SQL (e o rollback) de cada uma ANTES de mexer em
  // qualquer coisa — bloqueia cedo se alguma não tiver um bloco
  // "-- Rollback:" parseável, ou se o GitHub não responder.
  const migrationsResolucao = await resolverMigrationsParaAutomacao(preflight.migrations, preflight.targetSha);
  if (!migrationsResolucao.ok) {
    return json(res, 409, {
      ok: false,
      error: migrationsResolucao.error,
      action: "promote",
      file: migrationsResolucao.file || null,
      detail: migrationsResolucao.detail || null,
    });
  }

  // Ensaio geral no PROD (migration 294): todas as pendentes + rollbacks numa
  // transação sempre desfeita. Falhou → nada foi mudado e a tela mostra o motivo.
  const simulacao = await simularMigrationsDaRelease(migrationsResolucao.migrations);
  if (!simulacao.ok) {
    return json(res, 409, {
      ok: false,
      error: simulacao.error === "SIMULACAO_FALHOU" ? "SIMULACAO_FALHOU" : (simulacao.error || "SIMULACAO_FALHOU"),
      action: "promote",
      file: simulacao.file || null,
      fase: simulacao.fase || null,
      detail: simulacao.detail || null,
    });
  }

  // Ninguém pode estar usando a produção no momento da atualização.
  const prod = await checarProducao();
  if (!prod.ok) {
    return json(res, 503, { ok: false, error: prod.error || "PROD_CHECK_UNAVAILABLE", action: "promote" });
  }
  if (prod.online > 0) {
    return json(res, 409, { ok: false, error: "USERS_ONLINE", action: "promote", online: prod.online });
  }

  // Liga o aviso "Sistema em atualização" no PROD (RELEASE-AUTO-08) —
  // cobre a janela entre esta checagem e o deploy terminar de verdade,
  // pra ninguém logar ou usar o site bem no meio da troca. Camada extra
  // de UX, não a garantia de segurança principal (essa é o checarProducao
  // acima); se falhar, não trava a publicação — só fica sem o aviso.
  await ligarManutencaoProd();

  // Se uma atualização anterior ficou presa em REQUESTED por ter sido
  // interrompida no meio (conexão, reinício do servidor etc.), destrava
  // sozinha antes de tentar criar esta — nunca deixa um incidente velho
  // bloquear uma tentativa nova para sempre.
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
    // Outra publicação está em andamento: o aviso de manutenção é dela, não desligar.
    return json(res, 409, {
      ok: false,
      error: "RELEASE_ALREADY_IN_PROGRESS",
      action: "promote",
    });
  }
  if (!created.ok) {
    await desligarManutencaoProd();
    return json(res, 503, {
      ok: false,
      error: "RELEASE_REGISTRY_UNAVAILABLE",
      action: "promote",
      registryDiagnostic: registryDiagnosticPayload(created),
    });
  }

  // Aplica as migrations em PROD (RELEASE-AUTO-07) — transacional por
  // arquivo; se uma falhar no meio, as já aplicadas nesta tentativa são
  // revertidas sozinhas antes de devolver o erro. Sem SQL pendente, não
  // chama o PROD à toa.
  let migrationsAplicadas = [];
  if (migrationsResolucao.migrations.length > 0) {
    const aplicacao = await aplicarMigrationsDaRelease(migrationsResolucao.migrations);
    if (!aplicacao.ok) {
      await transitionRelease(releaseId, {
        fromStatuses: ["REQUESTED"],
        status: "BLOCKED",
        resultCode: aplicacao.error,
        errorMessage: aplicacao.rollbackOk === false
          ? `Migration ${aplicacao.file} falhou e não foi possível reverter tudo no PROD — confira manualmente.`
          : `Migration ${aplicacao.file} falhou; as já aplicadas nesta tentativa foram revertidas no PROD.`,
        extra: { migrations_applied: aplicacao.migrationsApplied },
      });
      await desligarManutencaoProd();
      return json(res, 409, {
        ok: false,
        error: aplicacao.error,
        action: "promote",
        file: aplicacao.file,
        detail: aplicacao.detail || null,
        rollbackOk: aplicacao.rollbackOk,
      });
    }
    migrationsAplicadas = aplicacao.migrationsApplied;
    await updateRelease(releaseId, { migrations_applied: migrationsAplicadas }, { fromStatuses: ["REQUESTED"] });
  }

  const result = await executeReleaseCandidate({ requestedTargetSha, releaseId });
  if (!result.ok) {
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
    return json(res, httpStatus, {
      ok: false,
      error: result.error || "WORKFLOW_DISPATCH_FAILED",
      action: "promote",
    });
  }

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

// RELEASE-AUTO-06B: schedule cria a release DIRETAMENTE como
// mode=scheduled/status=SCHEDULED — não existe mais um passo
// REQUESTED -> workflow start. O claim atômico e o dispatch idempotente
// do GitHub acontecem depois, em /api/releases-executor (chamado pelo
// Supabase Cron), nunca aqui. Nenhuma chamada externa além do preflight
// GitHub read-only.
async function handleSchedule(reqBody, res, operator) {
  if (reqBody.confirmation !== SCHEDULE_CONFIRMATION) {
    return json(res, 409, {
      ok: false,
      error: "SCHEDULE_CONFIRMATION_REQUIRED",
      action: "schedule",
    });
  }

  const requestedTargetSha = clean(reqBody.targetSha, 64);
  if (!SHA_RE.test(requestedTargetSha || "")) {
    return json(res, 409, {
      ok: false,
      error: "TARGET_SHA_REQUIRED",
      action: "schedule",
    });
  }

  const scheduled = parseScheduledAt(reqBody.scheduledAt);
  if (!scheduled.ok) {
    return json(res, 409, {
      ok: false,
      error: "INVALID_SCHEDULE_TIME",
      action: "schedule",
    });
  }

  const preflight = await runPreflight(requestedTargetSha);
  if (!isReleaseReady(preflight, requestedTargetSha)) {
    return json(res, 409, notReadyPayload(preflight, "schedule"));
  }

  // O executor agendado só publica o código, não roda migrations no PROD.
  if ((preflight.migrations || []).some((m) => m.escopo !== "hml")) {
    return json(res, 409, { ok: false, error: "SCHEDULE_WITH_MIGRATIONS", action: "schedule" });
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
  if (created.conflict) {
    return json(res, 409, {
      ok: false,
      error: "RELEASE_ALREADY_IN_PROGRESS",
      action: "schedule",
    });
  }
  if (!created.ok) {
    return json(res, 503, {
      ok: false,
      error: "RELEASE_REGISTRY_UNAVAILABLE",
      action: "schedule",
      registryDiagnostic: registryDiagnosticPayload(created),
    });
  }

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

async function handleCancel(reqBody, res) {
  if (reqBody.confirmation !== CANCEL_CONFIRMATION) {
    return json(res, 409, {
      ok: false,
      error: "CANCEL_CONFIRMATION_REQUIRED",
      action: "cancel",
    });
  }

  const releaseId = clean(reqBody.releaseId, 80);
  if (!isReleaseUuid(releaseId)) {
    return json(res, 404, {
      ok: false,
      error: "RELEASE_NOT_FOUND",
      action: "cancel",
    });
  }

  const loaded = await getRelease(releaseId);
  if (!loaded.ok || !loaded.row) {
    return json(res, 404, {
      ok: false,
      error: "RELEASE_NOT_FOUND",
      action: "cancel",
    });
  }

  if (loaded.row.status === "CANCELED") {
    return json(res, 200, {
      ok: true,
      action: "cancel",
      status: "CANCELED",
      releaseId,
      release: toPublicRelease(loaded.row),
      database: databasePayload(),
      generatedAt: generatedAt(),
    });
  }

  if (
    loaded.row.mode !== "scheduled"
    || !CANCELABLE_RELEASE_STATUSES.includes(loaded.row.status)
  ) {
    return json(res, 409, {
      ok: false,
      error: "RELEASE_NOT_CANCELABLE",
      action: "cancel",
      status: loaded.row.status,
    });
  }

  // RELEASE-AUTO-06A: cancelamento é somente local — não existe mais
  // nenhum orquestrador externo para notificar (apps/release-orchestrator
  // foi removido). Não há execução remota a "inventar": a transição de
  // status abaixo é o único efeito real do cancelamento.
  const updated = await transitionRelease(releaseId, {
    fromStatuses: CANCELABLE_RELEASE_STATUSES,
    status: "CANCELED",
    resultCode: "CANCELED_BY_OPERATOR",
  });
  if (!updated.ok) {
    return json(res, 409, {
      ok: false,
      error: "RELEASE_NOT_CANCELABLE",
      action: "cancel",
    });
  }

  return json(res, 200, {
    ok: true,
    action: "cancel",
    status: "CANCELED",
    releaseId,
    release: toPublicRelease(updated.row),
    database: databasePayload(),
    generatedAt: generatedAt(),
  });
}

async function handleHistory(reqBody, res) {
  const limit = clampHistoryLimit(reqBody.limit);
  const listed = await listReleases({ limit });
  if (!listed.ok) {
    return json(res, 503, {
      ok: false,
      error: "RELEASE_REGISTRY_UNAVAILABLE",
      action: "history",
      registryDiagnostic: registryDiagnosticPayload(listed),
    });
  }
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

  if (releaseId && !isReleaseUuid(releaseId)) {
    return json(res, 404, {
      ok: false,
      error: "RELEASE_NOT_FOUND",
      action: "status",
    });
  }

  // Autodestrava uma release presa em REQUESTED por interrupção ANTES de
  // ler o estado — assim a tela some do "em andamento" sozinha em até um
  // ciclo de polling, sem precisar o operador tentar publicar de novo.
  await destravarReleaseInterrompida();

  let release = null;
  if (releaseId) {
    const loaded = await getRelease(releaseId);
    if (!loaded.ok || !loaded.row) {
      return json(res, 404, {
        ok: false,
        error: "RELEASE_NOT_FOUND",
        action: "status",
      });
    }
    const reconciled = await reconcileReleaseGithub(loaded.row);
    release = reconciled.row || loaded.row;
  }

  const active = await findActiveRelease();
  if (!active.ok) {
    return json(res, 503, {
      ok: false,
      error: "RELEASE_REGISTRY_UNAVAILABLE",
      action: "status",
    });
  }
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

// Script de uma migration no SHA de homologacao (para rodar manualmente no PROD).
async function handleMigrationSql(reqBody, res) {
  const file = clean(reqBody.file, 120);
  const sha = clean(reqBody.targetSha, 64);
  const lido = await lerMigrationNoSha(file, sha);
  if (!lido.ok) {
    const status = lido.error === "MIGRATION_INVALIDA" ? 400 : lido.error === "MIGRATION_NAO_ENCONTRADA" ? 404 : 503;
    return json(res, status, { ok: false, error: lido.error, action: "migration_sql" });
  }
  return json(res, 200, { ok: true, action: "migration_sql", file: lido.file, targetSha: lido.sha, sql: lido.sql });
}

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

  const action = clean(parsed.body.action, 40);
  const requestedTargetSha = clean(parsed.body.targetSha, 64);

  if (action === "cancel") {
    return handleCancel(parsed.body, res);
  }

  if (action === "history") {
    return handleHistory(parsed.body, res);
  }

  if (action === "status") {
    return handleStatus(parsed.body, res);
  }

  if (action === "schedule") {
    return handleSchedule(parsed.body, res, auth.operator);
  }

  if (action === "promote") {
    return handlePromote(parsed.body, res, auth.operator);
  }

  if (action === "migration_sql") {
    return handleMigrationSql(parsed.body, res);
  }

  if (action !== "preflight") {
    return json(res, 400, { error: "action_invalida" });
  }

  const payload = await runPreflight(requestedTargetSha);
  const prod = await checarProducao();
  const prodCheck = prod.ok
    ? { ok: true, online: prod.online, emManutencao: prod.emManutencao, checkedAt: prod.checkedAt }
    : { ok: false, error: prod.error || "PROD_CHECK_UNAVAILABLE" };
  return json(res, 200, { ...payload, prodCheck });
}
