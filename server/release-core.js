// ════════════════════════════════════════════════════════════
//  Núcleo server-side das releases Homologação → Produção.
//  Usado pelo preflight, pela promoção imediata e pelo executor agendado.
//  Nenhum segredo sai daqui para o frontend.
// ════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import { findActiveRelease, transitionRelease, updateRelease } from "./release-store.js";
import {
  aplicarMigrationProd,
  escopoDaMigration,
  parseRollbackSql,
  prepararSqlParaAutomacao,
  reverterMigrationProd,
  simularMigrationsProd,
} from "./release-prod-migrate.js";
import { problemasParaExecutorProd } from "./migration-sql-prod.js";
import { desligarManutencaoProd } from "./release-prod-manutencao.js";

export const DATABASE_STATUS = {
  automation: "blocked",
  reason: "PROD_MIGRATION_BASELINE_UNTRUSTED",
};

export const PRODUCTION_WORKFLOW = "vercel-production-deploy.yml";
export const WORKFLOW_CONFIRMATION = "DEPLOY-PROD";
export const DISPLAY_TIMEZONE = "America/Sao_Paulo";
export const MIN_SCHEDULE_LEAD_MS = 5 * 60_000;
export const SHA_RE = /^[0-9a-f]{40}$/;

const GITHUB_OWNER = "marcoantunes171989";
const GITHUB_REPO = "restaurante-pedidos";
export const GITHUB_BASE_BRANCH = "main";
export const GITHUB_HEAD_BRANCH = "homologacao";
const GITHUB_API_URL = "https://api.github.com";
const GITHUB_TIMEOUT_MS = 7000;
const GITHUB_ITEM_LIMIT = 100;
const ACTIVE_RUN_STATUSES = new Set(["queued", "in_progress", "waiting"]);
const ISO_WITH_TIMEZONE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

const REPO_PATH = `/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
const WORKFLOW_PATH = `${REPO_PATH}/actions/workflows/${PRODUCTION_WORKFLOW}`;

const githubReadToken = () => process.env.GITHUB_READ_TOKEN || "";
const githubReleaseToken = () => process.env.GITHUB_RELEASE_TOKEN || "";

// Texto aparado e limitado a `max` caracteres; vazio ou ausente vira null.
export const clean = (v, max = 200) => (v == null ? null : String(v).trim().slice(0, max) || null);

// ───────────── chamadas ao GitHub ─────────────

// Lê o corpo da resposta como JSON. parseError marca texto ilegível ou JSON
// inválido; corpo vazio dá body null sem erro.
async function readGithubBody(response) {
  let rawText = "";
  let parseError = false;
  try {
    rawText = await response.text();
  } catch {
    parseError = true;
  }

  let body = null;
  if (rawText) {
    try {
      body = JSON.parse(rawText);
    } catch {
      parseError = true;
    }
  }
  return { body, parseError };
}

// Chamada à API do GitHub com timeout. Nunca lança: falhas voltam como
// { ok: false, status: 0, timeout } ou { ..., networkError }.
async function githubRequest(path, { token, method = "GET", body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS);
  try {
    const hasBody = body !== undefined;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "PedidoPrime-Releases/1.0",
    };
    if (hasBody) headers["Content-Type"] = "application/json";

    const response = await fetch(`${GITHUB_API_URL}${path}`, {
      method,
      signal: controller.signal,
      headers,
      body: hasBody ? JSON.stringify(body) : undefined,
    });
    const lido = await readGithubBody(response);
    return { ok: response.ok, status: response.status, body: lido.body, parseError: lido.parseError };
  } catch (err) {
    if (err?.name === "AbortError") return { ok: false, status: 0, timeout: true };
    return { ok: false, status: 0, networkError: true };
  } finally {
    clearTimeout(timer);
  }
}

const githubFetch = (path, token) => githubRequest(path, { token, method: "GET" });

// Resposta que serve: HTTP ok, JSON legível e do formato pedido.
const githubBodyUsable = (result, isShapeValid) =>
  result.ok && !result.parseError && isShapeValid(result.body);

// ───────────── migrations pendentes ─────────────

export const MIGRATION_FILE_RE = /^\d{3,4}_[a-z0-9_-]{1,80}\.sql$/;
const MIGRATION_PATH_PREFIX = "supabase/migrations/";

// Migrations novas/alteradas entre main e homologação (só nomes de arquivo).
export function extrairMigrations(filesRaw) {
  const arquivos = Array.isArray(filesRaw) ? filesRaw : [];
  return arquivos
    .filter((f) => typeof f?.filename === "string" && f.filename.startsWith(MIGRATION_PATH_PREFIX) && f.status !== "removed")
    .map((f) => ({ file: f.filename.slice(MIGRATION_PATH_PREFIX.length), status: f.status === "added" ? "added" : "modified" }))
    .filter((m) => MIGRATION_FILE_RE.test(m.file))
    .sort((a, b) => a.file.localeCompare(b.file));
}

// Conteúdo de uma migration exatamente no SHA informado (só leitura).
export async function lerMigrationNoSha(file, sha) {
  if (!MIGRATION_FILE_RE.test(file || "") || !SHA_RE.test(sha || "")) return { ok: false, error: "MIGRATION_INVALIDA" };
  const token = githubReadToken();
  if (!token) return { ok: false, error: "GITHUB_UNAVAILABLE" };

  const result = await githubFetch(
    `${REPO_PATH}/contents/${MIGRATION_PATH_PREFIX}${encodeURIComponent(file)}?ref=${sha}`,
    token,
  );
  if (!githubBodyUsable(result, (body) => typeof body?.content === "string")) {
    return { ok: false, error: result.status === 404 ? "MIGRATION_NAO_ENCONTRADA" : "GITHUB_UNAVAILABLE" };
  }
  const sql = Buffer.from(result.body.content.replace(/\s+/g, ""), "base64").toString("utf8");
  return { ok: true, file, sha, sql };
}

// Marca cada migration pendente com o escopo lido do próprio arquivo
// ("-- Escopo-release: hml" ou o padrão "prod"). É só para exibição no
// preflight: se a leitura de uma falhar, ela fica sem a marca (escopo null) e
// a tela não trava.
export async function anotarEscopoDasMigrations(migrations, targetSha) {
  const anotadas = [];
  for (const m of migrations || []) {
    const lido = await lerMigrationNoSha(m.file, targetSha);
    anotadas.push({ ...m, escopo: lido.ok ? escopoDaMigration(lido.sql, m.file) : null });
  }
  return anotadas;
}

// Problemas do SQL e do rollback para o executor do PROD, que roda tudo
// dentro de uma função (EXECUTE): transação solta, CONCURRENTLY, VACUUM…
// não funcionam ali. Pegar isso AQUI evita falhar no meio da atualização
// (incidente da 285).
function problemasNoExecutorProd(sql, rollbackSql) {
  return [
    ...problemasParaExecutorProd(prepararSqlParaAutomacao(sql)),
    ...problemasParaExecutorProd(prepararSqlParaAutomacao(rollbackSql)).map((p) => `no rollback: ${p}`),
  ];
}

// Busca o SQL (e resolve o rollback) de cada migration pendente, no SHA alvo.
// Bloqueia cedo, antes de aplicar qualquer coisa no PROD, se faltar o bloco
// "-- Rollback:" parseável, se o SQL não rodar no executor ou se o GitHub não
// responder. Migrations de escopo "hml" (ex.: control-plane do próprio HML)
// nunca vão ao PROD e dispensam rollback.
export async function resolverMigrationsParaAutomacao(migrations, targetSha) {
  const resolvidas = [];
  for (const m of migrations || []) {
    const lido = await lerMigrationNoSha(m.file, targetSha);
    if (!lido.ok) return { ok: false, error: lido.error || "GITHUB_UNAVAILABLE", file: m.file };

    if (escopoDaMigration(lido.sql, m.file) === "hml") {
      resolvidas.push({ file: m.file, escopo: "hml" });
      continue;
    }

    const rollbackSql = parseRollbackSql(lido.sql);
    if (!rollbackSql) return { ok: false, error: "MIGRATION_SEM_ROLLBACK", file: m.file };

    const problemas = problemasNoExecutorProd(lido.sql, rollbackSql);
    if (problemas.length) {
      return { ok: false, error: "MIGRATION_INCOMPATIVEL_PROD", file: m.file, detail: problemas.join("; ") };
    }
    resolvidas.push({ file: m.file, escopo: "prod", sql: lido.sql, rollbackSql });
  }
  return { ok: true, migrations: resolvidas };
}

// ───────────── ensaio, aplicação e reversão no PROD ─────────────

// Arquivo que cria a função de simulação no PROD. Só enquanto ELE está na
// própria leva pendente a simulação pode faltar (a função ainda não existe).
export const MIGRATION_SIMULADOR = "294_release_migration_simular.sql";

// Ensaio geral no PROD, antes de aplicar: roda todas as pendentes e os
// rollbacks delas numa transação sempre desfeita (migration 294). Qualquer
// erro bloqueia a atualização sem ter mudado nada.
export async function simularMigrationsDaRelease(migrationsResolvidas) {
  const prod = (migrationsResolvidas || []).filter((m) => m.escopo !== "hml");
  if (prod.length === 0) return { ok: true, simuladas: 0 };

  const r = await simularMigrationsProd(prod);
  if (r.ok) return r;

  const simuladorNaLeva = prod.some((m) => m.file === MIGRATION_SIMULADOR);
  if (r.error === "SIMULACAO_INDISPONIVEL" && simuladorNaLeva) {
    console.warn("[release] simulação indisponível: a 294 (que cria o simulador) está nesta leva — segue só com a checagem estática.");
    return { ok: true, simuladas: 0, semSimulacao: true };
  }
  return { ok: false, error: r.error, file: r.file || null, fase: r.fase || null, detail: r.detail || null };
}

// Reverte, em ordem inversa, uma lista de migrations já aplicadas. Serve
// tanto quando uma migration seguinte falha na mesma rodada quanto quando o
// deploy do código falha DEPOIS de todas aplicadas (reconcileReleaseGithub).
// Nunca lança: cada item volta com rolledBackAt (sucesso) ou rollbackError
// (falha), e o chamador decide o que fazer.
export async function reverterMigrationsAplicadas(aplicadas) {
  const revertidasAoContrario = [];
  let tudoOk = true;

  for (let i = aplicadas.length - 1; i >= 0; i -= 1) {
    const m = aplicadas[i];
    // "jaAplicada" não rodou nesta tentativa: desfazer derrubaria estrutura em uso.
    if (m.jaAplicada) {
      revertidasAoContrario.push(m);
      continue;
    }
    const r = await reverterMigrationProd({ file: m.file, rollbackSql: m.rollbackSql });
    if (!r.ok) tudoOk = false;
    revertidasAoContrario.push({
      ...m,
      rolledBackAt: r.ok ? new Date().toISOString() : null,
      rollbackError: r.ok ? null : (r.detail || r.error || "PROD_MIGRATE_UNAVAILABLE"),
    });
  }
  return { ok: tudoOk, migrationsApplied: revertidasAoContrario.reverse() };
}

// Aplica, em ordem, as migrations já resolvidas (resolverMigrationsParaAutomacao)
// no PROD. Se uma falhar, reverte (ordem inversa) as aplicadas NESTA tentativa
// antes de devolver o erro: o banco nunca fica pela metade.
//
// "jaAplicada" (RPC app_release_migration_apply, migration 231) quer dizer só
// que já existe um log de sucesso ANTERIOR para o arquivo; o SQL nem roda de
// novo. Serve para retomar uma release que caiu no meio, mas NÃO prova que o
// efeito ainda existe no PROD (alguém pode ter desfeito à mão depois do log —
// aconteceu com a 241 em 2026-11-30). Por isso o flag fica registrado em cada
// entrada e um aviso vai para o log do servidor.
export async function aplicarMigrationsDaRelease(migrationsResolvidas) {
  const aplicadas = [];
  for (const m of migrationsResolvidas) {
    if (m.escopo === "hml") continue; // só vale no HML; nunca vai ao PROD

    const resultado = await aplicarMigrationProd({ file: m.file, sql: m.sql });
    if (!resultado.ok) {
      const reversao = await reverterMigrationsAplicadas(aplicadas);
      return {
        ok: false,
        error: resultado.error === "PROD_MIGRATE_NOT_CONFIGURED" ? "PROD_MIGRATE_NOT_CONFIGURED" : "MIGRATION_FAILED",
        file: m.file,
        detail: resultado.detail || null,
        migrationsApplied: reversao.migrationsApplied,
        rollbackOk: reversao.ok,
      };
    }

    const jaAplicada = resultado.jaAplicada === true;
    if (jaAplicada) {
      console.warn(
        `[release] migration ${m.file}: PROD disse "já aplicada" (log de sucesso anterior) — o SQL NÃO rodou agora. ` +
        "Isso só é seguro se o efeito da migration ainda existir no PROD; confirme manualmente se o schema foi alterado " +
        "fora desta automação (rollback manual, limpeza de coluna órfã etc.) desde o último apply bem-sucedido.",
      );
    }
    aplicadas.push({ file: m.file, sql: m.sql, rollbackSql: m.rollbackSql, appliedAt: new Date().toISOString(), jaAplicada });
  }
  return { ok: true, migrationsApplied: aplicadas };
}

// ───────────── preflight ─────────────

const COMPARE_STATUS = new Map([
  ["identical", "SYNCED"],
  ["ahead", "HML_AHEAD"],
  ["behind", "PROD_AHEAD"],
  ["diverged", "DIVERGED"],
]);

const mapCompareStatus = (status) => COMPARE_STATUS.get(status) ?? "UNKNOWN";

function sanitizeCommit(raw) {
  const sha = raw?.sha ? String(raw.sha) : null;
  if (!sha) return null;

  const firstLine = clean(raw?.commit?.message, 2000)?.split("\n")[0]?.slice(0, 200) || "";
  const author = clean(raw?.commit?.author?.name, 100) || clean(raw?.author?.login, 100) || null;
  return {
    sha,
    shortSha: sha.slice(0, 7),
    message: firstLine,
    author,
    committedAt: raw?.commit?.author?.date || null,
  };
}

const emptyCompare = () => ({ ahead: null, behind: null, fastForward: false, status: "UNKNOWN" });

// Preflight quando o GitHub não responde direito: nunca libera release.
function failClosedPayload({ requestedTargetSha, blockers }) {
  return {
    ok: true,
    action: "preflight",
    releaseReady: false,
    source: { branch: GITHUB_HEAD_BRANCH, sha: null },
    destination: { branch: GITHUB_BASE_BRANCH, sha: null },
    compare: emptyCompare(),
    targetSha: null,
    requestedTargetSha: requestedTargetSha || null,
    commits: [],
    filesChanged: 0,
    migrations: [],
    blockers,
    database: DATABASE_STATUS,
    generatedAt: new Date().toISOString(),
  };
}

const githubUnavailable = (requestedTargetSha) =>
  failClosedPayload({ requestedTargetSha, blockers: [{ code: "GITHUB_UNAVAILABLE" }] });

// SHA do último commit de um branch, ou null se a resposta não servir.
function extractBranchSha(result) {
  if (!result?.ok || result.parseError || !result.body?.commit?.sha) return null;
  return String(result.body.commit.sha);
}

const isCompareUsable = (result) =>
  Boolean(result?.ok && !result.parseError && result.body && typeof result.body === "object");

export async function runPreflight(requestedTargetSha) {
  const token = githubReadToken();
  if (!token) return githubUnavailable(requestedTargetSha);

  const [mainResult, hmlResult, compareResult] = await Promise.all([
    githubFetch(`${REPO_PATH}/branches/${GITHUB_BASE_BRANCH}`, token),
    githubFetch(`${REPO_PATH}/branches/${GITHUB_HEAD_BRANCH}`, token),
    githubFetch(`${REPO_PATH}/compare/${GITHUB_BASE_BRANCH}...${GITHUB_HEAD_BRANCH}`, token),
  ]);

  const mainSha = extractBranchSha(mainResult);
  const homologacaoSha = extractBranchSha(hmlResult);
  if (!mainSha || !homologacaoSha || !isCompareUsable(compareResult)) {
    return githubUnavailable(requestedTargetSha);
  }

  const body = compareResult.body;
  const ahead = typeof body.ahead_by === "number" ? body.ahead_by : null;
  const behind = typeof body.behind_by === "number" ? body.behind_by : null;
  const githubStatus = typeof body.status === "string" ? body.status : null;
  const mergeBase = body.merge_base_commit?.sha ? String(body.merge_base_commit.sha) : null;
  // Fast-forward: HML só à frente da main, partindo exatamente da main.
  const fastForward = Boolean(
    ahead > 0
    && behind === 0
    && githubStatus === "ahead"
    && (!mergeBase || mergeBase === mainSha),
  );

  const commitsRaw = Array.isArray(body.commits) ? body.commits : [];
  const filesRaw = Array.isArray(body.files) ? body.files : [];

  const blockers = [];
  if (requestedTargetSha && requestedTargetSha !== homologacaoSha) blockers.push({ code: "TARGET_SHA_CHANGED" });
  if (mainSha === homologacaoSha) {
    blockers.push({ code: "NO_CHANGES_TO_RELEASE" });
  } else if (!fastForward) {
    blockers.push({ code: "BRANCH_DIVERGED" });
  }

  return {
    ok: true,
    action: "preflight",
    releaseReady: blockers.length === 0 && fastForward && homologacaoSha !== mainSha,
    source: { branch: GITHUB_HEAD_BRANCH, sha: homologacaoSha },
    destination: { branch: GITHUB_BASE_BRANCH, sha: mainSha },
    compare: { ahead, behind, fastForward, status: mapCompareStatus(githubStatus) },
    targetSha: homologacaoSha,
    requestedTargetSha: requestedTargetSha || null,
    commits: commitsRaw.slice(0, GITHUB_ITEM_LIMIT).map(sanitizeCommit).filter(Boolean),
    filesChanged: filesRaw.length,
    migrations: await anotarEscopoDasMigrations(extrairMigrations(filesRaw), homologacaoSha),
    blockers,
    database: DATABASE_STATUS,
    generatedAt: new Date().toISOString(),
  };
}

// O preflight só vale para promover se liberou exatamente o SHA pedido, em
// fast-forward e sem nenhum bloqueio.
export function isReleaseReady(preflight, requestedTargetSha) {
  if (preflight?.releaseReady !== true || !SHA_RE.test(requestedTargetSha || "")) return false;

  const { source, targetSha, compare, blockers } = preflight;
  return Boolean(
    requestedTargetSha === source?.sha
    && requestedTargetSha === targetSha
    && compare?.ahead > 0
    && compare?.behind === 0
    && compare?.fastForward === true
    && Array.isArray(blockers)
    && blockers.length === 0,
  );
}

// Valida o horário agendado: ISO com fuso, e pelo menos MIN_SCHEDULE_LEAD_MS
// à frente de agora. Devolve { ok: true, utc } ou { ok: false }.
export function parseScheduledAt(value, nowMs = Date.now()) {
  if (typeof value !== "string") return { ok: false };

  const raw = value.trim();
  if (!ISO_WITH_TIMEZONE_RE.test(raw)) return { ok: false };

  const date = new Date(raw);
  const ms = date.getTime();
  if (Number.isNaN(ms) || ms <= nowMs + MIN_SCHEDULE_LEAD_MS) return { ok: false };
  return { ok: true, utc: date.toISOString() };
}

// ───────────── runs do workflow de produção ─────────────

// O request_id (id da release) aparece no título ou no nome do run.
function matchesReleaseId(run, releaseId) {
  if (!releaseId) return false;
  return String(run?.name || "").includes(releaseId) || String(run?.display_title || "").includes(releaseId);
}

function githubRunUrl(run) {
  if (run?.html_url) return String(run.html_url);
  if (run?.id == null) return null;
  return `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/actions/runs/${run.id}`;
}

function githubIdentity(run) {
  if (!run?.id) return { githubRunId: null, githubRunUrl: null };
  return { githubRunId: run.id, githubRunUrl: githubRunUrl(run) };
}

const IN_FLIGHT_RUN_STATUSES = new Set(["queued", "waiting", "requested", "pending"]);
const FAILED_RUN_CONCLUSIONS = new Set(["failure", "cancelled", "timed_out", "startup_failure", "action_required"]);

// Status do run no GitHub → status da release (null se não muda nada).
export function mapGithubRunToReleaseStatus(run) {
  const status = String(run?.status || "");
  const conclusion = String(run?.conclusion || "");

  if (IN_FLIGHT_RUN_STATUSES.has(status)) return "DISPATCHED";
  if (status === "in_progress") return "RUNNING";
  if (status !== "completed") return null;
  if (conclusion === "success") return "SUCCEEDED";
  return FAILED_RUN_CONCLUSIONS.has(conclusion) ? "FAILED" : null;
}

// Últimos runs do workflow de produção, ou null se a resposta não servir.
async function listWorkflowRuns(token, perPage) {
  const result = await githubRequest(`${WORKFLOW_PATH}/runs?per_page=${perPage}`, { token, method: "GET" });
  return githubBodyUsable(result, (body) => Array.isArray(body?.workflow_runs)) ? result.body.workflow_runs : null;
}

export async function findActiveProductionRelease(token) {
  const runs = await listWorkflowRuns(token, 20);
  if (!runs) return { ok: false };

  for (const run of runs) {
    if (!run || typeof run.status !== "string") return { ok: false };
    if (ACTIVE_RUN_STATUSES.has(run.status)) return { ok: true, active: true, run };
  }
  return { ok: true, active: false };
}

export async function findReleaseByRequestId(token, releaseId) {
  const runs = await listWorkflowRuns(token, 30);
  if (!runs) return { ok: false };
  return { ok: true, run: runs.find((item) => matchesReleaseId(item, releaseId)) || null };
}

export async function dispatchProductionRelease({ token, targetSha, baseSha, releaseId }) {
  return githubRequest(`${WORKFLOW_PATH}/dispatches`, {
    token,
    method: "POST",
    body: {
      ref: GITHUB_BASE_BRANCH,
      inputs: {
        release_sha: targetSha,
        base_sha: baseSha,
        confirmation: WORKFLOW_CONFIRMATION,
        request_id: releaseId,
      },
    },
  });
}

const statusUnavailable = () =>
  ({ ok: false, error: "RELEASE_STATUS_UNAVAILABLE", status: "RELEASE_STATUS_UNAVAILABLE" });

// Dispara o workflow de produção. Com `idempotent`, antes de disparar procura
// um run já criado para esta release e o devolve como ALREADY_DISPATCHED.
async function dispatchNewRelease({ targetSha, baseSha, releaseId, idempotent }) {
  const token = githubReleaseToken();
  if (!token) {
    return { ok: false, error: "GITHUB_RELEASE_UNAVAILABLE", status: "GITHUB_RELEASE_UNAVAILABLE" };
  }

  if (idempotent) {
    const existing = await findReleaseByRequestId(token, releaseId);
    if (!existing.ok) return statusUnavailable();
    if (existing.run) {
      return {
        ok: true,
        status: "ALREADY_DISPATCHED",
        releaseId,
        baseSha,
        targetSha,
        workflowRunId: existing.run.id ?? null,
        ...githubIdentity(existing.run),
        workflow: PRODUCTION_WORKFLOW,
      };
    }
  }

  const active = await findActiveProductionRelease(token);
  if (!active.ok) return statusUnavailable();
  if (active.active) {
    return { ok: false, error: "RELEASE_ALREADY_IN_PROGRESS", status: "BLOCKED_RELEASE_IN_PROGRESS" };
  }

  const dispatched = await dispatchProductionRelease({ token, targetSha, baseSha, releaseId });
  if (!dispatched.ok || dispatched.status !== 204 || dispatched.parseError) {
    return { ok: false, error: "WORKFLOW_DISPATCH_FAILED", status: "WORKFLOW_DISPATCH_FAILED" };
  }

  // O dispatch devolve 204 sem id: localiza o run recém-criado pelo request_id.
  const located = await findReleaseByRequestId(token, releaseId);
  const locatedRun = located.ok && located.run?.id ? located.run : null;

  return {
    ok: true,
    status: "DISPATCHED",
    releaseId,
    baseSha,
    targetSha,
    workflowRunId: locatedRun?.id ?? null,
    ...githubIdentity(locatedRun),
    workflow: PRODUCTION_WORKFLOW,
  };
}

// ───────────── reconciliação com o GitHub ─────────────

// Se o deploy de código falhou DEPOIS de as migrations da release terem sido
// aplicadas no PROD (RELEASE-AUTO-07), reverte tudo antes de marcar a release
// como FAILED: o banco nunca fica à frente de um código que não foi publicado.
async function rollbackAfterFailedDeploy(release, extra) {
  const aplicadas = Array.isArray(release.migrations_applied) ? release.migrations_applied : [];
  const pendentes = aplicadas.filter((m) => !m.rolledBackAt);
  if (pendentes.length === 0) return { resultCode: null, errorMessage: null };

  const reversao = await reverterMigrationsAplicadas(pendentes);
  const jaRevertidas = aplicadas.filter((m) => m.rolledBackAt);
  extra.migrations_applied = [...jaRevertidas, ...reversao.migrationsApplied];
  return reversao.ok
    ? {
      resultCode: "WORKFLOW_FAILED_DB_ROLLED_BACK",
      errorMessage: "O deploy de código falhou; as migrations aplicadas foram revertidas no PROD.",
    }
    : {
      resultCode: "WORKFLOW_FAILED_DB_ROLLBACK_FAILED",
      errorMessage: "O deploy de código falhou e não foi possível reverter todas as migrations no PROD — confira manualmente.",
    };
}

// Sincroniza uma release DISPATCHED/RUNNING com o run real no GitHub.
// Devolve sempre { ok: true, row } (a linha atualizada, ou a original se
// nada mudou ou algo falhou).
export async function reconcileReleaseGithub(release) {
  if (!release || !["DISPATCHED", "RUNNING"].includes(release.status)) {
    return { ok: true, row: release };
  }
  const token = githubReadToken() || githubReleaseToken();
  if (!token) return { ok: true, row: release };

  const found = await findReleaseByRequestId(token, release.id);
  if (!found.ok || !found.run) return { ok: true, row: release };

  const nextStatus = mapGithubRunToReleaseStatus(found.run);
  const identity = githubIdentity(found.run);
  const extra = {
    github_run_id: identity.githubRunId,
    github_run_url: identity.githubRunUrl,
  };

  // Sem mudança de status: só grava a identidade do run.
  if (!nextStatus || nextStatus === release.status) {
    const updated = await updateRelease(release.id, extra, { fromStatuses: ["DISPATCHED", "RUNNING"] });
    return updated.ok ? updated : { ok: true, row: release };
  }

  const falhou = nextStatus === "FAILED"
    ? await rollbackAfterFailedDeploy(release, extra)
    : { resultCode: null, errorMessage: null };

  // Terminou (sucesso ou falha): desliga o aviso de manutenção do PROD
  // (RELEASE-AUTO-08), ligado antes de aplicar as migrations.
  if (nextStatus === "SUCCEEDED" || nextStatus === "FAILED") {
    await desligarManutencaoProd();
  }

  const transitioned = await transitionRelease(release.id, {
    fromStatuses: nextStatus === "RUNNING" ? ["DISPATCHED"] : ["DISPATCHED", "RUNNING"],
    status: nextStatus,
    resultCode: falhou.resultCode,
    errorMessage: falhou.errorMessage,
    extra,
  });
  return transitioned.ok ? transitioned : { ok: true, row: release };
}

// Uma atualização imediata (mode=immediate) só fica em REQUESTED entre criar
// o registro e terminar de aplicar as migrations e disparar o GitHub Actions,
// tudo dentro da mesma chamada a /api/releases. Se o servidor for
// interrompido nesse meio (conexão caiu, estouro de tempo, reinício), a
// release ficaria presa em REQUESTED para sempre, bloqueando novas tentativas
// (RELEASE_ALREADY_IN_PROGRESS). Passado este prazo (bem maior que o
// maxDuration da função), ela é destravada sozinha.
export const REQUESTED_STALE_MS = 90_000;

// Marca como BLOCKED (nunca como sucesso: não inventa resultado) a release
// imediata presa em REQUESTED além de REQUESTED_STALE_MS.
export async function destravarReleaseInterrompida() {
  const active = await findActiveRelease();
  if (!active.ok || !active.row) return { ok: true, destravou: false };

  const row = active.row;
  if (row.mode !== "immediate" || row.status !== "REQUESTED") return { ok: true, destravou: false };

  const criadaEm = new Date(row.created_at).getTime();
  if (!Number.isFinite(criadaEm) || Date.now() - criadaEm < REQUESTED_STALE_MS) {
    return { ok: true, destravou: false };
  }

  const resultado = await transitionRelease(row.id, {
    fromStatuses: ["REQUESTED"],
    status: "BLOCKED",
    resultCode: "INTERRUPTED_RECOVERED",
    errorMessage: "A atualização anterior parece ter sido interrompida (conexão, reinício do servidor etc.) antes de terminar. Destravada automaticamente — confira o banco PROD antes de tentar de novo.",
  });
  // A interrupção pode ter vindo depois de ligar a manutenção e antes de
  // terminar: desliga por segurança, para o PROD nunca ficar preso em
  // manutenção por um incidente velho.
  await desligarManutencaoProd();
  return { ok: true, destravou: resultado.ok === true };
}

// Confere o preflight e dispara a release. Em qualquer resultado devolve o
// preflight junto, para o chamador montar a resposta.
export async function executeReleaseCandidate({ requestedTargetSha, releaseId, idempotent = false } = {}) {
  const preflight = await runPreflight(requestedTargetSha);
  if (!isReleaseReady(preflight, requestedTargetSha)) {
    return { ok: false, error: "RELEASE_NOT_READY", preflight };
  }

  const dispatched = await dispatchNewRelease({
    targetSha: preflight.source.sha,
    baseSha: preflight.destination.sha,
    releaseId: releaseId || crypto.randomUUID(),
    idempotent,
  });
  return { ...dispatched, preflight };
}
