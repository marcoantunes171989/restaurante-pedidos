// ════════════════════════════════════════════════════════════
//  Core server-side de releases Homologação → Production.
//  Compartilhado por preflight e promote imediato. Nenhum
//  segredo sai daqui para o frontend.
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

const githubReadToken = () => process.env.GITHUB_READ_TOKEN || "";
const githubReleaseToken = () => process.env.GITHUB_RELEASE_TOKEN || "";

export const clean = (v, max = 200) => (v == null ? null : String(v).trim().slice(0, max) || null);

async function githubRequest(path, { token, method = "GET", body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS);
  try {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "PedidoPrime-Releases/1.0",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(`${GITHUB_API_URL}${path}`, {
      method,
      signal: controller.signal,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let parsed = null;
    let parseError = false;
    let rawText = "";
    try {
      rawText = await response.text();
    } catch {
      parseError = true;
    }
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parseError = true;
      }
    }
    return { ok: response.ok, status: response.status, body: parsed, parseError };
  } catch (err) {
    if (err?.name === "AbortError") return { ok: false, status: 0, timeout: true };
    return { ok: false, status: 0, networkError: true };
  } finally {
    clearTimeout(timer);
  }
}

function githubFetch(path, token) {
  return githubRequest(path, { token, method: "GET" });
}

function mapCompareStatus(status) {
  switch (status) {
    case "identical": return "SYNCED";
    case "ahead": return "HML_AHEAD";
    case "behind": return "PROD_AHEAD";
    case "diverged": return "DIVERGED";
    default: return "UNKNOWN";
  }
}

function sanitizeCommit(raw) {
  const sha = raw?.sha ? String(raw.sha) : null;
  if (!sha) return null;
  const firstLine = clean(raw?.commit?.message, 2000)?.split("\n")[0]?.slice(0, 200) || "";
  const author = clean(raw?.commit?.author?.name, 100) || clean(raw?.author?.login, 100) || null;
  const committedAt = raw?.commit?.author?.date || null;
  return { sha, shortSha: sha.slice(0, 7), message: firstLine, author, committedAt };
}

function emptyCompare() {
  return { ahead: null, behind: null, fastForward: false, status: "UNKNOWN" };
}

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

function extractBranchSha(result) {
  if (!result?.ok || result.parseError || !result.body?.commit?.sha) return null;
  return String(result.body.commit.sha);
}

export const MIGRATION_FILE_RE = /^\d{3,4}_[a-z0-9_-]{1,80}\.sql$/;
const MIGRATION_PATH_PREFIX = "supabase/migrations/";

// Migrations novas/alteradas entre main e homologacao (só nomes de arquivo).
export function extrairMigrations(filesRaw) {
  const lista = [];
  for (const f of Array.isArray(filesRaw) ? filesRaw : []) {
    const nome = typeof f?.filename === "string" ? f.filename : "";
    if (!nome.startsWith(MIGRATION_PATH_PREFIX) || f.status === "removed") continue;
    const arquivo = nome.slice(MIGRATION_PATH_PREFIX.length);
    if (!MIGRATION_FILE_RE.test(arquivo)) continue;
    lista.push({ file: arquivo, status: f.status === "added" ? "added" : "modified" });
  }
  return lista.sort((a, b) => a.file.localeCompare(b.file));
}

// Marca cada migration pendente com o escopo lido do próprio arquivo
// ("-- Escopo-release: hml" ou padrão "prod") — só pra exibição no
// preflight; não falha a tela se uma leitura individual der erro
// (fica sem a marca, nunca trava a tela por causa disso).
export async function anotarEscopoDasMigrations(migrations, targetSha) {
  const anotadas = [];
  for (const m of migrations || []) {
    const lido = await lerMigrationNoSha(m.file, targetSha);
    anotadas.push({ ...m, escopo: lido.ok ? escopoDaMigration(lido.sql, m.file) : null });
  }
  return anotadas;
}

// Conteúdo de uma migration exatamente no SHA informado (só leitura).
// Busca o SQL (e resolve o rollback) de cada migration pendente, no SHA
// alvo. Bloqueia cedo — antes de aplicar qualquer coisa em PROD — se
// alguma migration não tiver um bloco "-- Rollback:" parseável, ou se o
// GitHub não responder.
export async function resolverMigrationsParaAutomacao(migrations, targetSha) {
  const resolvidas = [];
  for (const m of migrations || []) {
    const lido = await lerMigrationNoSha(m.file, targetSha);
    if (!lido.ok) return { ok: false, error: lido.error || "GITHUB_UNAVAILABLE", file: m.file };
    const escopo = escopoDaMigration(lido.sql, m.file);
    if (escopo === "hml") {
      // Não faz sentido pro PROD (ex.: control-plane do próprio HML,
      // marcado com "-- Escopo-release: hml") — nunca chega a ser
      // enviada pra lá, nem precisa de bloco de rollback.
      resolvidas.push({ file: m.file, escopo: "hml" });
      continue;
    }
    const rollbackSql = parseRollbackSql(lido.sql);
    if (!rollbackSql) return { ok: false, error: "MIGRATION_SEM_ROLLBACK", file: m.file };
    // O executor do PROD roda o SQL dentro de uma função (EXECUTE): comando que
    // não roda ali (transação solta, CONCURRENTLY, VACUUM…) bloqueia AQUI, antes
    // de mexer no PROD — nunca mais no meio da atualização (incidente da 285).
    const problemas = [
      ...problemasParaExecutorProd(prepararSqlParaAutomacao(lido.sql)),
      ...problemasParaExecutorProd(prepararSqlParaAutomacao(rollbackSql)).map((p) => `no rollback: ${p}`),
    ];
    if (problemas.length) return { ok: false, error: "MIGRATION_INCOMPATIVEL_PROD", file: m.file, detail: problemas.join("; ") };
    resolvidas.push({ file: m.file, escopo: "prod", sql: lido.sql, rollbackSql });
  }
  return { ok: true, migrations: resolvidas };
}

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
  if (r.error === "SIMULACAO_INDISPONIVEL" && prod.some((m) => m.file === MIGRATION_SIMULADOR)) {
    console.warn("[release] simulação indisponível: a 294 (que cria o simulador) está nesta leva — segue só com a checagem estática.");
    return { ok: true, simuladas: 0, semSimulacao: true };
  }
  return { ok: false, error: r.error, file: r.file || null, fase: r.fase || null, detail: r.detail || null };
}

// Reverte (ordem inversa) uma lista de migrations já aplicadas — usado
// tanto quando uma migration seguinte falha na mesma rodada quanto quando
// o deploy de código falha DEPOIS que todas já tinham sido aplicadas
// (reconcileReleaseGithub). Nunca lança: cada item volta com
// rolledBackAt (sucesso) ou rollbackError (falha), para o chamador decidir.
export async function reverterMigrationsAplicadas(aplicadas) {
  const resultado = [];
  let tudoOk = true;
  for (let i = aplicadas.length - 1; i >= 0; i -= 1) {
    const m = aplicadas[i];
    // "jaAplicada" não rodou nesta tentativa: desfazer derrubaria estrutura em uso.
    if (m.jaAplicada) { resultado.unshift(m); continue; }
    const r = await reverterMigrationProd({ file: m.file, rollbackSql: m.rollbackSql });
    if (!r.ok) tudoOk = false;
    resultado.unshift({
      ...m,
      rolledBackAt: r.ok ? new Date().toISOString() : null,
      rollbackError: r.ok ? null : (r.detail || r.error || "PROD_MIGRATE_UNAVAILABLE"),
    });
  }
  return { ok: tudoOk, migrationsApplied: resultado };
}

// Aplica, em ordem, as migrations já resolvidas (resolverMigrationsParaAutomacao)
// contra o PROD. Se uma falhar, reverte (ordem inversa) as que já tinham sido
// aplicadas NESTA tentativa antes de devolver o erro — nunca deixa o banco
// pela metade.
//
// "jaAplicada" (RPC app_release_migration_apply, migration 231) significa só
// que já existe um log de sucesso ANTERIOR para esse arquivo — a função nem
// chega a rodar o SQL de novo. Isso é seguro para retomar uma release que
// caiu no meio, mas NÃO prova que o efeito da migration ainda existe hoje no
// PROD (ex.: alguém desfez manualmente depois do log de sucesso — já
// aconteceu com a 241 em 2026-11-30). Por isso cada entrada guarda o flag
// (nunca fica escondido dentro de um "ok" genérico) e um aviso vai pro log
// do servidor para quem acompanhar o deploy notar.
export async function aplicarMigrationsDaRelease(migrationsResolvidas) {
  const aplicadas = [];
  for (const m of migrationsResolvidas) {
    if (m.escopo === "hml") continue; // só faz sentido no HML — nunca enviada ao PROD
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

export async function lerMigrationNoSha(file, sha) {
  if (!MIGRATION_FILE_RE.test(file || "") || !SHA_RE.test(sha || "")) return { ok: false, error: "MIGRATION_INVALIDA" };
  const token = githubReadToken();
  if (!token) return { ok: false, error: "GITHUB_UNAVAILABLE" };
  const result = await githubFetch(
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${MIGRATION_PATH_PREFIX}${encodeURIComponent(file)}?ref=${sha}`,
    token,
  );
  if (!result.ok || result.parseError || typeof result.body?.content !== "string") {
    return { ok: false, error: result.status === 404 ? "MIGRATION_NAO_ENCONTRADA" : "GITHUB_UNAVAILABLE" };
  }
  const sql = Buffer.from(result.body.content.replace(/\s+/g, ""), "base64").toString("utf8");
  return { ok: true, file, sha, sql };
}

export async function runPreflight(requestedTargetSha) {
  const token = githubReadToken();
  if (!token) {
    return failClosedPayload({
      requestedTargetSha,
      blockers: [{ code: "GITHUB_UNAVAILABLE" }],
    });
  }

  const [mainResult, hmlResult, compareResult] = await Promise.all([
    githubFetch(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/branches/${GITHUB_BASE_BRANCH}`, token),
    githubFetch(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/branches/${GITHUB_HEAD_BRANCH}`, token),
    githubFetch(
      `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/compare/${GITHUB_BASE_BRANCH}...${GITHUB_HEAD_BRANCH}`,
      token,
    ),
  ]);

  const mainSha = extractBranchSha(mainResult);
  const homologacaoSha = extractBranchSha(hmlResult);
  const compareOk = Boolean(
    compareResult?.ok
    && !compareResult.parseError
    && compareResult.body
    && typeof compareResult.body === "object",
  );

  if (!mainSha || !homologacaoSha || !compareOk) {
    return failClosedPayload({
      requestedTargetSha,
      blockers: [{ code: "GITHUB_UNAVAILABLE" }],
    });
  }

  const body = compareResult.body;
  const ahead = typeof body.ahead_by === "number" ? body.ahead_by : null;
  const behind = typeof body.behind_by === "number" ? body.behind_by : null;
  const githubStatus = typeof body.status === "string" ? body.status : null;
  const compareStatus = mapCompareStatus(githubStatus);
  const mergeBase = body.merge_base_commit?.sha ? String(body.merge_base_commit.sha) : null;
  const fastForward = Boolean(
    ahead > 0
    && behind === 0
    && githubStatus === "ahead"
    && (!mergeBase || mergeBase === mainSha),
  );

  const commitsRaw = Array.isArray(body.commits) ? body.commits : [];
  const filesRaw = Array.isArray(body.files) ? body.files : [];
  const commits = commitsRaw.slice(0, GITHUB_ITEM_LIMIT).map(sanitizeCommit).filter(Boolean);

  const blockers = [];
  if (requestedTargetSha && requestedTargetSha !== homologacaoSha) {
    blockers.push({ code: "TARGET_SHA_CHANGED" });
  }
  if (mainSha === homologacaoSha) {
    blockers.push({ code: "NO_CHANGES_TO_RELEASE" });
  } else if (!fastForward) {
    blockers.push({ code: "BRANCH_DIVERGED" });
  }

  const releaseReady = blockers.length === 0 && fastForward && homologacaoSha !== mainSha;
  const migrations = await anotarEscopoDasMigrations(extrairMigrations(filesRaw), homologacaoSha);

  return {
    ok: true,
    action: "preflight",
    releaseReady,
    source: { branch: GITHUB_HEAD_BRANCH, sha: homologacaoSha },
    destination: { branch: GITHUB_BASE_BRANCH, sha: mainSha },
    compare: { ahead, behind, fastForward, status: compareStatus },
    targetSha: homologacaoSha,
    requestedTargetSha: requestedTargetSha || null,
    commits,
    filesChanged: filesRaw.length,
    migrations,
    blockers,
    database: DATABASE_STATUS,
    generatedAt: new Date().toISOString(),
  };
}

export function isReleaseReady(preflight, requestedTargetSha) {
  return Boolean(
    preflight?.releaseReady === true
    && SHA_RE.test(requestedTargetSha || "")
    && requestedTargetSha === preflight.source?.sha
    && requestedTargetSha === preflight.targetSha
    && preflight.compare?.ahead > 0
    && preflight.compare?.behind === 0
    && preflight.compare?.fastForward === true
    && Array.isArray(preflight.blockers)
    && preflight.blockers.length === 0,
  );
}

export function parseScheduledAt(value, nowMs = Date.now()) {
  if (typeof value !== "string") return { ok: false };
  const raw = value.trim();
  if (!ISO_WITH_TIMEZONE_RE.test(raw)) return { ok: false };
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return { ok: false };
  if (date.getTime() <= nowMs + MIN_SCHEDULE_LEAD_MS) return { ok: false };
  return { ok: true, utc: date.toISOString() };
}

function matchesReleaseId(run, releaseId) {
  if (!releaseId) return false;
  const name = String(run?.name || "");
  const title = String(run?.display_title || "");
  const requestId = String(run?.display_title || run?.name || "");
  return name.includes(releaseId) || title.includes(releaseId) || requestId.includes(releaseId);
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

export function mapGithubRunToReleaseStatus(run) {
  const status = String(run?.status || "");
  const conclusion = String(run?.conclusion || "");
  if (status === "queued" || status === "waiting" || status === "requested" || status === "pending") {
    return "DISPATCHED";
  }
  if (status === "in_progress") return "RUNNING";
  if (status === "completed" && conclusion === "success") return "SUCCEEDED";
  if (status === "completed" && ["failure", "cancelled", "timed_out", "startup_failure", "action_required"].includes(conclusion)) {
    return "FAILED";
  }
  return null;
}

export async function findActiveProductionRelease(token) {
  const result = await githubRequest(
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${PRODUCTION_WORKFLOW}/runs?per_page=20`,
    { token, method: "GET" },
  );
  if (!result.ok || result.parseError || !Array.isArray(result.body?.workflow_runs)) {
    return { ok: false };
  }
  for (const run of result.body.workflow_runs) {
    if (!run || typeof run.status !== "string") return { ok: false };
    if (ACTIVE_RUN_STATUSES.has(run.status)) return { ok: true, active: true, run };
  }
  return { ok: true, active: false };
}

export async function findReleaseByRequestId(token, releaseId) {
  const result = await githubRequest(
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${PRODUCTION_WORKFLOW}/runs?per_page=30`,
    { token, method: "GET" },
  );
  if (!result.ok || result.parseError || !Array.isArray(result.body?.workflow_runs)) {
    return { ok: false };
  }
  const run = result.body.workflow_runs.find((item) => matchesReleaseId(item, releaseId)) || null;
  return { ok: true, run };
}

export async function dispatchProductionRelease({ token, targetSha, baseSha, releaseId }) {
  return githubRequest(
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${PRODUCTION_WORKFLOW}/dispatches`,
    {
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
    },
  );
}

async function dispatchNewRelease({ targetSha, baseSha, releaseId, idempotent }) {
  const token = githubReleaseToken();
  if (!token) {
    return { ok: false, error: "GITHUB_RELEASE_UNAVAILABLE", status: "GITHUB_RELEASE_UNAVAILABLE" };
  }

  if (idempotent) {
    const existing = await findReleaseByRequestId(token, releaseId);
    if (!existing.ok) {
      return { ok: false, error: "RELEASE_STATUS_UNAVAILABLE", status: "RELEASE_STATUS_UNAVAILABLE" };
    }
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
  if (!active.ok) {
    return { ok: false, error: "RELEASE_STATUS_UNAVAILABLE", status: "RELEASE_STATUS_UNAVAILABLE" };
  }
  if (active.active) {
    return {
      ok: false,
      error: "RELEASE_ALREADY_IN_PROGRESS",
      status: "BLOCKED_RELEASE_IN_PROGRESS",
    };
  }

  const dispatched = await dispatchProductionRelease({
    token,
    targetSha,
    baseSha,
    releaseId,
  });

  if (!dispatched.ok || dispatched.status !== 204 || dispatched.parseError) {
    return { ok: false, error: "WORKFLOW_DISPATCH_FAILED", status: "WORKFLOW_DISPATCH_FAILED" };
  }

  let locatedRun = null;
  const located = await findReleaseByRequestId(token, releaseId);
  if (located.ok && located.run?.id) locatedRun = located.run;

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
  if (!nextStatus || nextStatus === release.status) {
    const updated = await updateRelease(release.id, extra, {
      fromStatuses: ["DISPATCHED", "RUNNING"],
    });
    return updated.ok ? updated : { ok: true, row: release };
  }

  // O deploy de código falhou DEPOIS que as migrations desta release já
  // tinham sido aplicadas com sucesso em PROD (RELEASE-AUTO-07) — reverte
  // automaticamente antes de marcar a release como FAILED, pra o banco
  // nunca ficar à frente de um código que não foi publicado.
  let resultCode = null;
  let errorMessage = null;
  if (nextStatus === "FAILED") {
    const aplicadas = Array.isArray(release.migrations_applied) ? release.migrations_applied : [];
    const pendentesDeReverter = aplicadas.filter((m) => !m.rolledBackAt);
    if (pendentesDeReverter.length > 0) {
      const reversao = await reverterMigrationsAplicadas(pendentesDeReverter);
      const jaRevertidas = aplicadas.filter((m) => m.rolledBackAt);
      extra.migrations_applied = [...jaRevertidas, ...reversao.migrationsApplied];
      resultCode = reversao.ok ? "WORKFLOW_FAILED_DB_ROLLED_BACK" : "WORKFLOW_FAILED_DB_ROLLBACK_FAILED";
      errorMessage = reversao.ok
        ? "O deploy de código falhou; as migrations aplicadas foram revertidas no PROD."
        : "O deploy de código falhou e não foi possível reverter todas as migrations no PROD — confira manualmente.";
    }
  }

  // Terminou (sucesso ou falha) — desliga o aviso de manutenção do PROD
  // (RELEASE-AUTO-08) que foi ligado antes de aplicar as migrations.
  if (nextStatus === "SUCCEEDED" || nextStatus === "FAILED") {
    await desligarManutencaoProd();
  }

  const fromStatuses = nextStatus === "RUNNING"
    ? ["DISPATCHED"]
    : ["DISPATCHED", "RUNNING"];
  const transitioned = await transitionRelease(release.id, {
    fromStatuses,
    status: nextStatus,
    resultCode,
    errorMessage,
    extra,
  });
  return transitioned.ok ? transitioned : { ok: true, row: release };
}

// Uma atualização imediata (mode=immediate) só fica em REQUESTED entre
// criar o registro e terminar de aplicar as migrations + disparar o
// GitHub Actions — tudo dentro da mesma chamada a /api/releases. Se o
// servidor for interrompido nesse meio-tempo (conexão caiu, função
// estourou o tempo limite, reinício, etc.), a release fica presa em
// REQUESTED para sempre e bloqueia qualquer nova tentativa
// (RELEASE_ALREADY_IN_PROGRESS). Passado um tempo generoso (bem maior
// que o maxDuration da função), destrava sozinho: marca como BLOCKED
// com um motivo claro, nunca como sucesso — nunca inventa um resultado.
export const REQUESTED_STALE_MS = 90_000;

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
  // A interrupção pode ter acontecido depois de ligar a manutenção
  // (RELEASE-AUTO-08) e antes de terminar — desliga por segurança, nunca
  // deixa o PROD preso em manutenção por causa de um incidente velho.
  await desligarManutencaoProd();
  return { ok: true, destravou: resultado.ok === true };
}

export async function executeReleaseCandidate({ requestedTargetSha, releaseId, idempotent = false } = {}) {
  const preflight = await runPreflight(requestedTargetSha);
  if (!isReleaseReady(preflight, requestedTargetSha)) {
    return { ok: false, error: "RELEASE_NOT_READY", preflight };
  }

  const baseSha = preflight.destination.sha;
  const targetSha = preflight.source.sha;
  const id = releaseId || crypto.randomUUID();

  const dispatched = await dispatchNewRelease({
    targetSha,
    baseSha,
    releaseId: id,
    idempotent,
  });

  if (!dispatched.ok) return { ...dispatched, preflight };
  return { ...dispatched, preflight };
}
