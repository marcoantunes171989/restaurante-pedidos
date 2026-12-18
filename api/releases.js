// Função serverless /api/releases (RELEASE-AUTO-04).
//
// Painel de controle das publicações da homologação para a produção. Aceita
// só POST, com Bearer e Super Admin (mesma condição de api/ambientes.js).
//
// Ações:
//   preflight      compara HML e PROD no GitHub (somente leitura).
//   promote        valida, ensaia e aplica as migrations no PROD, liga o aviso
//                  de manutenção e dispara o workflow_dispatch do GitHub
//                  Actions. Esta função NÃO atualiza a main (sem PATCH em
//                  refs, push nem Contents API).
//   schedule       (RELEASE-AUTO-06B) refaz o preflight e grava a publicação
//                  como mode=scheduled / status=SCHEDULED. A reserva e o
//                  disparo de verdade ficam em /api/releases-executor,
//                  chamado pelo Supabase Cron (HML).
//   cancel         encerra só no registro uma publicação agendada pendente;
//                  não chama serviço externo.
//   history, status, migration_sql   leituras do registro e do GitHub.
//
// A automação de banco continua bloqueada (DATABASE_STATUS).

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

const METODOS_PERMITIDOS = "OPTIONS, POST";
const CONFIRMA_PROMOVER = "PROMOVER";
const CONFIRMA_AGENDAR = "AGENDAR";
const CONFIRMA_CANCELAR = "CANCELAR";

const urlDoSupabase = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const chaveDeServico = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const agoraIso = () => new Date().toISOString();
const statusDoBanco = () => DATABASE_STATUS;

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(corpo));
}

// Erro padrão: { ok: false, error, action, ...extras }.
const recusar = (res, status, erro, acao, extras = {}) =>
  responder(res, status, { ok: false, error: erro, action: acao, ...extras });

// ───────────── sessão e permissão ─────────────

// Dados do operador que vêm do token: e-mail em minúsculas e id (se for UUID).
function operadorDoUsuario(usuario) {
  const email = clean(usuario?.email, 160)?.toLowerCase() || null;
  const userId = isReleaseUuid(usuario?.id) ? usuario.id : null;
  return { userId, email };
}

// Descobre quem é o dono do token no Auth do Supabase. Devolve { user } ou
// { failure } já com status e mensagem.
async function buscarUsuarioDaSessao(token) {
  let resposta;
  try {
    resposta = await fetch(`${urlDoSupabase()}/auth/v1/user`, {
      headers: { apikey: chaveDeServico(), authorization: `Bearer ${token}` },
    });
    if (!resposta.ok) return { failure: { status: 401, error: "Token inválido." } };
    return { user: await resposta.json() };
  } catch {
    return { failure: { status: 500, error: "Erro interno ao validar sessão." } };
  }
}

// Perfil do operador em tab_usuarios, pelo e-mail. No ilike "_" e "%" são
// curingas: sem escapar, um e-mail parecido casaria com o de outra pessoa.
async function buscarPerfilDoOperador(email) {
  const filtro = encodeURIComponent(email.replace(/[\\%_*]/g, "\\$&"));
  const falha = { failure: { status: 500, error: "Erro interno ao validar operador." } };
  try {
    const resposta = await fetch(
      `${urlDoSupabase()}/rest/v1/tab_usuarios?email=ilike.${filtro}&select=ativo,super_admin,loja_id,ids_acesso&limit=1`,
      { headers: { apikey: chaveDeServico(), authorization: `Bearer ${chaveDeServico()}` } },
    );
    if (!resposta.ok) return falha;
    const linhas = await resposta.json();
    return { profile: linhas?.[0] };
  } catch {
    return falha;
  }
}

// Super Admin: super_admin === true, ou conta sem loja própria cujo ids_acesso
// contém "admin" (mesma regra de api/ambientes.js). Nenhuma marca vinda do
// front vale.
function ehSuperAdmin(perfil) {
  if (perfil.super_admin === true) return true;
  const semLoja = perfil.loja_id == null;
  return semLoja && Array.isArray(perfil.ids_acesso) && perfil.ids_acesso.includes("admin");
}

// Resolve a requisição em { status: 200, operator } ou { status, error }.
async function conferirAcesso(req) {
  const cabecalho = req.headers.authorization || req.headers.Authorization || "";
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
  if (!token) return { status: 401, error: "Token ausente." };
  if (!chaveDeServico() || !urlDoSupabase()) {
    return { status: 500, error: "Configuração do servidor indisponível." };
  }

  const sessao = await buscarUsuarioDaSessao(token);
  if (sessao.failure) return sessao.failure;

  const operador = operadorDoUsuario(sessao.user);
  if (!operador.email) return { status: 401, error: "Token inválido." };

  const encontrado = await buscarPerfilDoOperador(operador.email);
  if (encontrado.failure) return encontrado.failure;

  const perfil = encontrado.profile;
  const autorizado = perfil && perfil.ativo !== false && ehSuperAdmin(perfil);
  if (!autorizado) return { status: 403, error: "Acesso restrito ao Super Admin." };
  return { status: 200, operator: operador };
}

// Aceita corpo vazio ({}), JSON em texto ou objeto já lido; qualquer outra
// coisa (lista, valor solto, JSON quebrado) é recusada.
function lerCorpo(req) {
  const bruto = req.body;
  if (bruto == null || bruto === "") return { ok: true, body: {} };

  let corpo = bruto;
  if (typeof bruto === "string") {
    try {
      corpo = JSON.parse(bruto);
    } catch {
      return { ok: false };
    }
  }
  const objetoComum = corpo != null && typeof corpo === "object" && !Array.isArray(corpo);
  return objetoComum ? { ok: true, body: corpo } : { ok: false };
}

// ───────────── partes comuns das respostas ─────────────

// Diagnóstico de quando o registro não responde. O normal vem pronto de
// server/release-store.js (sem mensagem, detalhe, corpo, URL inteira,
// cabeçalhos nem credenciais); este é o valor quando não veio nenhum.
const diagnosticoVazio = () => ({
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

const diagnosticoDoRegistro = (resultado) => resultado?.diagnostic || diagnosticoVazio();

function corpoNaoPronto(preflight, acao = "promote") {
  return {
    ok: false,
    error: "RELEASE_NOT_READY",
    action: acao,
    releaseReady: false,
    source: preflight.source,
    destination: preflight.destination,
    compare: preflight.compare,
    targetSha: preflight.targetSha,
    requestedTargetSha: preflight.requestedTargetSha,
    commits: preflight.commits,
    filesChanged: preflight.filesChanged,
    blockers: preflight.blockers,
    database: statusDoBanco(),
    generatedAt: preflight.generatedAt || agoraIso(),
  };
}

// Registro fora do ar: 503 com o diagnóstico da etapa que falhou.
const registroIndisponivel = (res, acao, resultado) =>
  recusar(res, 503, "RELEASE_REGISTRY_UNAVAILABLE", acao, {
    registryDiagnostic: diagnosticoDoRegistro(resultado),
  });

// Confere a confirmação digitada e o commit pedido (comum a promote e a
// schedule). Se algo faltar, já responde 409 e devolve null; senão devolve o
// hash limpo.
function lerAlvoConfirmado(corpo, res, { confirmacao, erroDaConfirmacao, acao }) {
  if (corpo.confirmation !== confirmacao) {
    recusar(res, 409, erroDaConfirmacao, acao);
    return null;
  }
  const hashPedido = clean(corpo.targetSha, 64);
  if (!SHA_RE.test(hashPedido || "")) {
    recusar(res, 409, "TARGET_SHA_REQUIRED", acao);
    return null;
  }
  return hashPedido;
}

// ───────────── promote ─────────────

const ESTADOS_QUE_PODEM_FALHAR = ["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"];

async function registrarFalha(releaseId, { status = "FAILED", resultCode, errorMessage, extra } = {}) {
  await transitionRelease(releaseId, {
    fromStatuses: [...ESTADOS_QUE_PODEM_FALHAR],
    status,
    resultCode,
    errorMessage,
    ...(extra ? { extra } : {}),
  });
}

const STATUS_HTTP_DO_PROMOVER = new Map([
  ["RELEASE_NOT_READY", 409],
  ["GITHUB_RELEASE_UNAVAILABLE", 503],
  ["RELEASE_STATUS_UNAVAILABLE", 503],
  ["RELEASE_ALREADY_IN_PROGRESS", 409],
]);

const statusHttpDoErro = (erro) => STATUS_HTTP_DO_PROMOVER.get(erro) ?? 502;

// Como a publicação fica no registro quando o disparo falha.
function estadoAposFalhaDoDisparo(erro) {
  if (erro === "RELEASE_ALREADY_IN_PROGRESS" || erro === "RELEASE_NOT_READY") {
    return { status: "BLOCKED", resultCode: erro };
  }
  return { status: "FAILED", resultCode: erro || "WORKFLOW_DISPATCH_FAILED" };
}

// Aplica as migrations no PROD (RELEASE-AUTO-07), uma transação por arquivo.
// Se uma falhar, as já aplicadas nesta tentativa são revertidas antes de
// devolver o erro. Devolve { blocked: true } (resposta já enviada) quando o
// promover deve parar aqui, ou { applied } com as migrations aplicadas.
async function aplicarOuBloquear(res, releaseId, migrations) {
  const aplicacao = await aplicarMigrationsDaRelease(migrations);
  if (!aplicacao.ok) {
    const reverteuTudo = aplicacao.rollbackOk !== false;
    const mensagem = reverteuTudo
      ? `Migration ${aplicacao.file} falhou; as já aplicadas nesta tentativa foram revertidas no PROD.`
      : `Migration ${aplicacao.file} falhou e não foi possível reverter tudo no PROD — confira manualmente.`;
    await transitionRelease(releaseId, {
      fromStatuses: ["REQUESTED"],
      status: "BLOCKED",
      resultCode: aplicacao.error,
      errorMessage: mensagem,
      extra: { migrations_applied: aplicacao.migrationsApplied },
    });
    await desligarManutencaoProd();
    responder(res, 409, {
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
// houver), marca a publicação, desliga o aviso e responde.
async function encerrarPromocaoComFalha(res, releaseId, resultado, migrationsAplicadas) {
  const estado = estadoAposFalhaDoDisparo(resultado.error);
  if (migrationsAplicadas.length > 0) {
    const reversao = await reverterMigrationsAplicadas(migrationsAplicadas);
    estado.resultCode = reversao.ok ? "WORKFLOW_FAILED_DB_ROLLED_BACK" : "WORKFLOW_FAILED_DB_ROLLBACK_FAILED";
    estado.errorMessage = reversao.ok
      ? "O disparo da publicação falhou; as migrations aplicadas foram revertidas no PROD."
      : "O disparo da publicação falhou e não foi possível reverter todas as migrations no PROD — confira manualmente.";
    estado.extra = { migrations_applied: reversao.migrationsApplied };
  }
  await registrarFalha(releaseId, estado);
  await desligarManutencaoProd();

  const statusHttp = statusHttpDoErro(resultado.error);
  if (resultado.error === "RELEASE_NOT_READY") {
    return responder(res, statusHttp, corpoNaoPronto(resultado.preflight, "promote"));
  }
  return recusar(res, statusHttp, resultado.error || "WORKFLOW_DISPATCH_FAILED", "promote");
}

async function tratarPromover(corpo, res, operador) {
  const hashPedido = lerAlvoConfirmado(corpo, res, {
    confirmacao: CONFIRMA_PROMOVER,
    erroDaConfirmacao: "PROMOTION_CONFIRMATION_REQUIRED",
    acao: "promote",
  });
  if (!hashPedido) return;

  const preflight = await runPreflight(hashPedido);
  if (!isReleaseReady(preflight, hashPedido)) {
    return responder(res, 409, corpoNaoPronto(preflight, "promote"));
  }

  // Resolve o SQL (e o rollback) de cada migration ANTES de mexer em qualquer
  // coisa: bloqueia cedo se faltar o bloco "-- Rollback:" ou se o GitHub não
  // responder.
  const resolucao = await resolverMigrationsParaAutomacao(preflight.migrations, preflight.targetSha);
  if (!resolucao.ok) {
    return recusar(res, 409, resolucao.error, "promote", {
      file: resolucao.file || null,
      detail: resolucao.detail || null,
    });
  }

  // Ensaio geral no PROD (migration 294): todas as pendentes e os rollbacks
  // numa transação sempre desfeita. Se falhar, nada mudou e a tela mostra o
  // motivo.
  const simulacao = await simularMigrationsDaRelease(resolucao.migrations);
  if (!simulacao.ok) {
    return recusar(res, 409, simulacao.error || "SIMULACAO_FALHOU", "promote", {
      file: simulacao.file || null,
      fase: simulacao.fase || null,
      detail: simulacao.detail || null,
    });
  }

  // Ninguém pode estar usando a produção durante a atualização.
  const producao = await checarProducao();
  if (!producao.ok) return recusar(res, 503, producao.error || "PROD_CHECK_UNAVAILABLE", "promote");
  if (producao.online > 0) return recusar(res, 409, "USERS_ONLINE", "promote", { online: producao.online });

  // Liga o aviso "Sistema em atualização" no PROD (RELEASE-AUTO-08): cobre o
  // intervalo entre a checagem acima e o fim do deploy. É uma camada extra de
  // experiência (a garantia principal é o checarProducao); se falhar, a
  // publicação segue sem o aviso.
  await ligarManutencaoProd();

  // Uma atualização anterior interrompida (conexão, reinício) pode ter ficado
  // presa em REQUESTED; destrava antes de criar esta, para um incidente antigo
  // nunca bloquear a tentativa nova.
  await destravarReleaseInterrompida();

  const releaseId = crypto.randomUUID();
  const criada = await createRelease({
    id: releaseId,
    mode: "immediate",
    status: "REQUESTED",
    baseSha: preflight.destination.sha,
    targetSha: preflight.source.sha,
    requestedByUserId: operador?.userId || null,
    requestedByEmail: operador?.email || null,
  });
  if (criada.conflict) {
    // Outra publicação está em andamento: o aviso de manutenção é dela.
    return recusar(res, 409, "RELEASE_ALREADY_IN_PROGRESS", "promote");
  }
  if (!criada.ok) {
    await desligarManutencaoProd();
    return registroIndisponivel(res, "promote", criada);
  }

  // Sem SQL pendente, não chama o PROD à toa.
  let migrationsAplicadas = [];
  if (resolucao.migrations.length > 0) {
    const aplicacao = await aplicarOuBloquear(res, releaseId, resolucao.migrations);
    if (aplicacao.blocked) return;
    migrationsAplicadas = aplicacao.applied;
  }

  const resultado = await executeReleaseCandidate({ requestedTargetSha: hashPedido, releaseId });
  if (!resultado.ok) return encerrarPromocaoComFalha(res, releaseId, resultado, migrationsAplicadas);

  await transitionRelease(releaseId, {
    fromStatuses: ["REQUESTED"],
    status: "DISPATCHED",
    extra: {
      github_run_id: resultado.githubRunId ?? null,
      github_run_url: resultado.githubRunUrl || null,
    },
  });

  return responder(res, 202, {
    ok: true,
    action: "promote",
    status: "DISPATCHED",
    releaseId,
    baseSha: resultado.baseSha,
    targetSha: resultado.targetSha,
    workflow: resultado.workflow,
    database: statusDoBanco(),
    generatedAt: agoraIso(),
  });
}

// ───────────── schedule ─────────────

// RELEASE-AUTO-06B: grava a publicação direto como mode=scheduled /
// SCHEDULED. A reserva atômica e o disparo idempotente do GitHub ficam em
// /api/releases-executor (Supabase Cron). Aqui só há o preflight de leitura.
async function tratarAgendar(corpo, res, operador) {
  const hashPedido = lerAlvoConfirmado(corpo, res, {
    confirmacao: CONFIRMA_AGENDAR,
    erroDaConfirmacao: "SCHEDULE_CONFIRMATION_REQUIRED",
    acao: "schedule",
  });
  if (!hashPedido) return;

  const horario = parseScheduledAt(corpo.scheduledAt);
  if (!horario.ok) return recusar(res, 409, "INVALID_SCHEDULE_TIME", "schedule");

  const preflight = await runPreflight(hashPedido);
  if (!isReleaseReady(preflight, hashPedido)) {
    return responder(res, 409, corpoNaoPronto(preflight, "schedule"));
  }

  // O executor agendado só publica o código, não roda migrations no PROD.
  const temMigrationDeProd = (preflight.migrations || []).some((item) => item.escopo !== "hml");
  if (temMigrationDeProd) return recusar(res, 409, "SCHEDULE_WITH_MIGRATIONS", "schedule");

  const baseSha = preflight.destination.sha;
  const targetSha = preflight.source.sha;
  const releaseId = crypto.randomUUID();

  const criada = await createRelease({
    id: releaseId,
    mode: "scheduled",
    status: "SCHEDULED",
    baseSha,
    targetSha,
    scheduledAt: horario.utc,
    requestedByUserId: operador?.userId || null,
    requestedByEmail: operador?.email || null,
  });
  if (criada.conflict) return recusar(res, 409, "RELEASE_ALREADY_IN_PROGRESS", "schedule");
  if (!criada.ok) return registroIndisponivel(res, "schedule", criada);

  return responder(res, 202, {
    ok: true,
    action: "schedule",
    status: "SCHEDULED",
    releaseId,
    baseSha,
    targetSha,
    scheduledAtUtc: horario.utc,
    displayTimezone: DISPLAY_TIMEZONE,
    database: statusDoBanco(),
    generatedAt: agoraIso(),
  });
}

// ───────────── cancel ─────────────

// Resposta de publicação cancelada (serve para a que já estava cancelada e
// para a que acabou de ser).
const responderCancelada = (res, releaseId, linha) =>
  responder(res, 200, {
    ok: true,
    action: "cancel",
    status: "CANCELED",
    releaseId,
    release: toPublicRelease(linha),
    database: statusDoBanco(),
    generatedAt: agoraIso(),
  });

// O cancelamento é só local: a mudança de status é o único efeito real (não
// existe mais orquestrador externo para avisar — RELEASE-AUTO-06A).
async function tratarCancelar(corpo, res) {
  if (corpo.confirmation !== CONFIRMA_CANCELAR) {
    return recusar(res, 409, "CANCEL_CONFIRMATION_REQUIRED", "cancel");
  }

  const releaseId = clean(corpo.releaseId, 80);
  if (!isReleaseUuid(releaseId)) return recusar(res, 404, "RELEASE_NOT_FOUND", "cancel");

  const lida = await getRelease(releaseId);
  if (!lida.ok || !lida.row) return recusar(res, 404, "RELEASE_NOT_FOUND", "cancel");

  const linha = lida.row;
  if (linha.status === "CANCELED") return responderCancelada(res, releaseId, linha);

  const podeCancelar = linha.mode === "scheduled" && CANCELABLE_RELEASE_STATUSES.includes(linha.status);
  if (!podeCancelar) return recusar(res, 409, "RELEASE_NOT_CANCELABLE", "cancel", { status: linha.status });

  const cancelada = await transitionRelease(releaseId, {
    fromStatuses: CANCELABLE_RELEASE_STATUSES,
    status: "CANCELED",
    resultCode: "CANCELED_BY_OPERATOR",
  });
  if (!cancelada.ok) return recusar(res, 409, "RELEASE_NOT_CANCELABLE", "cancel");

  return responderCancelada(res, releaseId, cancelada.row);
}

// ───────────── history, status e migration_sql ─────────────

async function tratarHistorico(corpo, res) {
  const limite = clampHistoryLimit(corpo.limit);
  const lista = await listReleases({ limit: limite });
  if (!lista.ok) return registroIndisponivel(res, "history", lista);

  return responder(res, 200, {
    ok: true,
    action: "history",
    limit: lista.limit,
    items: lista.rows.map(toPublicRelease),
    database: statusDoBanco(),
    generatedAt: agoraIso(),
  });
}

async function tratarStatus(corpo, res) {
  const releaseId = clean(corpo.releaseId, 80);
  if (releaseId && !isReleaseUuid(releaseId)) return recusar(res, 404, "RELEASE_NOT_FOUND", "status");

  // Destrava antes de ler uma publicação presa em REQUESTED por interrupção:
  // assim ela some do "em andamento" no próximo ciclo de consulta, sem o
  // operador precisar tentar publicar de novo.
  await destravarReleaseInterrompida();

  let publicacao = null;
  if (releaseId) {
    const lida = await getRelease(releaseId);
    if (!lida.ok || !lida.row) return recusar(res, 404, "RELEASE_NOT_FOUND", "status");
    const sincronizada = await reconcileReleaseGithub(lida.row);
    publicacao = sincronizada.row || lida.row;
  }

  const ativa = await findActiveRelease();
  if (!ativa.ok) return recusar(res, 503, "RELEASE_REGISTRY_UNAVAILABLE", "status");
  const publicacaoAtiva = toPublicRelease(ativa.row);

  if (!releaseId) {
    return responder(res, 200, {
      ok: true,
      action: "status",
      activeRelease: publicacaoAtiva,
      database: statusDoBanco(),
      generatedAt: agoraIso(),
    });
  }

  return responder(res, 200, {
    ok: true,
    action: "status",
    releaseId,
    status: publicacao.status,
    release: toPublicRelease(publicacao),
    activeRelease: publicacaoAtiva,
    database: statusDoBanco(),
    generatedAt: agoraIso(),
  });
}

const STATUS_HTTP_DA_MIGRATION = new Map([
  ["MIGRATION_INVALIDA", 400],
  ["MIGRATION_NAO_ENCONTRADA", 404],
]);

// Script de uma migration no commit da homologação (para rodar à mão no PROD).
async function tratarSqlDaMigration(corpo, res) {
  const arquivo = clean(corpo.file, 120);
  const hash = clean(corpo.targetSha, 64);
  const lida = await lerMigrationNoSha(arquivo, hash);
  if (!lida.ok) {
    return recusar(res, STATUS_HTTP_DA_MIGRATION.get(lida.error) ?? 503, lida.error, "migration_sql");
  }
  return responder(res, 200, { ok: true, action: "migration_sql", file: lida.file, targetSha: lida.sha, sql: lida.sql });
}

// ───────────── preflight ─────────────

async function tratarPreflight(corpo, res) {
  const resultado = await runPreflight(clean(corpo.targetSha, 64));
  const producao = await checarProducao();
  const prodCheck = producao.ok
    ? { ok: true, online: producao.online, emManutencao: producao.emManutencao, checkedAt: producao.checkedAt }
    : { ok: false, error: producao.error || "PROD_CHECK_UNAVAILABLE" };
  return responder(res, 200, { ...resultado, prodCheck });
}

// ───────────── entrada da função ─────────────

// ação → tratador (corpo, res, operador); os que não precisam do operador
// simplesmente o ignoram.
const TRATADORES = new Map([
  ["cancel", tratarCancelar],
  ["history", tratarHistorico],
  ["status", tratarStatus],
  ["schedule", tratarAgendar],
  ["promote", tratarPromover],
  ["migration_sql", tratarSqlDaMigration],
  ["preflight", tratarPreflight],
]);

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Allow", METODOS_PERMITIDOS);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    res.setHeader("Access-Control-Allow-Methods", METODOS_PERMITIDOS);
    return res.end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", METODOS_PERMITIDOS);
    return responder(res, 405, { error: "method_not_allowed" });
  }

  const acesso = await conferirAcesso(req);
  if (acesso.status !== 200) return responder(res, acesso.status, { error: acesso.error });

  const lido = lerCorpo(req);
  if (!lido.ok) return responder(res, 400, { error: "body_invalido" });

  const tratar = TRATADORES.get(clean(lido.body.action, 40));
  if (!tratar) return responder(res, 400, { error: "action_invalida" });
  return tratar(lido.body, res, acesso.operator);
}
