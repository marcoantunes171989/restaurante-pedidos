// ════════════════════════════════════════════════════════════
//  Função serverless /api/releases-executor (RELEASE-AUTO-06B):
//  executor nativo das releases agendadas.
//
//  Quem chama é o Supabase Cron (HML), nunca um usuário do painel. A
//  autenticação não depende de usuário: Bearer RELEASE_EXECUTOR_SECRET
//  comparado com crypto.timingSafeEqual. A função NUNCA aceita releaseId,
//  targetSha ou scheduledAt vindos da requisição; tudo sai de
//  app_release_runs (findDueScheduledRelease / findStaleValidatingRelease).
//
//  Processa no máximo UMA release por chamada:
//    A. uma SCHEDULED vencida (scheduled_at <= agora), a mais antiga;
//    B. senão, uma VALIDATING parada (stale, > 2 minutos): execução
//       interrompida de um ciclo anterior.
//  Antes de qualquer chamada ao GitHub faz o claim atômico (CAS
//  id+status+updated_at). Se o PATCH não afetar linha alguma (outro executor
//  já pegou), o resultado é CLAIM_LOST e nenhum dispatch é tentado. O dispatch
//  é sempre idempotente (executeReleaseCandidate com idempotent=true): nunca
//  duplica workflow_dispatch para o mesmo releaseId.
// ════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import {
  executeReleaseCandidate,
} from "../server/release-core.js";
import { ligarManutencaoProd } from "../server/release-prod-manutencao.js";
import {
  transitionRelease, findStaleValidatingRelease,
  findDueScheduledRelease, claimReleaseForValidation,
} from "../server/release-store.js";

const ALLOWED_METHODS = "POST";
const STALE_VALIDATING_MS = 2 * 60 * 1000;
const EXECUTOR_SECRET_MIN_BYTES = 32;

// Respostas sempre em JSON e sem cache.
const RESPONSE_HEADERS = [
  ["Content-Type", "application/json; charset=utf-8"],
  ["Cache-Control", "no-store"],
];

function json(res, status, body) {
  Object.assign(res, { statusCode: status });
  for (const [name, value] of RESPONSE_HEADERS) res.setHeader(name, value);
  res.end(JSON.stringify(body));
}

const registryUnavailable = (res) => json(res, 503, { ok: false, error: "RELEASE_REGISTRY_UNAVAILABLE" });

const executorSecret = () => process.env.RELEASE_EXECUTOR_SECRET || "";

// ───────────── autenticação ─────────────

// Compara em tempo constante. Com tamanhos diferentes, ainda assim roda um
// timingSafeEqual (do segredo contra ele mesmo) para o tempo gasto não
// denunciar a diferença de tamanho antes de devolver false.
function timingSafeEqualToken(token, secret) {
  const tokenBuf = Buffer.from(token, "utf8");
  const secretBuf = Buffer.from(secret, "utf8");
  if (tokenBuf.length === secretBuf.length) return crypto.timingSafeEqual(tokenBuf, secretBuf);

  crypto.timingSafeEqual(secretBuf, secretBuf);
  return false;
}

function checkAuth(req) {
  const secret = executorSecret();
  if (!secret || Buffer.byteLength(secret, "utf8") < EXECUTOR_SECRET_MIN_BYTES) {
    return { status: 503, error: "EXECUTOR_CONFIG_UNAVAILABLE" };
  }

  const header = req.headers.authorization || req.headers.Authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || !timingSafeEqualToken(token, secret)) {
    return { status: 401, error: "EXECUTOR_UNAUTHORIZED" };
  }
  return { status: 200 };
}

// ───────────── resultado do dispatch ─────────────

// Grava VALIDATING -> DISPATCHED.
async function persistDispatched(release, execResult) {
  const githubRun = {
    github_run_id: execResult.githubRunId ?? null,
    github_run_url: execResult.githubRunUrl || null,
  };
  const transitioned = await transitionRelease(release.id, {
    ...{ fromStatuses: ["VALIDATING"], status: "DISPATCHED" },
    extra: githubRun,
    event: {
      statusFrom: "VALIDATING",
      source: "executor",
      // MICROGATE-02: mesma auditoria de base_sha do promote imediato, agora
      // também no caminho agendado.
      metadata: {
        baseShaOriginal: release.base_sha,
        baseShaValidatedAtDispatch: execResult.baseSha,
      },
    },
  });

  // O GitHub confirmou o dispatch mas a escrita no registro falhou: não
  // dispara de novo agora, a release continua VALIDATING. A recuperação stale
  // (idempotent=true) acha o run pelo releaseId antes de pensar em outro
  // dispatch.
  return { result: transitioned.ok ? "DISPATCHED" : "DISPATCH_PERSISTENCE_FAILED" };
}

// Erros do executeReleaseCandidate que mudam o estado da release:
// erro → { status novo, resultCode gravado, resposta do ciclo }.
const KNOWN_EXECUTION_ERRORS = new Map([
  ["RELEASE_NOT_READY", {
    status: "BLOCKED",
    resultCode: "RELEASE_NOT_READY",
    outcome: { result: "BLOCKED", resultCode: "RELEASE_NOT_READY" },
  }],
  ["GITHUB_RELEASE_UNAVAILABLE", {
    status: "FAILED",
    resultCode: "GITHUB_RELEASE_UNAVAILABLE",
    outcome: { result: "FAILED", resultCode: "GITHUB_RELEASE_UNAVAILABLE" },
  }],
  // Não é falha definitiva: há outra release de produção em andamento. Volta
  // a SCHEDULED (scheduled_at intacto, já no passado) para o próximo ciclo do
  // Cron tentar de novo.
  ["RELEASE_ALREADY_IN_PROGRESS", {
    status: "SCHEDULED",
    resultCode: "WAITING_FOR_ACTIVE_RELEASE",
    outcome: { result: "WAITING_FOR_ACTIVE_RELEASE" },
  }],
]);

async function handleExecutionResult(release, execResult) {
  if (execResult.ok) return persistDispatched(release, execResult);

  const known = KNOWN_EXECUTION_ERRORS.get(execResult.error);
  if (known) {
    await transitionRelease(release.id, {
      fromStatuses: ["VALIDATING"],
      status: known.status,
      resultCode: known.resultCode,
      event: { statusFrom: "VALIDATING", source: "executor" },
    });
    return known.outcome;
  }

  // RELEASE_STATUS_UNAVAILABLE, WORKFLOW_DISPATCH_FAILED ou qualquer resultado
  // ambíguo (rede, timeout): fail-closed. NÃO marca FAILED; a release segue
  // VALIDATING (já gravado pelo claim), sem nova escrita. Só a recuperação
  // stale, após o timeout, tenta de novo, sempre com idempotent=true.
  return { result: "DISPATCH_UNCERTAIN", resultCode: execResult.error || "UNKNOWN" };
}

// ───────────── ciclo ─────────────

// Escolhe o candidato do ciclo: a SCHEDULED vencida mais antiga ou, se não
// houver, uma VALIDATING parada. Devolve { unavailable: true } se o registro
// falhar.
async function pickCandidate() {
  const due = await findDueScheduledRelease(new Date().toISOString());
  if (!due.ok) return { unavailable: true };
  if (due.row) return { candidate: due.row };

  const staleBeforeIso = new Date(Date.now() - STALE_VALIDATING_MS).toISOString();
  const stale = await findStaleValidatingRelease(staleBeforeIso);
  if (!stale.ok) return { unavailable: true };
  return { candidate: stale.row };
}

async function runExecutorCycle(res) {
  const picked = await pickCandidate();
  if (picked.unavailable) return registryUnavailable(res);
  if (!picked.candidate) return json(res, 200, { ok: true, result: "NO_DUE_RELEASE" });

  const claim = await claimReleaseForValidation(picked.candidate);
  if (!claim.ok) {
    if (claim.claimLost) return json(res, 200, { ok: true, result: "CLAIM_LOST" });
    return registryUnavailable(res);
  }

  const release = claim.row;

  // Liga o aviso "Sistema em atualização" no PROD (RELEASE-AUTO-08), como no
  // caminho imediato (handlePromote em api/releases.js); sem isso a release
  // agendada disparava pelo Cron sem avisar ninguém. Fail-soft: se não ligar,
  // o dispatch segue (mesma regra de release-prod-manutencao.js). Quem desliga,
  // em ambos os caminhos, o responsável é o ciclo de status da release (reconcileReleaseGithub).
  await ligarManutencaoProd();

  const pedidoDeDisparo = { requestedTargetSha: release.target_sha, releaseId: release.id, idempotent: true };
  const execResult = await executeReleaseCandidate(pedidoDeDisparo);

  const outcome = await handleExecutionResult(release, execResult);
  return json(res, 200, { ok: true, releaseId: release.id, ...outcome });
}

export default async function handler(req, res) {
  const metodoPermitido = req.method === ALLOWED_METHODS;
  if (!metodoPermitido) {
    res.setHeader("Allow", String(ALLOWED_METHODS));
    return json(res, 405, { error: "method_not_allowed" });
  }


  const auth = checkAuth(req);
  if (auth.status !== 200) return json(res, auth.status, { ok: false, error: auth.error });

  return runExecutorCycle(res);
}
