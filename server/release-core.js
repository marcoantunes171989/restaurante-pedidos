// Núcleo do servidor para publicar a homologação em produção.
//
// Quem usa: a conferência prévia (preflight), a publicação imediata e o
// executor das publicações agendadas. Nenhuma credencial sai daqui para o
// navegador.

import { randomUUID } from "node:crypto";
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

// Estado da automação de banco informado ao painel: bloqueada enquanto a base de
// migrations do PROD não for confiável.
export const DATABASE_STATUS = { automation: "blocked", reason: "PROD_MIGRATION_BASELINE_UNTRUSTED" };

const FUSO_DE_EXIBICAO = "America/Sao_Paulo";
const CONFIRMACAO_DO_WORKFLOW = "DEPLOY-PROD";
const ARQUIVO_DO_WORKFLOW_DE_PRODUCAO = "vercel-production-deploy.yml";
export const DISPLAY_TIMEZONE = FUSO_DE_EXIBICAO;
export const WORKFLOW_CONFIRMATION = CONFIRMACAO_DO_WORKFLOW;
export const PRODUCTION_WORKFLOW = ARQUIVO_DO_WORKFLOW_DE_PRODUCAO;
export const MIN_SCHEDULE_LEAD_MS = 5 * 60_000;
// Hash de commit completo: 40 caracteres hexadecimais em minúsculas.
export const SHA_RE = new RegExp(`^[0-9a-f]{${40}}$`);

const DONO_DO_REPOSITORIO = "marcoantunes171989";
const NOME_DO_REPOSITORIO = "restaurante-pedidos";
// Fluxo de publicação: a homologação (head) avança sobre a main (base, a produção).
const BRANCH_DE_ORIGEM = "homologacao";
const BRANCH_DE_DESTINO = "main";
export const GITHUB_HEAD_BRANCH = BRANCH_DE_ORIGEM;
export const GITHUB_BASE_BRANCH = BRANCH_DE_DESTINO;
const URL_API_GITHUB = "https://api.github.com";
const PRAZO_GITHUB_MS = 7000;
const MAX_ITENS_GITHUB = 100;
const RUN_ATIVO = new Set(["queued", "in_progress", "waiting"]);
const FORMATO_DATA_COM_FUSO =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

const CAMINHO_REPO = `/repos/${DONO_DO_REPOSITORIO}/${NOME_DO_REPOSITORIO}`;
const CAMINHO_WORKFLOW = `${CAMINHO_REPO}/actions/workflows/${PRODUCTION_WORKFLOW}`;

const tokenDeLeitura = () => process.env.GITHUB_READ_TOKEN || "";
const tokenDePublicacao = () => process.env.GITHUB_RELEASE_TOKEN || "";

// Texto aparado e cortado em `max`; vazio ou ausente vira null.
export const clean = (valor, max = 200) => {
  if (valor == null) return null;
  return String(valor).trim().slice(0, max) || null;
};

// ───────────── chamadas ao GitHub ─────────────

// Lê o corpo da resposta como JSON. `parseError` indica texto ilegível ou JSON
// inválido; corpo vazio devolve body null sem erro.
async function lerCorpoDoGithub(resposta) {
  let texto = "";
  let erroDeLeitura = false;
  try {
    texto = await resposta.text();
  } catch {
    erroDeLeitura = true;
  }
  if (!texto) return { body: null, parseError: erroDeLeitura };

  try {
    return { body: JSON.parse(texto), parseError: erroDeLeitura };
  } catch {
    return { body: null, parseError: true };
  }
}

const TIPO_ACEITO_PELO_GITHUB = "application/vnd.github+json";
const VERSAO_DA_API_DO_GITHUB = "2022-11-28";

const CABECALHOS_FIXOS_DO_GITHUB = {
  Accept: TIPO_ACEITO_PELO_GITHUB,
  "X-GitHub-Api-Version": VERSAO_DA_API_DO_GITHUB,
  "User-Agent": `PedidoPrime-Releases/${"1.0"}`,
};

// Chamada à API do GitHub com prazo máximo. Nunca lança: a falha vem como
// { ok: false, status: 0, timeout } ou { ok: false, status: 0, networkError }.
function pedidoAoGithub({ token, method, body, signal }) {
  const headers = { Authorization: `Bearer ${token}`, ...CABECALHOS_FIXOS_DO_GITHUB };
  const temCorpo = body !== undefined;
  if (temCorpo) headers["Content-Type"] = "application/json";
  return { method, signal, headers, body: temCorpo ? JSON.stringify(body) : undefined };
}

async function chamarGithub(caminho, { token, method = "GET", body } = {}) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), PRAZO_GITHUB_MS);
  const falhaDeChamada = (erro) => ({
    ok: false,
    status: 0,
    ...(erro?.name === "AbortError" ? { timeout: true } : { networkError: true }),
  });
  const chamada = (async () => {
    const pedido = pedidoAoGithub({ token, method, body, signal: controle.signal });
    const resposta = await fetch(`${URL_API_GITHUB}${caminho}`, pedido);
    const { body: corpo, parseError } = await lerCorpoDoGithub(resposta);
    return { ok: resposta.ok, status: resposta.status, body: corpo, parseError };
  })();
  return chamada.catch(falhaDeChamada).finally(() => clearTimeout(relogio));
}

const lerDoGithub = (caminho, token) => chamarGithub(caminho, { token, method: "GET" });

// Resposta aproveitável: HTTP ok, JSON legível e no formato esperado.
const respostaServe = (resultado, formatoOk) =>
  resultado.ok && !resultado.parseError && formatoOk(resultado.body);

// ───────────── migrations pendentes ─────────────

export const MIGRATION_FILE_RE = /^\d{3,4}_[a-z0-9_-]{1,80}\.sql$/;
const PASTA_DAS_MIGRATIONS = "supabase/migrations/";

// Arquivos da pasta de migrations num commit: Map nome → hash do conteúdo, ou
// null se a leitura não for confiável (falha, lista cortada ou pasta vazia).
async function listarMigrationsNoSha(sha, token) {
  const caminho = `${CAMINHO_REPO}/git/trees/${sha}:${PASTA_DAS_MIGRATIONS.slice(0, -1)}`;
  const resultado = await lerDoGithub(caminho, token);
  if (!respostaServe(resultado, (corpo) => Array.isArray(corpo?.tree) && corpo.truncated !== true)) return null;

  const arquivos = new Map();
  for (const item of resultado.body.tree) {
    if (item?.type === "blob" && MIGRATION_FILE_RE.test(item.path || "")) arquivos.set(item.path, item.sha);
  }
  return arquivos.size > 0 ? arquivos : null;
}

// Migrations novas ou alteradas entre os dois commits, lidas da própria pasta.
// Não usa a lista de arquivos do compare: o GitHub corta essa lista em 300 e,
// numa atualização grande, as migrations sumiam e o site subiria sem o banco
// (31/12/2026). null = não deu para conferir, e a publicação tem de parar.
async function listarMigrationsPendentes(hashMain, hashHml, token) {
  if (hashMain === hashHml) return [];
  const [naMain, naHml] = await Promise.all([
    listarMigrationsNoSha(hashMain, token),
    listarMigrationsNoSha(hashHml, token),
  ]);
  if (!naMain || !naHml) return null;

  return [...naHml]
    .filter(([file, blob]) => naMain.get(file) !== blob)
    .map(([file, blob]) => ({ file, status: naMain.has(file) ? "modified" : "added", blob }))
    .sort((a, b) => a.file.localeCompare(b.file));
}

// Leituras ao mesmo tempo no GitHub: em fila, dezenas de migrations estouravam
// o tempo da função. O resultado sai na ordem da lista.
const LEITURAS_SIMULTANEAS = 8;

async function lerMigrationsNoSha(migrations, sha) {
  const lidas = new Array(migrations.length);
  let proxima = 0;
  const trabalhar = async () => {
    while (proxima < migrations.length) {
      const posicao = proxima++;
      lidas[posicao] = await lerMigrationNoSha(migrations[posicao].file, sha);
    }
  };
  await Promise.all(Array.from({ length: LEITURAS_SIMULTANEAS }, trabalhar));
  return lidas;
}

// Conteúdo de uma migration exatamente no commit informado (só leitura).
export async function lerMigrationNoSha(file, sha) {
  const entradaValida = MIGRATION_FILE_RE.test(file || "") && SHA_RE.test(sha || "");
  if (!entradaValida) return { ok: false, error: "MIGRATION_INVALIDA" };

  const token = tokenDeLeitura();
  if (!token) return { ok: false, error: "GITHUB_UNAVAILABLE" };

  const resultado = await lerDoGithub(
    `${CAMINHO_REPO}/contents/${PASTA_DAS_MIGRATIONS}${encodeURIComponent(file)}?ref=${sha}`,
    token,
  );
  if (!respostaServe(resultado, (corpo) => typeof corpo?.content === "string")) {
    const erro = resultado.status === 404 ? "MIGRATION_NAO_ENCONTRADA" : "GITHUB_UNAVAILABLE";
    return { ok: false, error: erro };
  }
  const sql = Buffer.from(resultado.body.content.replace(/\s+/g, ""), "base64").toString("utf8");
  return { ok: true, file, sha, sql };
}

// Acrescenta a cada migration pendente o escopo lido do próprio arquivo
// ("-- Escopo-release: hml", ou "prod" por padrão). Serve só para mostrar no
// preflight: se uma leitura falhar, o escopo fica null e a tela não trava.
// O escopo já lido fica guardado pelo hash do conteúdo (que nunca muda): a tela
// refaz o preflight a cada 20 s e, sem isso, gastaria a cota do GitHub.
const ESCOPO_POR_CONTEUDO = new Map();

export async function anotarEscopoDasMigrations(migrations, targetSha) {
  const lista = migrations || [];
  const aLer = lista.filter(({ blob }) => !ESCOPO_POR_CONTEUDO.has(blob));
  const lidas = await lerMigrationsNoSha(aLer, targetSha);
  const escopos = new Map();
  aLer.forEach(({ file, blob }, i) => {
    const escopo = lidas[i].ok ? escopoDaMigration(lidas[i].sql, file) : null;
    escopos.set(file, escopo);
    if (blob && escopo) ESCOPO_POR_CONTEUDO.set(blob, escopo);
  });
  return lista.map(({ blob, ...migration }) => ({
    ...migration,
    escopo: escopos.has(migration.file) ? escopos.get(migration.file) : ESCOPO_POR_CONTEUDO.get(blob),
  }));
}

// Problemas do SQL e do rollback para o executor de PROD, que roda tudo dentro
// de uma função (EXECUTE): transação solta, CONCURRENTLY, VACUUM etc. não
// funcionam ali. Descobrir isso agora evita falhar no meio da atualização
// (como aconteceu com a 285).
function problemasParaRodarNoProd(sql, rollbackSql) {
  const doSql = problemasParaExecutorProd(prepararSqlParaAutomacao(sql));
  const doRollback = problemasParaExecutorProd(prepararSqlParaAutomacao(rollbackSql));
  return [...doSql, ...doRollback.map((problema) => `no rollback: ${problema}`)];
}

// Busca o SQL de cada migration pendente no commit alvo e resolve o rollback.
// Bloqueia antes de aplicar qualquer coisa no PROD se: faltar o bloco
// "-- Rollback:" legível, o SQL não puder rodar no executor ou o GitHub não
// responder. Migrations de escopo "hml" (por exemplo o controle do próprio
// HML) nunca vão ao PROD e não precisam de rollback.
export async function resolverMigrationsParaAutomacao(migrations, targetSha) {
  const resolvidas = [];
  const lista = migrations || [];
  const lidas = await lerMigrationsNoSha(lista, targetSha);
  for (const [i, migration] of lista.entries()) {
    const lida = lidas[i];
    if (!lida.ok) {
      return { ok: false, error: lida.error || "GITHUB_UNAVAILABLE", file: migration.file };
    }

    if (escopoDaMigration(lida.sql, migration.file) === "hml") {
      resolvidas.push({ file: migration.file, escopo: "hml" });
      continue;
    }

    const rollbackSql = parseRollbackSql(lida.sql);
    if (!rollbackSql) return { ok: false, error: "MIGRATION_SEM_ROLLBACK", file: migration.file };

    const problemas = problemasParaRodarNoProd(lida.sql, rollbackSql);
    if (problemas.length > 0) {
      return {
        ok: false,
        error: "MIGRATION_INCOMPATIVEL_PROD",
        file: migration.file,
        detail: problemas.join("; "),
      };
    }
    resolvidas.push({ file: migration.file, escopo: "prod", sql: lida.sql, rollbackSql });
  }
  return { ok: true, migrations: resolvidas };
}

// ───────────── ensaio, aplicação e reversão no PROD ─────────────

// Arquivo que cria a função de simulação no PROD. Só enquanto ele próprio está
// na leva pendente a simulação pode faltar (a função ainda não existe).
export const MIGRATION_SIMULADOR = "294_release_migration_simular.sql";

// Ensaio geral no PROD antes de aplicar: roda as pendentes e os rollbacks
// delas numa transação sempre desfeita (migration 294). Qualquer erro bloqueia
// a atualização sem ter mudado nada.
export async function simularMigrationsDaRelease(migrationsResolvidas) {
  const doProd = (migrationsResolvidas || []).filter((item) => item.escopo !== "hml");
  if (doProd.length === 0) return { ok: true, simuladas: 0 };

  const simulacao = await simularMigrationsProd(doProd);
  if (simulacao.ok) return simulacao;

  const levaTrazOSimulador = doProd.some((item) => item.file === MIGRATION_SIMULADOR);
  if (simulacao.error === "SIMULACAO_INDISPONIVEL" && levaTrazOSimulador) {
    console.warn("[release] simulação indisponível: a 294 (que cria o simulador) está nesta leva — segue só com a checagem estática.");
    return { ok: true, simuladas: 0, semSimulacao: true };
  }
  return {
    ok: false,
    error: simulacao.error,
    file: simulacao.file || null,
    fase: simulacao.fase || null,
    detail: simulacao.detail || null,
  };
}

// Reverte, da última para a primeira, uma lista de migrations já aplicadas.
// Vale quando uma migration seguinte falha na mesma rodada e quando o deploy
// do código falha DEPOIS de todas aplicadas (reconcileReleaseGithub). Nunca
// lança: cada item volta com rolledBackAt (deu certo) ou rollbackError
// (falhou), e quem chamou decide o que fazer.
export async function reverterMigrationsAplicadas(aplicadas) {
  const naOrdemDaReversao = [...aplicadas].reverse();
  const resultado = [];
  for (const migration of naOrdemDaReversao) {
    // "jaAplicada" não rodou nesta tentativa: desfazer derrubaria estrutura em uso.
    resultado.push(migration.jaAplicada ? migration : await reverterUma(migration));
  }
  const todasRevertidas = resultado.every((item) => item.jaAplicada || item.rolledBackAt);
  return { ok: todasRevertidas, migrationsApplied: resultado.reverse() };
}

async function reverterUma(migration) {
  const reversao = await reverterMigrationProd({ file: migration.file, rollbackSql: migration.rollbackSql });
  if (reversao.ok) return { ...migration, rolledBackAt: new Date().toISOString(), rollbackError: null };
  return {
    ...migration,
    rolledBackAt: null,
    rollbackError: reversao.detail || reversao.error || "PROD_MIGRATE_UNAVAILABLE",
  };
}

// Aplica no PROD, em ordem, as migrations já resolvidas por
// resolverMigrationsParaAutomacao. Se uma falhar, reverte (da última para a
// primeira) as aplicadas NESTA tentativa antes de devolver o erro: o banco
// nunca fica pela metade.
//
// "jaAplicada" (RPC app_release_migration_apply, migration 231) significa só
// que já existe um registro de sucesso ANTERIOR para o arquivo e o SQL nem
// rodou de novo. Isso permite retomar uma publicação que caiu no meio, mas NÃO
// prova que o efeito continua no PROD (alguém pode ter desfeito à mão depois
// do registro — aconteceu com a 241 em 2026-11-30). Por isso o marcador fica
// em cada item e um aviso vai para o log do servidor.
const AVISO_JA_APLICADA = [
  "PROD disse \"já aplicada\" (log de sucesso anterior) — o SQL NÃO rodou agora. ",
  "Isso só é seguro se o efeito da migration ainda existir no PROD; confirme manualmente se o schema foi alterado ",
  "fora desta automação (rollback manual, limpeza de coluna órfã etc.) ",
  "desde o último apply bem-sucedido.",
].join("");

async function falhaAoAplicar(migration, resultado, aplicadas) {
  const reversao = await reverterMigrationsAplicadas(aplicadas);
  return {
    ok: false,
    error: resultado.error === "PROD_MIGRATE_NOT_CONFIGURED" ? "PROD_MIGRATE_NOT_CONFIGURED" : "MIGRATION_FAILED",
    file: migration.file,
    detail: resultado.detail || null,
    migrationsApplied: reversao.migrationsApplied,
    rollbackOk: reversao.ok,
  };
}

export async function aplicarMigrationsDaRelease(migrationsResolvidas) {
  const aplicadas = [];
  const paraOProd = migrationsResolvidas.filter((migration) => migration.escopo !== "hml"); // "hml" nunca vai ao PROD
  for (const migration of paraOProd) {
    const resultado = await aplicarMigrationProd({ file: migration.file, sql: migration.sql });
    if (!resultado.ok) return falhaAoAplicar(migration, resultado, aplicadas);

    const migrationJaExistia = resultado.jaAplicada === true;
    if (migrationJaExistia) console.warn(`[release] migration ${migration.file}: ${AVISO_JA_APLICADA}`);
    aplicadas.push({
      file: migration.file,
      sql: migration.sql,
      rollbackSql: migration.rollbackSql,
      appliedAt: new Date().toISOString(),
      jaAplicada: migrationJaExistia,
    });
  }
  return { ok: true, migrationsApplied: aplicadas };
}

// ───────────── conferência prévia (preflight) ─────────────

const SITUACAO_DA_COMPARACAO = new Map([
  ["identical", "SYNCED"],
  ["ahead", "HML_AHEAD"],
  ["behind", "PROD_AHEAD"],
  ["diverged", "DIVERGED"],
]);

const situacaoDaComparacao = (statusDoGithub) =>
  SITUACAO_DA_COMPARACAO.get(statusDoGithub) ?? "UNKNOWN";

// Commit no formato que a tela recebe: hash, primeira linha da mensagem,
// autor e data.
function resumirCommit(commit) {
  const sha = commit?.sha ? String(commit.sha) : null;
  if (!sha) return null;

  const mensagem = clean(commit?.commit?.message, 2000)?.split("\n")[0]?.slice(0, 200) || "";
  const autor = clean(commit?.commit?.author?.name, 100) || clean(commit?.author?.login, 100) || null;
  return {
    sha,
    shortSha: sha.slice(0, 7),
    message: mensagem,
    author: autor,
    committedAt: commit?.commit?.author?.date || null,
  };
}

const cabecalhoDoPreflight = () => ({ ok: true, action: "preflight" });
const pontaDoFluxo = (branch, sha) => ({ branch, sha });
const rodapeDoPreflight = () => ({ database: DATABASE_STATUS, generatedAt: new Date().toISOString() });

const comparacaoVazia = () => ({ ahead: null, behind: null, fastForward: false, status: "UNKNOWN" });

// Preflight para quando o GitHub não responde direito: nunca libera publicação.
function preflightBloqueado({ requestedTargetSha, blockers }) {
  return {
    ...cabecalhoDoPreflight(),
    releaseReady: false,
    source: pontaDoFluxo(GITHUB_HEAD_BRANCH, null),
    destination: pontaDoFluxo(GITHUB_BASE_BRANCH, null),
    compare: comparacaoVazia(),
    ...{ targetSha: null, requestedTargetSha: requestedTargetSha || null },
    ...{ commits: [], filesChanged: 0, migrations: [] },
    blockers,
    ...rodapeDoPreflight(),
  };
}

const githubSemResposta = (requestedTargetSha) =>
  preflightBloqueado({ requestedTargetSha, blockers: [{ code: "GITHUB_UNAVAILABLE" }] });

// Hash do último commit de um branch, ou null se a resposta não servir.
function hashDoBranch(resultado) {
  if (!resultado?.ok || resultado.parseError || !resultado.body?.commit?.sha) return null;
  return String(resultado.body.commit.sha);
}

const comparacaoServe = (resultado) =>
  Boolean(resultado?.ok && !resultado.parseError && resultado.body && typeof resultado.body === "object");

// Lê, em paralelo, as pontas das duas branches e a comparação entre elas.
async function lerEstadoDoGithub(token) {
  const [main, hml, comparacao] = await Promise.all([
    lerDoGithub(`${CAMINHO_REPO}/branches/${GITHUB_BASE_BRANCH}`, token),
    lerDoGithub(`${CAMINHO_REPO}/branches/${GITHUB_HEAD_BRANCH}`, token),
    lerDoGithub(`${CAMINHO_REPO}/compare/${GITHUB_BASE_BRANCH}...${GITHUB_HEAD_BRANCH}`, token),
  ]);
  return { main, hml, comparacao };
}

// Números, status e avanço direto (fast-forward) da comparação main...homologacao:
// a homologação só está à frente da main e parte exatamente do último commit dela.
function analisarComparacao(comparacao, hashMain) {
  const ahead = typeof comparacao.ahead_by === "number" ? comparacao.ahead_by : null;
  const behind = typeof comparacao.behind_by === "number" ? comparacao.behind_by : null;
  const statusDoGithub = typeof comparacao.status === "string" ? comparacao.status : null;
  const baseComum = comparacao.merge_base_commit?.sha ? String(comparacao.merge_base_commit.sha) : null;
  const saiDaPontaDaMain = !baseComum || baseComum === hashMain;
  const fastForward = Boolean(ahead > 0 && behind === 0 && statusDoGithub === "ahead" && saiDaPontaDaMain);
  return { ahead, behind, statusDoGithub, fastForward };
}

function bloqueiosDoPreflight({ requestedTargetSha, hashMain, hashHml, fastForward, pendentes }) {
  const codigos = [];
  if (requestedTargetSha && requestedTargetSha !== hashHml) codigos.push("TARGET_SHA_CHANGED");
  if (hashMain === hashHml) codigos.push("NO_CHANGES_TO_RELEASE");
  else if (!fastForward) codigos.push("BRANCH_DIVERGED");
  if (!pendentes) codigos.push("MIGRATIONS_UNAVAILABLE");
  return codigos.map((code) => ({ code }));
}

export async function runPreflight(shaPedido) {
  const token = tokenDeLeitura();
  if (!token) return githubSemResposta(shaPedido);

  const estado = await lerEstadoDoGithub(token);
  const hashMain = hashDoBranch(estado.main);
  const hashHml = hashDoBranch(estado.hml);
  if (!hashMain || !hashHml || !comparacaoServe(estado.comparacao)) {
    return githubSemResposta(shaPedido);
  }

  const comparacao = estado.comparacao.body;
  const { ahead, behind, statusDoGithub, fastForward } = analisarComparacao(comparacao, hashMain);
  const commits = Array.isArray(comparacao.commits) ? comparacao.commits : [];
  const arquivos = Array.isArray(comparacao.files) ? comparacao.files : [];
  const pendentes = await listarMigrationsPendentes(hashMain, hashHml, token);
  const blockers = bloqueiosDoPreflight({ requestedTargetSha: shaPedido, hashMain, hashHml, fastForward, pendentes });

  const relatorio = {
    ...cabecalhoDoPreflight(),
    releaseReady: blockers.length === 0 && fastForward && hashHml !== hashMain,
    source: pontaDoFluxo(GITHUB_HEAD_BRANCH, hashHml),
    destination: pontaDoFluxo(GITHUB_BASE_BRANCH, hashMain),
    compare: { ahead, behind, fastForward, status: situacaoDaComparacao(statusDoGithub) },
    targetSha: hashHml,
    requestedTargetSha: shaPedido || null,
    commits: commits.slice(0, MAX_ITENS_GITHUB).map(resumirCommit).filter(Boolean),
    filesChanged: arquivos.length,
    migrations: await anotarEscopoDasMigrations(pendentes, hashHml),
    blockers,
    ...rodapeDoPreflight(),
  };
  return relatorio;
}

// O preflight só serve para publicar se liberou exatamente o commit pedido, em
// avanço direto e sem nenhum bloqueio.
export function isReleaseReady(preflight, shaPedido) {
  const pedidoValido = SHA_RE.test(shaPedido || "");
  if (preflight?.releaseReady !== true || !pedidoValido) return false;

  const { source, targetSha, compare, blockers } = preflight;
  const checagens = [
    shaPedido === source?.sha,
    shaPedido === targetSha,
    compare?.ahead > 0,
    compare?.behind === 0,
    compare?.fastForward === true,
    Array.isArray(blockers) && blockers.length === 0,
  ];
  return checagens.every(Boolean);
}

// Valida a hora agendada: data ISO com fuso e pelo menos MIN_SCHEDULE_LEAD_MS
// depois de agora. Devolve { ok: true, utc } ou { ok: false }.
export function parseScheduledAt(entrada, agoraMs = Date.now()) {
  const recusada = { ok: false };
  const texto = typeof entrada === "string" ? entrada.trim() : "";
  if (!FORMATO_DATA_COM_FUSO.test(texto)) return recusada;

  const data = new Date(texto);
  const antecedenciaMinima = agoraMs + MIN_SCHEDULE_LEAD_MS;
  const valida = !Number.isNaN(data.getTime()) && data.getTime() > antecedenciaMinima;
  return valida ? { ok: true, utc: data.toISOString() } : recusada;
}

// ───────────── execuções do workflow de produção ─────────────

// O request_id (id da publicação) aparece no nome ou no título da execução.
function execucaoDaPublicacao(execucao, releaseId) {
  const rotulos = [execucao?.name, execucao?.display_title].map((rotulo) => String(rotulo || ""));
  return Boolean(releaseId) && rotulos.some((rotulo) => rotulo.includes(releaseId));
}

function enderecoDaExecucao(execucao) {
  if (execucao?.html_url) return String(execucao.html_url);
  if (execucao?.id == null) return null;
  return `https://github.com/${DONO_DO_REPOSITORIO}/${NOME_DO_REPOSITORIO}/actions/runs/${execucao.id}`;
}

function identidadeDaExecucao(execucao) {
  if (!execucao?.id) return { githubRunId: null, githubRunUrl: null };
  return { githubRunId: execucao.id, githubRunUrl: enderecoDaExecucao(execucao) };
}

const RUN_NA_FILA = new Set(["queued", "waiting", "requested", "pending"]);
const CONCLUSAO_COM_FALHA = new Set([
  "failure",
  "cancelled",
  "timed_out",
  "startup_failure",
  "action_required",
]);

// Situação da execução no GitHub → situação da publicação (null: não muda).
export function mapGithubRunToReleaseStatus(execucaoGithub) {
  const situacao = String(execucaoGithub?.status || "");
  const conclusao = String(execucaoGithub?.conclusion || "");

  if (RUN_NA_FILA.has(situacao)) return "DISPATCHED";
  if (situacao === "in_progress") return "RUNNING";
  if (situacao !== "completed") return null;
  if (conclusao === "success") return "SUCCEEDED";
  return CONCLUSAO_COM_FALHA.has(conclusao) ? "FAILED" : null;
}

// Últimas execuções do workflow de produção, ou null se a resposta não servir.
async function ultimasExecucoes(token, porPagina) {
  const resultado = await chamarGithub(`${CAMINHO_WORKFLOW}/runs?per_page=${porPagina}`, {
    token,
    method: "GET",
  });
  const serve = respostaServe(resultado, (corpo) => Array.isArray(corpo?.workflow_runs));
  return serve ? resultado.body.workflow_runs : null;
}

const ULTIMAS_PARA_ATIVA = 20;
const ULTIMAS_PARA_BUSCA = 30;

export async function findActiveProductionRelease(tokenGithub) {
  const execucoes = await ultimasExecucoes(tokenGithub, ULTIMAS_PARA_ATIVA);
  if (!execucoes) return { ok: false };

  // A primeira execução ativa ou ilegível decide; as seguintes não são olhadas.
  const posicao = execucoes.findIndex((execucao) => typeof execucao?.status !== "string" || RUN_ATIVO.has(execucao.status));
  if (posicao < 0) return { ok: true, active: false };
  const decisiva = execucoes[posicao];
  return typeof decisiva?.status === "string" ? { ok: true, active: true, run: decisiva } : { ok: false };
}

export async function findReleaseByRequestId(tokenGithub, idDaPublicacao) {
  const execucoes = await ultimasExecucoes(tokenGithub, ULTIMAS_PARA_BUSCA);
  if (!execucoes) return { ok: false };
  const achada = execucoes.find((execucao) => execucaoDaPublicacao(execucao, idDaPublicacao));
  return { ok: true, run: achada || null };
}

// Entradas do workflow de produção: o que publicar, a base esperada, a confirmação
// fixa e o id da publicação (usado depois para achar a execução).
const entradasDoWorkflow = ({ targetSha: shaAlvo, baseSha: shaBase, releaseId: idDaPublicacao }) => ({
  release_sha: shaAlvo,
  base_sha: shaBase,
  confirmation: CONFIRMACAO_DO_WORKFLOW,
  request_id: idDaPublicacao,
});

export function dispatchProductionRelease({ token, targetSha, baseSha, releaseId }) {
  const inputs = entradasDoWorkflow({ targetSha, baseSha, releaseId });
  return chamarGithub(`${CAMINHO_WORKFLOW}/dispatches`, { token, method: "POST", body: { ref: GITHUB_BASE_BRANCH, inputs } });
}

// Falha do disparo: o código serve de erro e de status.
const falhaDeDisparo = (codigo) => ({ ok: false, error: codigo, status: codigo });

// Disparo bem-sucedido (ou já feito antes), com a execução do GitHub se ela for conhecida.
const disparoRegistrado = (status, { releaseId, baseSha, targetSha }, execucao) => ({
  ...{ ok: true, status, releaseId, baseSha, targetSha },
  workflowRunId: execucao?.id ?? null,
  ...identidadeDaExecucao(execucao),
  workflow: ARQUIVO_DO_WORKFLOW_DE_PRODUCAO,
});

const statusIndisponivel = () => ({
  ok: false,
  error: "RELEASE_STATUS_UNAVAILABLE",
  status: "RELEASE_STATUS_UNAVAILABLE",
});

// Dispara o workflow de produção. Com `idempotent`, antes de disparar procura
// uma execução já criada para esta publicação e a devolve como
// ALREADY_DISPATCHED.
async function dispararNovaPublicacao({ targetSha, baseSha, releaseId, idempotent: idempotente }) {
  const token = tokenDePublicacao();
  if (!token) return falhaDeDisparo("GITHUB_RELEASE_UNAVAILABLE");

  if (idempotente) {
    const existente = await findReleaseByRequestId(token, releaseId);
    if (!existente.ok) return statusIndisponivel();
    if (existente.run) {
      return disparoRegistrado("ALREADY_DISPATCHED", { releaseId, baseSha, targetSha }, existente.run);
    }
  }

  const emAndamento = await findActiveProductionRelease(token);
  if (!emAndamento.ok) return statusIndisponivel();
  if (emAndamento.active) {
    return { ok: false, error: "RELEASE_ALREADY_IN_PROGRESS", status: "BLOCKED_RELEASE_IN_PROGRESS" };
  }

  const disparo = await dispatchProductionRelease({ token, targetSha, baseSha, releaseId });
  const disparoAceito = disparo.ok && disparo.status === 204 && !disparo.parseError;
  if (!disparoAceito) return falhaDeDisparo("WORKFLOW_DISPATCH_FAILED");

  // O disparo responde 204 sem id: acha a execução recém-criada pelo request_id.
  const procura = await findReleaseByRequestId(token, releaseId);
  const execucaoCriada = procura.ok && procura.run?.id ? procura.run : null;

  return disparoRegistrado("DISPATCHED", { releaseId, baseSha, targetSha }, execucaoCriada);
}

// ───────────── sincronia com o GitHub ─────────────

// Se o deploy do código falhou DEPOIS de as migrations da publicação terem sido
// aplicadas no PROD (RELEASE-AUTO-07), desfaz todas antes de marcar como
// FAILED: o banco nunca fica à frente de um código que não foi ao ar.
// Acrescenta migrations_applied em `extra` quando houve reversão.
async function desfazerMigrationsAposFalhaDoDeploy(release, extra) {
  const aplicadas = Array.isArray(release.migrations_applied) ? release.migrations_applied : [];
  const aindaAplicadas = aplicadas.filter((item) => !item.rolledBackAt);
  if (aindaAplicadas.length === 0) return { resultCode: null, errorMessage: null };

  const reversao = await reverterMigrationsAplicadas(aindaAplicadas);
  const jaRevertidas = aplicadas.filter((item) => item.rolledBackAt);
  extra.migrations_applied = [...jaRevertidas, ...reversao.migrationsApplied];

  if (reversao.ok) {
    return {
      resultCode: "WORKFLOW_FAILED_DB_ROLLED_BACK",
      errorMessage: "O deploy de código falhou; as migrations aplicadas foram revertidas no PROD.",
    };
  }
  return {
    resultCode: "WORKFLOW_FAILED_DB_ROLLBACK_FAILED",
    errorMessage: "O deploy de código falhou e não foi possível reverter todas as migrations no PROD — confira manualmente.",
  };
}

// Sincroniza uma publicação DISPATCHED/RUNNING com a execução real no GitHub.
// Sempre devolve { ok: true, row }: a linha atualizada, ou a original se nada
// mudou ou algo falhou.
export async function reconcileReleaseGithub(publicacao) {
  const emAcompanhamento = publicacao && ["DISPATCHED", "RUNNING"].includes(publicacao.status);
  if (!emAcompanhamento) return { ok: true, row: publicacao };

  const token = tokenDeLeitura() || tokenDePublicacao();
  if (!token) return { ok: true, row: publicacao };

  const procura = await findReleaseByRequestId(token, publicacao.id);
  if (!procura.ok || !procura.run) return { ok: true, row: publicacao };

  const novoStatus = mapGithubRunToReleaseStatus(procura.run);
  const identidade = identidadeDaExecucao(procura.run);
  const extra = { github_run_id: identidade.githubRunId, github_run_url: identidade.githubRunUrl };

  const semMudanca = !novoStatus || novoStatus === publicacao.status;
  const resposta = semMudanca
    ? await gravarSoAIdentidade(publicacao, extra)
    : await avancarStatus(publicacao, novoStatus, extra, procura.run);
  return resposta.ok ? resposta : { ok: true, row: publicacao };
}

// Status igual (ou sem mapeamento): só grava a identidade da execução.
const gravarSoAIdentidade = (release, extra) =>
  updateRelease(release.id, extra, { fromStatuses: ["DISPATCHED", "RUNNING"] });

// Motivo gravado quando a execução do GitHub falhou e não havia migration a
// desfazer: sem isso o registro ficava FAILED sem código nem mensagem.
function descreverFalhaDaExecucao(execucao, extras) {
  const conclusao = String(execucao?.conclusion || "").trim() || "desconhecido";
  const link = extras.github_run_url ? ` Veja o log em ${extras.github_run_url}.` : "";
  return {
    resultCode: "WORKFLOW_RUN_FAILED",
    errorMessage: `O workflow de publicação terminou com "${conclusao}" no GitHub e nada foi revertido no banco.${link}`,
  };
}

async function avancarStatus(release, novoStatus, extras, execucao) {
  const falhou = novoStatus === "FAILED";
  let desfazer = { resultCode: null, errorMessage: null };
  if (falhou) {
    desfazer = await desfazerMigrationsAposFalhaDoDeploy(release, extras);
    if (!desfazer.resultCode) desfazer = descreverFalhaDaExecucao(execucao, extras);
  }

  // Terminou (bem ou mal): desliga o aviso de manutenção do PROD
  // (RELEASE-AUTO-08), que foi ligado antes de aplicar as migrations.
  if (falhou || novoStatus === "SUCCEEDED") await desligarManutencaoProd();

  return transitionRelease(release.id, {
    fromStatuses: novoStatus === "RUNNING" ? ["DISPATCHED"] : ["DISPATCHED", "RUNNING"],
    status: novoStatus,
    resultCode: desfazer.resultCode,
    errorMessage: desfazer.errorMessage,
    extra: extras,
  });
}

// Uma atualização imediata (mode=immediate) só fica em REQUESTED entre criar o
// registro e terminar de aplicar as migrations e disparar o GitHub Actions,
// tudo dentro da mesma chamada a /api/releases. Se o servidor for interrompido
// nesse meio (conexão caiu, estouro de tempo, reinício), ela ficaria presa em
// REQUESTED para sempre e bloquearia novas tentativas
// (RELEASE_ALREADY_IN_PROGRESS). Passado este prazo (bem maior que o
// maxDuration da função), ela é destravada sozinha.
export const REQUESTED_STALE_MS = 90_000;

// Marca como BLOCKED (nunca como sucesso: não se inventa resultado) a
// publicação imediata presa em REQUESTED além de REQUESTED_STALE_MS.
// Imediata, ainda em REQUESTED e criada há mais de REQUESTED_STALE_MS.
function presaEmRequested(linha) {
  if (linha.mode !== "immediate" || linha.status !== "REQUESTED") return false;
  const criadaEm = new Date(linha.created_at).getTime();
  return Number.isFinite(criadaEm) && Date.now() - criadaEm >= REQUESTED_STALE_MS;
}

export async function destravarReleaseInterrompida() {
  const ativa = await findActiveRelease();
  const linha = ativa.ok ? ativa.row : null;
  if (!linha || !presaEmRequested(linha)) return { ok: true, destravou: false };

  const transicao = await transitionRelease(linha.id, {
    fromStatuses: ["REQUESTED"],
    status: "BLOCKED",
    resultCode: "INTERRUPTED_RECOVERED",
    errorMessage: "A atualização anterior parece ter sido interrompida (conexão, reinício do servidor etc.) antes de terminar. Destravada automaticamente — confira o banco PROD antes de tentar de novo.",
  });
  // A interrupção pode ter vindo depois de ligar a manutenção e antes de
  // terminar: desliga por segurança, para o PROD nunca ficar preso em
  // manutenção por causa de um incidente antigo.
  await desligarManutencaoProd();
  return { ok: true, destravou: transicao.ok === true };
}

// Confere o preflight e dispara a publicação. Em qualquer resultado devolve o
// preflight junto, para quem chamou montar a resposta.
export async function executeReleaseCandidate({ requestedTargetSha, releaseId, idempotent = false } = {}) {
  const diagnosticoPrevio = await runPreflight(requestedTargetSha);
  const liberado = isReleaseReady(diagnosticoPrevio, requestedTargetSha);
  if (!liberado) return { ok: false, error: "RELEASE_NOT_READY", preflight: diagnosticoPrevio };

  const disparo = await dispararNovaPublicacao({
    targetSha: diagnosticoPrevio.source.sha,
    baseSha: diagnosticoPrevio.destination.sha,
    releaseId: releaseId || randomUUID(),
    idempotent,
  });
  return { ...disparo, preflight: diagnosticoPrevio };
}
