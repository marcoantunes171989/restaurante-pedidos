// Acesso do servidor ao registro de publicações.
//
// Duas tabelas do Supabase, lidas e gravadas pela API REST com a chave de
// serviço: `app_release_runs` (uma linha por publicação) e
// `app_release_events` (linha do tempo, só de inclusão).
// Variáveis usadas: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY. A chave nunca
// sai deste módulo, nem para o navegador nem para os logs.

import crypto from "node:crypto";

const TABELA_RELEASES = "app_release_runs";
const TABELA_EVENTOS = "app_release_events";

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TAMANHO_MAX_ERRO = 240;
const TAMANHO_MAX_METADATA = 4000;

// Eventos da linha do tempo. Só existem os que algum caminho do servidor
// realmente grava.
const TIPOS_DE_EVENTO = new Set([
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

// Quem provocou a mudança de estado.
const ORIGENS_DE_EVENTO = new Set(["api", "executor", "github_reconcile"]);

// Estado inicial gravado na criação (não há estado anterior).
const EVENTO_DA_CRIACAO = new Map([
  ["REQUESTED", "RELEASE_REQUESTED"],
  ["SCHEDULED", "RELEASE_SCHEDULED"],
]);

// Estados aceitos numa transição. Aqui SCHEDULED só acontece ao devolver uma
// publicação que estava em validação para a fila.
const EVENTO_DA_TRANSICAO = new Map([
  ["SCHEDULED", "RELEASE_REQUEUED"],
  ["VALIDATING", "RELEASE_VALIDATION_STARTED"],
  ["DISPATCHED", "RELEASE_DISPATCHED"],
  ["RUNNING", "RELEASE_RUNNING"],
  ["SUCCEEDED", "RELEASE_SUCCEEDED"],
  ["FAILED", "RELEASE_FAILED"],
  ["BLOCKED", "RELEASE_BLOCKED"],
  ["CANCELED", "RELEASE_CANCELED"],
]);

const ESTADOS_FINAIS = ["SUCCEEDED", "FAILED", "BLOCKED", "CANCELED"];

// Estados em que a publicação ainda está em curso (impede abrir outra).
export const ACTIVE_RELEASE_STATUSES = ["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"];

// Dentre os ativos, os que ainda podem ser cancelados antes do disparo.
export const CANCELABLE_RELEASE_STATUSES = ACTIVE_RELEASE_STATUSES.slice(0, 3);

// Tamanho do histórico: padrão e teto.
const LIMITE_MAXIMO_DO_HISTORICO = 50;
const LIMITE_PADRAO_DO_HISTORICO = 20;
export const MAX_HISTORY_LIMIT = LIMITE_MAXIMO_DO_HISTORICO;
export const DEFAULT_HISTORY_LIMIT = LIMITE_PADRAO_DO_HISTORICO;

const ERRO_REGISTRO_INDISPONIVEL = "RELEASE_REGISTRY_UNAVAILABLE";

const urlDoSupabase = () => process.env.SUPABASE_URL || "";
const chaveDeServico = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const urlDoSupabaseNoFront = () => process.env.VITE_SUPABASE_URL || "";

const agoraIso = () => new Date().toISOString();

// Texto aparado e cortado em `max`; vazio vira null.
const textoCurto = (valor, max = 200) => {
  if (valor == null) return null;
  return String(valor).trim().slice(0, max) || null;
};

// Valor "falso" (vazio, undefined, 0) vira null.
const ouNulo = (valor) => valor || null;

// ───────────── chave de serviço e diagnóstico ─────────────

const HOST_SUPABASE = /^([a-z0-9-]{1,63})\.supabase\.co$/i;

// Só o identificador do projeto (a parte antes de ".supabase.co").
function identificadorDoProjeto(url) {
  if (typeof url !== "string" || !url) return null;
  let host;
  try {
    host = new URL(url.trim()).hostname;
  } catch {
    return null;
  }
  const achado = HOST_SUPABASE.exec(host);
  return achado ? achado[1].toLowerCase() : null;
}

const PREFIXO_CHAVE_SECRETA = "sb_secret_";
const FORMATO_JWT = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

// Conteúdo (segunda parte) de um JWT, ou null se não der para ler.
function lerConteudoDoJwt(token) {
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  try {
    const base64 = partes[1].replace(/-/g, "+").replace(/_/g, "/");
    const completo = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    return JSON.parse(Buffer.from(completo, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

// Diz que tipo de chave é, sem nunca expor o valor:
//   "secret"  chave nova (sb_secret_...), vai só em apikey
//   "legacy"  JWT antigo com role service_role, vai em apikey e Bearer
//   "invalid" qualquer outra coisa (nenhuma chamada é feita)
export function classifyServiceKey(key) {
  if (typeof key !== "string" || !key) return { kind: "invalid" };
  if (key.startsWith(PREFIXO_CHAVE_SECRETA)) return { kind: "secret", key };
  const ehJwtDeServico = FORMATO_JWT.test(key) && lerConteudoDoJwt(key)?.role === "service_role";
  return ehJwtDeServico ? { kind: "legacy", key } : { kind: "invalid" };
}

// Cabeçalhos das chamadas ao Supabase. Retorna null quando a chave não é de
// serviço: quem chama deve desistir sem fazer requisição.
export function buildServiceRoleHeaders({ json = false, prefer } = {}) {
  const { kind, key } = classifyServiceKey(chaveDeServico());
  if (kind === "invalid") return null;

  const cabecalhos = { apikey: key, Accept: "application/json" };
  if (kind === "legacy") cabecalhos.authorization = `Bearer ${key}`;
  if (json) cabecalhos["Content-Type"] = "application/json";
  if (prefer) cabecalhos.Prefer = prefer;
  return cabecalhos;
}

// Campos de diagnóstico comuns a qualquer etapa. Não incluem a chave, pedaço
// dela, cabeçalhos nem a URL inteira.
function camposBaseDoDiagnostico() {
  const chave = chaveDeServico();
  const url = urlDoSupabase();
  return {
    supabaseUrlConfigured: Boolean(url),
    serviceKeyConfigured: Boolean(chave),
    serviceKeyKind: chave ? classifyServiceKey(chave).kind : "missing",
    supabaseProjectRef: identificadorDoProjeto(url),
    viteSupabaseProjectRef: identificadorDoProjeto(urlDoSupabaseNoFront()),
  };
}

function montarDiagnostico(etapa, {
  requestAttempted,
  httpStatus = null,
  postgrestCode = null,
  networkError = null,
} = {}) {
  return {
    stage: etapa,
    requestAttempted,
    httpStatus,
    postgrestCode,
    networkError,
    ...camposBaseDoDiagnostico(),
  };
}

const FORMATO_CODIGO_POSTGREST = /^[A-Za-z0-9_-]{1,20}$/;

function codigoPostgrestSeguro(valor) {
  if (typeof valor !== "string") return null;
  const aparado = valor.trim();
  return FORMATO_CODIGO_POSTGREST.test(aparado) ? aparado : null;
}

// Diagnóstico da resposta, sem mensagem, detalhe, corpo ou credencial.
const diagnosticoDe = (resultado) =>
  resultado?.diagnostic || montarDiagnostico(null, { requestAttempted: false });

const falhaDoRegistro = (resultado) => ({
  ok: false,
  error: ERRO_REGISTRO_INDISPONIVEL,
  diagnostic: diagnosticoDe(resultado),
});

// ───────────── validação e formatação de valores ─────────────

export const isReleaseUuid = (value) => typeof value === "string" && FORMATO_UUID.test(value);

export function clampHistoryLimit(valorBruto) {
  const pedido = Number(valorBruto);
  const valido = Number.isFinite(pedido) && pedido > 0;
  return valido ? Math.min(MAX_HISTORY_LIMIT, Math.floor(pedido)) : DEFAULT_HISTORY_LIMIT;
}

// Trechos que nunca devem aparecer numa mensagem de erro: token Bearer, chave
// sk_live_ e JWT.
const PADROES_SENSIVEIS = [/Bearer\s+\S+/gi, /sk_live_\S+/gi, /eyJ[A-Za-z0-9_-]{10,}/g];

// Texto de erro curto, com Bearer, sk_live_ e JWT trocados por [redacted].
export const sanitizeErrorMessage = (value) => limparMensagemDeErro(value);

function limparMensagemDeErro(value) {
  const texto = textoCurto(value, TAMANHO_MAX_ERRO);
  if (!texto) return null;
  return PADROES_SENSIVEIS.reduce((atual, padrao) => atual.replace(padrao, "[redacted]"), texto);
}

// Forma que a API devolve ao navegador para uma linha de app_release_runs.
export function toPublicRelease(linhaDoBanco) {
  if (!linhaDoBanco) return null;
  const aplicadas = Array.isArray(linhaDoBanco.migrations_applied) ? linhaDoBanco.migrations_applied : [];
  const { id: releaseId, mode, status, base_sha: baseSha, target_sha: targetSha } = linhaDoBanco;
  const publica = {
    releaseId,
    mode,
    status,
    baseSha,
    targetSha,
    scheduledAt: ouNulo(linhaDoBanco.scheduled_at),
    workflowRunId: ouNulo(linhaDoBanco.workflow_run_id),
    githubRunId: linhaDoBanco.github_run_id ?? null,
    githubRunUrl: ouNulo(linhaDoBanco.github_run_url),
    vercelDeploymentId: ouNulo(linhaDoBanco.vercel_deployment_id),
    vercelDeploymentUrl: ouNulo(linhaDoBanco.vercel_deployment_url),
    requestedBy: { userId: ouNulo(linhaDoBanco.requested_by_user_id), email: ouNulo(linhaDoBanco.requested_by_email) },
    createdAt: ouNulo(linhaDoBanco.created_at),
    updatedAt: ouNulo(linhaDoBanco.updated_at),
    dispatchedAt: ouNulo(linhaDoBanco.dispatched_at),
    completedAt: ouNulo(linhaDoBanco.completed_at),
    canceledAt: ouNulo(linhaDoBanco.canceled_at),
    resultCode: ouNulo(linhaDoBanco.result_code),
    errorMessage: sanitizeErrorMessage(linhaDoBanco.error_message),
    migrationsApplied: aplicadas.map((item) => ({
      file: item.file,
      appliedAt: ouNulo(item.appliedAt),
      rolledBackAt: ouNulo(item.rolledBackAt),
    })),
  };
  return publica;
}

// JSON.stringify que devolve null em vez de lançar (referência circular, BigInt etc.).
const serializarOuNulo = (valor) => { try { return JSON.stringify(valor); } catch { return null; } };

// Metadata de evento: só objeto comum que vire JSON e caiba no limite. Nunca
// lança, para um defeito aqui não derrubar a mudança de estado.
function metadataSegura(metadata) {
  if (metadata == null || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const json = serializarOuNulo(metadata);
  if (!json || json.length > TAMANHO_MAX_METADATA) return null;
  return JSON.parse(json);
}

// ───────────── chamada à API REST ─────────────

// JSON.parse que devolve null em vez de lançar quando o texto não é JSON.
const lerJsonOuNulo = (texto) => { try { return JSON.parse(texto); } catch { return null; } };

// Lê o corpo da resposta como texto e tenta interpretar como JSON.
async function lerResposta(resposta) {
  const bruto = await resposta.text().catch(() => "");
  if (!bruto) return { body: null, raw: "" };
  return { body: lerJsonOuNulo(bruto), raw: bruto };
}

// O PostgREST devolve lista (return=representation) ou um objeto único.
function primeiraLinha(corpo) {
  if (Array.isArray(corpo)) return corpo[0] || null;
  return corpo && typeof corpo === "object" ? corpo : null;
}

// Violação de índice único: status 409 ou código 23505.
function ehConflitoDeUnicidade(status, corpo) {
  return status === 409 || (corpo?.code || corpo?.error) === "23505";
}

// Falha antes de enviar a requisição, indicando a etapa.
const falhaAntesDoEnvio = (etapa, detalhes) => ({
  ok: false,
  error: ERRO_REGISTRO_INDISPONIVEL,
  diagnostic: montarDiagnostico(etapa, detalhes),
});

async function chamarRest(consulta, { method = "GET", body, prefer, table = TABELA_RELEASES } = {}) {
  const base = urlDoSupabase();
  if (!base) return falhaAntesDoEnvio("SUPABASE_URL_MISSING", { requestAttempted: false });

  const cabecalhos = buildServiceRoleHeaders({ json: body !== undefined, prefer });
  if (!cabecalhos) return falhaAntesDoEnvio("SERVICE_KEY_INVALID", { requestAttempted: false });

  const erroDeRede = () => falhaAntesDoEnvio("FETCH_NETWORK_ERROR", { requestAttempted: true, networkError: true });

  const corpoDoPedido = body === undefined ? undefined : JSON.stringify(body);
  const resposta = await (async () => fetch(`${base}/rest/v1/${table}${consulta}`, { method, headers: cabecalhos, body: corpoDoPedido }))()
    .catch(() => null);
  if (!resposta) return erroDeRede();

  return resumirRespostaRest(resposta).catch(erroDeRede);
}

// Lê o corpo da resposta do PostgREST e monta o resultado com o diagnóstico sem segredos.
async function resumirRespostaRest(resposta) {
  const lida = await lerResposta(resposta);
  const diagnostic = montarDiagnostico("POSTGREST_RESPONSE", {
    requestAttempted: true,
    httpStatus: resposta.status,
    postgrestCode: codigoPostgrestSeguro(lida.body?.code),
  });
  return { ok: resposta.ok, status: resposta.status, body: lida.body, raw: lida.raw, diagnostic };
}

// ───────────── linha do tempo ─────────────

// Grava um evento na linha do tempo. Nunca lança: se falhar, a mudança de
// estado em app_release_runs já feita continua valendo. Só createRelease,
// transitionRelease e claimReleaseForValidation chamam esta função.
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
  const entradaValida =
    isReleaseUuid(releaseId) && TIPOS_DE_EVENTO.has(eventType) && ORIGENS_DE_EVENTO.has(source);
  if (!entradaValida) return { ok: false, error: "RELEASE_EVENT_INVALID_INPUT" };

  const resultado = await chamarRest("", {
    method: "POST",
    prefer: "return=minimal",
    table: TABELA_EVENTOS,
    body: {
      id: crypto.randomUUID(),
      release_id: releaseId,
      event_type: eventType,
      status_from: textoCurto(statusFrom, 40),
      status_to: textoCurto(statusTo, 40),
      actor_user_id: isReleaseUuid(actorUserId) ? actorUserId : null,
      actor_email: textoCurto(actorEmail, 160)?.toLowerCase() || null,
      source,
      message: sanitizeErrorMessage(message),
      metadata: metadataSegura(metadata),
    },
  });
  if (resultado.ok) return { ok: true };
  return { ok: false, error: "RELEASE_EVENT_WRITE_FAILED", diagnostic: diagnosticoDe(resultado) };
}

// ───────────── criar e consultar ─────────────

// Linha nova de app_release_runs a partir do pedido de criação.
function linhaDeCriacao(dados) {
  const { id, mode, baseSha: base_sha, targetSha: target_sha } = dados;
  return {
    id,
    mode,
    status: dados.status || "REQUESTED",
    base_sha,
    target_sha,
    scheduled_at: ouNulo(dados.scheduledAt),
    workflow_run_id: ouNulo(dados.workflowRunId),
    github_run_id: dados.githubRunId ?? null,
    github_run_url: ouNulo(dados.githubRunUrl),
    vercel_deployment_id: ouNulo(dados.vercelDeploymentId),
    vercel_deployment_url: ouNulo(dados.vercelDeploymentUrl),
    requested_by_user_id: ouNulo(dados.requestedByUserId),
    requested_by_email: ouNulo(dados.requestedByEmail),
    result_code: ouNulo(dados.resultCode),
    error_message: sanitizeErrorMessage(dados.errorMessage),
  };
}

export async function createRelease(pedidoDeCriacao) {
  const pedido = { method: "POST", prefer: "return=representation", body: linhaDeCriacao(pedidoDeCriacao) };
  const resultado = await chamarRest("", pedido);

  // Uma segunda publicação ativa fere o índice único: é conflito, não pane.
  const conflito = ehConflitoDeUnicidade(resultado.status, resultado.body);
  if (conflito) return { ok: false, conflict: true, error: "RELEASE_ALREADY_IN_PROGRESS" };
  if (!resultado.ok) return falhaDoRegistro(resultado);

  const linha = primeiraLinha(resultado.body);
  if (!linha?.id) return falhaDoRegistro(resultado);

  const tipoDoEvento = EVENTO_DA_CRIACAO.get(linha.status);
  if (tipoDoEvento) {
    await appendReleaseEvent({
      releaseId: linha.id,
      eventType: tipoDoEvento,
      statusFrom: null,
      statusTo: linha.status,
      actorUserId: ouNulo(linha.requested_by_user_id),
      actorEmail: ouNulo(linha.requested_by_email),
      source: "api",
    });
  }
  return { ok: true, row: linha };
}

const NAO_ENCONTRADA = { ok: false, error: "RELEASE_NOT_FOUND" };

export async function getRelease(idDaRelease) {
  if (!isReleaseUuid(idDaRelease)) return { ...NAO_ENCONTRADA };

  const resultado = await chamarRest(`?id=eq.${encodeURIComponent(idDaRelease)}&select=*&limit=1`);
  if (!resultado.ok) return falhaDoRegistro(resultado);

  const linha = primeiraLinha(resultado.body);
  return linha ? { ok: true, row: linha } : { ...NAO_ENCONTRADA };
}

export async function listReleases({ limit: limitePedido = DEFAULT_HISTORY_LIMIT } = {}) {
  const limite = clampHistoryLimit(limitePedido);
  const resultado = await chamarRest(`?select=*&order=created_at.desc&limit=${limite}`);
  if (!resultado.ok || !Array.isArray(resultado.body)) return falhaDoRegistro(resultado);
  return { ok: true, rows: resultado.body, limit: limite };
}

// Publicação em andamento, se houver. Aqui a falha não leva diagnóstico: quem
// chama só decide entre responder 503 e seguir em frente.
export const findActiveRelease = async () => {
  const consulta = `?status=in.(${ACTIVE_RELEASE_STATUSES.join(",")})&select=*&order=created_at.desc&limit=1`;
  const resultado = await chamarRest(consulta);
  if (!resultado.ok) return { ok: false, error: ERRO_REGISTRO_INDISPONIVEL };
  return { ok: true, row: primeiraLinha(resultado.body) };
};

// ───────────── alterar e mudar de estado ─────────────

// PATCH com filtro opcional pelos estados de origem. Se nenhuma linha for
// alterada (o estado já mudou), responde unchanged / RELEASE_STATUS_CONFLICT.
export async function updateRelease(idDaRelease, mudancas, { fromStatuses } = {}) {
  if (!isReleaseUuid(idDaRelease)) return { ...NAO_ENCONTRADA };

  const filtros = [`id=eq.${encodeURIComponent(idDaRelease)}`];
  const filtraPorOrigem = Array.isArray(fromStatuses) && fromStatuses.length > 0;
  if (filtraPorOrigem) filtros.push(`status=in.(${fromStatuses.join(",")})`);

  const alteracao = { ...mudancas, updated_at: mudancas.updated_at || agoraIso() };
  if (Object.prototype.hasOwnProperty.call(alteracao, "error_message")) {
    alteracao.error_message = sanitizeErrorMessage(alteracao.error_message);
  }

  const resultado = await chamarRest(`?${filtros.join("&")}`, { method: "PATCH", prefer: "return=representation", body: alteracao });
  if (!resultado.ok) return falhaDoRegistro(resultado);

  const linha = primeiraLinha(resultado.body);
  if (linha) return { ok: true, row: linha };
  return { ok: false, unchanged: true, error: "RELEASE_STATUS_CONFLICT" };
}

// Leva a publicação para `status` (vinda de `fromStatuses`) e carimba as datas
// que cabem: envio, cancelamento e conclusão. Com `event` e a mudança de fato
// feita, grava o evento; uma repetição que não casa com fromStatuses não gera
// evento duplicado.
export async function transitionRelease(id, pedidoDeTransicao = {}) {
  const { fromStatuses, status, resultCode = null, errorMessage = null, extra = {}, event = null } = pedidoDeTransicao;
  const alteracao = { status, result_code: resultCode, error_message: errorMessage, ...extra };
  if (status === "DISPATCHED" && !alteracao.dispatched_at) alteracao.dispatched_at = agoraIso();
  if (status === "CANCELED" && !alteracao.canceled_at) alteracao.canceled_at = agoraIso();
  if (ESTADOS_FINAIS.includes(status) && !alteracao.completed_at) alteracao.completed_at = agoraIso();

  const resultado = await updateRelease(id, alteracao, { fromStatuses });

  const tipoDoEvento = resultado.ok && event ? EVENTO_DA_TRANSICAO.get(status) : undefined;
  if (tipoDoEvento) {
    await appendReleaseEvent({
      releaseId: id,
      eventType: tipoDoEvento,
      statusFrom: event.statusFrom ?? null,
      statusTo: status,
      actorUserId: event.actorUserId ?? null,
      actorEmail: event.actorEmail ?? null,
      source: event.source,
      message: event.message ?? null,
      metadata: event.metadata ?? null,
    });
  }
  return resultado;
}

// ───────────── candidatas do agendador ─────────────
// O agendador (Supabase Cron → /api/releases-executor) usa só colunas que já
// existem: mode, status, scheduled_at e updated_at.

// Primeira linha de uma busca de candidata (o executor trata uma por chamada).
async function buscarCandidata(consulta) {
  const resultado = await chamarRest(consulta);
  if (!resultado.ok) return falhaDoRegistro(resultado);
  return { ok: true, row: primeiraLinha(resultado.body) };
}

// Publicação agendada cuja hora já passou; a mais antiga primeiro.
export async function findDueScheduledRelease(agoraIsoTexto) {
  return buscarCandidata(
    `?mode=eq.scheduled&status=eq.SCHEDULED&scheduled_at=lte.${encodeURIComponent(agoraIsoTexto)}&select=*&order=scheduled_at.asc&limit=1`,
  );
}

// Publicação presa em VALIDATING há mais tempo que o limite (o claim se
// perdeu com uma execução interrompida). O executor a retoma com
// idempotent=true, em vez de ela ficar parada para sempre.
export async function findStaleValidatingRelease(staleBeforeIso) {
  return buscarCandidata(
    `?mode=eq.scheduled&status=eq.VALIDATING&updated_at=lte.${encodeURIComponent(staleBeforeIso)}&select=*&order=updated_at.asc&limit=1`,
  );
}

// Reserva atômica de uma candidata lida pelas buscas acima: o PATCH só vale se
// id, status e updated_at ainda forem os lidos. Se outro executor chegou
// antes, updated_at mudou, nenhuma linha é alterada e a resposta é claimLost
// (nenhuma chamada ao GitHub). Serve para SCHEDULED → VALIDATING e para
// renovar um VALIDATING parado.
export async function claimReleaseForValidation(release) {
  const dadosCompletos =
    release && isReleaseUuid(release.id) && release.status && release.updated_at;
  if (!dadosCompletos) return { ok: false, error: "RELEASE_NOT_FOUND" };

  const filtros = [
    `id=eq.${encodeURIComponent(release.id)}`,
    `status=eq.${encodeURIComponent(release.status)}`,
    `updated_at=eq.${encodeURIComponent(release.updated_at)}`,
  ];
  const reserva = { status: "VALIDATING", updated_at: agoraIso() };
  const resultado = await chamarRest(`?${filtros.join("&")}`, { method: "PATCH", prefer: "return=representation", body: reserva });
  if (!resultado.ok) return falhaDoRegistro(resultado);

  const linha = primeiraLinha(resultado.body);
  if (!linha) return { ok: false, claimLost: true, error: "CLAIM_LOST" };

  // Renovar um VALIDATING parado continua o mesmo ciclo de validação, então só
  // há evento quando a publicação ainda não estava em VALIDATING.
  if (release.status !== "VALIDATING") {
    await appendReleaseEvent({
      releaseId: linha.id,
      eventType: "RELEASE_VALIDATION_STARTED",
      statusFrom: release.status,
      statusTo: "VALIDATING",
      source: "executor",
    });
  }
  return { ok: true, row: linha };
}
