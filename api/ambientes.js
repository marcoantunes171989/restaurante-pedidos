// Função serverless /api/ambientes.
//
// Central de Ambientes e Publicações, só leitura e protegida: exige Bearer e
// um operador ativo com permissão de Super Admin (mesma regra de
// api/landing-analytics.js). Reúne, para homologação e produção:
//   environments  último commit de cada branch (GitHub, só GET)
//   compare       diferença entre main e homologacao (GitHub, só GET)
//   deployments   últimas publicações (Vercel, só GET)
//   health        sondas de frontend, API, Supabase, login e tempo real
//   history       ainda sem fonte ligada
//   database      métricas do próprio banco do site
// Os tokens ficam no servidor e nunca vão ao navegador. As URLs sondadas são
// fixas: nada vindo da consulta vira endereço, para esta rota não virar proxy.

import { randomBytes } from "node:crypto";
import { buscarMetricasDoProprioBanco } from "../server/db-metrics.js";
import https from "node:https";

// Toda resposta desta rota é JSON e nunca fica em cache.
const CABECALHOS_DA_RESPOSTA = [
  ["Content-Type", "application/json; charset=utf-8"],
  ["Cache-Control", "no-store"],
];

function responder(res, status, corpo) {
  Object.assign(res, { statusCode: status });
  for (const [nome, valor] of CABECALHOS_DA_RESPOSTA) res.setHeader(nome, valor);
  res.end(JSON.stringify(corpo));
}

const urlDoSupabase = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const chaveDeServico = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// Texto aparado e cortado em `max`; vazio ou ausente vira null.
const clean = (valor, max = 200) => {
  if (valor == null) return null;
  return String(valor).trim().slice(0, max) || null;
};

// ───────────── quem pode consultar ─────────────

// Mesma condição de api/landing-analytics.js: super_admin, ou conta sem loja
// própria com "admin" em ids_acesso. A central mostra a topologia da infra,
// então vale a regra mais restrita do projeto, distinguindo 401 (sem token ou
// token inválido) de 403 (autenticado, mas sem permissão ou inativo).
const recusaDeAcesso = (status, error) => ({ status, error });

// GET autenticado no Supabase: { recusada: true } se o servidor respondeu fora
// de 2xx, { erro: true } se a chamada ou a leitura do JSON falhou, ou { dados }.
async function consultarSupabase(endereco, cabecalhos) {
  const tentativa = async () => {
    const resposta = await fetch(endereco, { headers: cabecalhos });
    return resposta.ok ? { dados: await resposta.json() } : { recusada: true };
  };
  return tentativa().catch(() => ({ erro: true }));
}

async function buscarUsuarioDoToken(token) {
  const cabecalhos = { apikey: chaveDeServico(), authorization: `Bearer ${token}` };
  const consulta = await consultarSupabase(`${urlDoSupabase()}/auth/v1/user`, cabecalhos);
  if (consulta.recusada) return { falha: recusaDeAcesso(401, "Token inválido.") };
  if (consulta.erro) return { falha: recusaDeAcesso(500, "Erro interno ao validar sessão.") };
  return { usuario: consulta.dados };
}

// No ilike, "_" e "%" são curingas: sem escapar, um e-mail parecido casaria
// com o de outra pessoa.
const escaparCuringasDoIlike = (texto) => texto.replace(/[\\%_*]/g, "\\$&");

async function buscarPerfilPorEmail(email) {
  const filtro = encodeURIComponent(escaparCuringasDoIlike(email));
  const colunas = "ativo,super_admin,loja_id,ids_acesso";
  const endereco = `${urlDoSupabase()}/rest/v1/tab_usuarios?email=ilike.${filtro}&select=${colunas}&limit=1`;
  const credenciais = { apikey: chaveDeServico(), authorization: `Bearer ${chaveDeServico()}` };
  const consulta = await consultarSupabase(endereco, credenciais);
  if (consulta.recusada || consulta.erro) return { falha: recusaDeAcesso(500, "Erro interno ao validar operador.") };
  return { linhas: consulta.dados };
}

// Token do cabeçalho Authorization ("Bearer xxx"); "" se não vier no formato.
function lerTokenBearer(req) {
  const cabecalho = req.headers.authorization || req.headers.Authorization || "";
  return cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
}

async function conferirAcesso(req) {
  const token = lerTokenBearer(req);
  if (!token) return recusaDeAcesso(401, "Token ausente.");
  if (!chaveDeServico() || !urlDoSupabase()) {
    return recusaDeAcesso(500, "Configuração do servidor indisponível.");
  }

  const sessao = await buscarUsuarioDoToken(token);
  if (sessao.falha) return sessao.falha;

  const email = clean(sessao.usuario?.email, 160)?.toLowerCase();
  if (!email) return recusaDeAcesso(401, "Token inválido.");

  const encontrado = await buscarPerfilPorEmail(email);
  if (encontrado.falha) return encontrado.falha;

  const operador = encontrado.linhas?.[0];
  const semAcesso = { status: 403, error: "Acesso restrito ao Super Admin." };
  if (!operador || operador.ativo === false) return semAcesso;

  const superAdmin = operador.super_admin === true;
  const adminSemLoja = operador.loja_id == null
    && Array.isArray(operador.ids_acesso)
    && operador.ids_acesso.includes("admin");
  return superAdmin || adminSemLoja ? { status: 200 } : semAcesso;
}

// ───────────── memória curta ─────────────

// Guarda resultados por alguns segundos só para evitar chamadas idênticas em
// rajada. É por processo e sem garantia: pode não ser compartilhada entre
// instâncias e some a cada partida a frio. Fica desligada sob o vitest
// (VITEST=true) para cada teste exercitar a chamada simulada de verdade.
function criarMemoriaCurta(validadeMs) {
  const itens = new Map();
  const ligada = () => process.env.VITEST !== "true";
  return {
    ler(chave) {
      if (!ligada()) return null;
      const item = itens.get(chave);
      if (!item) return null;
      const vencido = Date.now() > item.venceEm;
      if (vencido) itens.delete(chave);
      return vencido ? null : item.valor;
    },
    guardar(chave, valor) {
      if (!ligada()) return;
      itens.set(chave, { valor, venceEm: Date.now() + validadeMs });
    },
  };
}

// ───────────── GitHub (só leitura) ─────────────
// Repositório oficial: produção = main, homologação = homologacao. A branch
// "master" é legado inativo e não deve ser usada.
const DONO_DO_REPOSITORIO = "marcoantunes171989";
const NOME_DO_REPOSITORIO = "restaurante-pedidos";
const BRANCH_DE_PRODUCAO = "main";
const BRANCH_DE_HOMOLOGACAO = "homologacao";
const URL_API_GITHUB = "https://api.github.com";
const PRAZO_GITHUB_MS = 7000;
const MAX_ITENS_GITHUB = 100;

const tokenDoGithub = () => process.env.GITHUB_READ_TOKEN || "";

const memoriaDeRepositorios = criarMemoriaCurta(30000);

// Faz um GET com prazo máximo e devolve { ok, status, body, parseError, ... }.
// Nunca lança: timeout e erro de rede voltam como { ok: false, status: 0, ... }.
// `comLimite` inclui o cabeçalho de limite de uso do GitHub.
const FALHA_POR_TIMEOUT = { ok: false, status: 0, timeout: true };
const FALHA_DE_REDE = { ok: false, status: 0, networkError: true };

// Corpo JSON da resposta e se o parse falhou (nunca lança).
async function lerCorpoJson(resposta) {
  try {
    return { corpo: await resposta.json(), parseError: false };
  } catch {
    return { corpo: null, parseError: true };
  }
}

const limiteRestanteDoGithub = (resposta) => (
  typeof resposta.headers?.get === "function" ? resposta.headers.get("x-ratelimit-remaining") : null
);

// Roda `acao(signal)` com um relógio que aborta o sinal depois de `prazoMs`;
// o relógio sempre é desligado ao terminar.
async function comPrazo(prazoMs, acao) {
  const controle = new AbortController();
  const relogio = setTimeout(() => { controle.abort(); }, prazoMs);
  const execucao = (async () => acao(controle.signal))();
  return execucao.finally(() => clearTimeout(relogio));
}

const falhaDeChamada = (erro) => (erro?.name === "AbortError" ? { ...FALHA_POR_TIMEOUT } : { ...FALHA_DE_REDE });

async function pegarJsonComPrazo(url, { prazoMs, cabecalhos, comLimite = false }) {
  const chamar = async (signal) => {
    const resposta = await fetch(url, { signal, headers: cabecalhos });
    const { corpo, parseError } = await lerCorpoJson(resposta);
    const resultado = { ok: resposta.ok, status: resposta.status, body: corpo, parseError };
    return comLimite ? { ...resultado, rateLimitRemaining: limiteRestanteDoGithub(resposta) } : resultado;
  };
  return comPrazo(prazoMs, chamar).catch(falhaDeChamada);
}

const TIPO_ACEITO_PELO_GITHUB = "application/vnd.github+json";
const AGENTE_DESTA_ROTA = "PedidoPrime-Ambientes/1.0";
const VERSAO_DA_API_GITHUB = "2022-11-28";

const CABECALHOS_FIXOS_DO_GITHUB = {
  "X-GitHub-Api-Version": VERSAO_DA_API_GITHUB,
  Accept: TIPO_ACEITO_PELO_GITHUB,
  "User-Agent": AGENTE_DESTA_ROTA,
};

const lerDoGithub = (caminho, token) => pegarJsonComPrazo(`${URL_API_GITHUB}${caminho}`, {
  prazoMs: PRAZO_GITHUB_MS,
  comLimite: true,
  cabecalhos: { Authorization: `Bearer ${token}`, ...CABECALHOS_FIXOS_DO_GITHUB },
});

// Transforma qualquer falha do GitHub num código limpo: nunca repassa corpo
// bruto nem pilha de erro ao navegador.
// Código de erro de um provedor externo: timeout e rede primeiro, depois o
// status HTTP pela tabela do provedor, 5xx como indisponível e o resto como
// erro desconhecido. `porStatus` mapeia status -> sufixo do código.
function codigoDeErroDoProvedor(prefixo, resultado, porStatus) {
  if (resultado.timeout) return `${prefixo}_timeout`;
  if (resultado.networkError) return `${prefixo}_unavailable`;
  const sufixo = porStatus[resultado.status];
  if (sufixo) return `${prefixo}_${sufixo}`;
  return `${prefixo}_${resultado.status >= 500 ? "unavailable" : "unknown_error"}`;
}

// No GitHub o 403 pode ser limite de uso (cabeçalho ou mensagem) ou proibido de fato.
function limiteDeUsoEstourado(resultado) {
  const mensagem = String(resultado.body?.message || "").toLowerCase();
  return resultado.rateLimitRemaining === "0" || mensagem.includes("rate limit");
}

function codigoDeErroDoGithub(resultado) {
  const sufixo403 = limiteDeUsoEstourado(resultado) ? "rate_limited" : "forbidden";
  return codigoDeErroDoProvedor("github", resultado, { 401: "auth_failed", 403: sufixo403, 404: "not_found" });
}

// Consulta ao GitHub com memória curta; só guarda respostas ok.
async function lerDoGithubComMemoria(chave, caminho, token) {
  const guardado = memoriaDeRepositorios.ler(chave);
  if (guardado) return guardado;
  const resultado = await lerDoGithub(caminho, token);
  if (resultado.ok) memoriaDeRepositorios.guardar(chave, resultado);
  return resultado;
}

const buscarBranch = (branch, token) => lerDoGithubComMemoria(
  `branch:${branch}`,
  `/repos/${DONO_DO_REPOSITORIO}/${NOME_DO_REPOSITORIO}/branches/${branch}`,
  token,
);

const buscarComparacao = (token) => {
  const intervalo = `${BRANCH_DE_PRODUCAO}...${BRANCH_DE_HOMOLOGACAO}`;
  return lerDoGithubComMemoria(
    `compare:${intervalo}`,
    `/repos/${DONO_DO_REPOSITORIO}/${NOME_DO_REPOSITORIO}/compare/${intervalo}`,
    token
  );
};

// Commit do GitHub (mesmo formato em branches.commit e compare.commits[i]) sem
// o e-mail do autor e com a mensagem cortada na primeira linha (até 200).
const primeiraLinhaDaMensagem = (mensagem) => clean(mensagem, 2000)?.split("\n")[0]?.slice(0, 200) || "";

const autorDoCommit = (bruto) => clean(bruto?.commit?.author?.name, 100) || clean(bruto?.author?.login, 100) || null;

function resumirCommit(bruto) {
  if (!bruto?.sha) return null;
  const sha = String(bruto.sha);
  return {
    sha,
    shortSha: sha.slice(0, 7),
    message: primeiraLinhaDaMensagem(bruto?.commit?.message),
    author: autorDoCommit(bruto),
    committedAt: bruto?.commit?.author?.date || null,
  };
}

const SITUACAO_DA_COMPARACAO = {
  identical: "SYNCED",
  ahead: "HML_AHEAD",
  behind: "PROD_AHEAD",
  diverged: "DIVERGED",
};

const situacaoDaComparacao = (status) => {
  const conhecida = Object.prototype.hasOwnProperty.call(SITUACAO_DA_COMPARACAO, status);
  return conhecida ? SITUACAO_DA_COMPARACAO[status] : "UNKNOWN";
};

const TIPO_DA_MUDANCA = {
  added: "added",
  modified: "modified",
  removed: "deleted",
  renamed: "renamed",
};

const tipoDaMudanca = (status) => {
  const conhecido = Object.prototype.hasOwnProperty.call(TIPO_DA_MUDANCA, status);
  return conhecido ? TIPO_DA_MUDANCA[status] : "unknown";
};

// ───────────── recurso: environments ─────────────

const SITE_DE_HOMOLOGACAO = "https://homologacao.pedidoprime.com.br";
const SITE_DE_PRODUCAO = "https://pedidoprime.com.br";

const AMBIENTES = [
  { environment: "homologacao", label: "Homologação", url: SITE_DE_HOMOLOGACAO, branch: BRANCH_DE_HOMOLOGACAO },
  { environment: "producao", label: "Produção", url: SITE_DE_PRODUCAO, branch: BRANCH_DE_PRODUCAO },
];

// Estado base de um ambiente: sem commit nem publicação conhecidos.
const SEM_DADOS_DE_COMMIT = { status: "UNKNOWN", commit: null, deploy: null };

const ambienteSemCommit = (ambiente, source, extras = {}) => ({
  ...ambiente,
  ...SEM_DADOS_DE_COMMIT,
  source,
  ...extras,
});

async function dadosDosAmbientes() {
  const token = tokenDoGithub();
  if (!token) return AMBIENTES.map((ambiente) => ambienteSemCommit(ambiente, "not_configured"));

  return Promise.all(AMBIENTES.map(async (ambiente) => {
    const resultado = await buscarBranch(ambiente.branch, token);
    if (!resultado.ok) {
      return ambienteSemCommit(ambiente, "github_error", { errorCode: codigoDeErroDoGithub(resultado) });
    }
    if (resultado.parseError || !resultado.body?.commit) {
      return ambienteSemCommit(ambiente, "github_error", { errorCode: "github_invalid_response" });
    }
    return { ...ambienteSemCommit(ambiente, "github"), commit: resumirCommit(resultado.body.commit) };
  }));
}

// ───────────── recurso: compare ─────────────

const SITUACAO_INDEFINIDA = "UNKNOWN";
const ORIGEM_GITHUB = "github";

const comparacaoVazia = (source, errorCode) => ({
  status: SITUACAO_INDEFINIDA,
  source,
  errorCode,
  ...{ ahead: null, behind: null, mergeBase: null },
  ...{ commits: [], files: [], truncated: false },
});

async function dadosDaComparacao() {
  const token = tokenDoGithub();
  if (!token) return comparacaoVazia("not_configured", "github_not_configured");

  const resultado = await buscarComparacao(token);
  if (!resultado.ok) return comparacaoVazia("github_error", codigoDeErroDoGithub(resultado));

  const corpo = resultado.body;
  if (resultado.parseError || !corpo || typeof corpo !== "object") {
    return comparacaoVazia("github_error", "github_invalid_response");
  }

  const commitsBrutos = Array.isArray(corpo.commits) ? corpo.commits : [];
  const arquivosBrutos = Array.isArray(corpo.files) ? corpo.files : [];

  // O fluxo mapeado é homologação → produção (base = main, head = homologacao).
  const commits = [];
  for (const bruto of commitsBrutos.slice(0, MAX_ITENS_GITHUB)) {
    const resumo = resumirCommit(bruto);
    if (resumo) commits.push({ ...resumo, direction: "pending_to_prod" });
  }

  const files = arquivosBrutos.slice(0, MAX_ITENS_GITHUB).map((arquivo) => ({
    path: clean(arquivo?.filename, 500),
    changeType: tipoDaMudanca(arquivo?.status),
  }));

  const passouDoLimite = [commitsBrutos, arquivosBrutos].some((lista) => lista.length > MAX_ITENS_GITHUB);
  return montarComparacao(corpo, commits, files, passouDoLimite);
}

const numeroOuNulo = (valor) => (typeof valor === "number" ? valor : null);

function montarComparacao(corpo, commits, files, truncated) {
  const comparacao = {
    source: ORIGEM_GITHUB,
    status: situacaoDaComparacao(corpo.status),
    ahead: numeroOuNulo(corpo.ahead_by),
    behind: numeroOuNulo(corpo.behind_by),
    mergeBase: corpo.merge_base_commit?.sha ? String(corpo.merge_base_commit.sha) : null,
  };
  return Object.assign(comparacao, { commits, files, truncated });
}

// ───────────── Vercel (só leitura) ─────────────
// Tokens de leitura próprios e independentes por ambiente
// (VERCEL_HML_READ_TOKEN e VERCEL_PROD_READ_TOKEN): cada ambiente usa
// SOMENTE o seu, nunca o do outro nem um token genérico que possa ter
// permissão de publicar. Sem team compartilhado (sem VERCEL_TEAM_ID).
const URL_API_VERCEL = "https://api.vercel.com";
const PRAZO_VERCEL_MS = 7000;
const MAX_PUBLICACOES_POR_AMBIENTE = 10;
const MAX_PUBLICACOES_NO_TOTAL = 20;

const ambienteNaVercel = (environment, branch, sigla) => ({
  environment,
  branch,
  tokenKey: `${sigla}Token`,
  projectIdKey: `${sigla}ProjectId`,
  cacheKey: `vercel-${sigla}`,
});

const AMBIENTES_NA_VERCEL = [
  ambienteNaVercel("homologacao", BRANCH_DE_HOMOLOGACAO, "hml"),
  ambienteNaVercel("producao", BRANCH_DE_PRODUCAO, "prod"),
];

const variavelOuVazio = (nome) => process.env[nome] || "";

const configuracaoDaVercel = () => ({
  hmlToken: variavelOuVazio("VERCEL_HML_READ_TOKEN"),
  prodToken: variavelOuVazio("VERCEL_PROD_READ_TOKEN"),
  hmlProjectId: variavelOuVazio("VERCEL_HML_PROJECT_ID"),
  prodProjectId: variavelOuVazio("VERCEL_PROD_PROJECT_ID"),
});

// A configuração vale POR AMBIENTE: a homologação pode estar configurada com
// a produção não (e o contrário). Nunca um teste único para os dois.
const vercelConfiguradaPara = (ambiente, config) =>
  Boolean(config[ambiente.tokenKey] && config[ambiente.projectIdKey]);

const lerDaVercel = (caminho, token) => pegarJsonComPrazo(`${URL_API_VERCEL}${caminho}`, {
  prazoMs: PRAZO_VERCEL_MS,
  cabecalhos: { Authorization: `Bearer ${token}`, Accept: "application/json" },
});

const SUFIXOS_DE_ERRO_DA_VERCEL = { 401: "auth_failed", 403: "forbidden", 404: "not_found", 429: "rate_limited" };

const codigoDeErroDaVercel = (resultado) => codigoDeErroDoProvedor("vercel", resultado, SUFIXOS_DE_ERRO_DA_VERCEL);

const SITUACOES_DA_VERCEL = new Set([
  "READY", "BUILDING", "INITIALIZING", "QUEUED", "ERROR", "CANCELED", "BLOCKED",
]);

function situacaoDaPublicacao(estado) {
  const normalizado = String(estado || "").toUpperCase();
  return SITUACOES_DA_VERCEL.has(normalizado) ? normalizado : "UNKNOWN";
}

function enderecoDaPublicacao(url) {
  const valor = clean(url, 300);
  if (!valor) return null;
  return /^https?:\/\//i.test(valor) ? valor : `https://${valor}`;
}

function paraDataIso(valor) {
  if (valor == null) return null;
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? null : data.toISOString();
}

// Publicação da Vercel só com o necessário para o painel: sem criador, e-mail,
// token, cabeçalhos, variáveis de ambiente, ajustes do projeto, credenciais do
// git, logs nem o meta completo.
function resumirPublicacao(bruta, ambiente) {
  const idPublicacao = clean(bruta?.uid ?? bruta?.id, 100);
  if (!idPublicacao) return null;

  const resumo = {
    environment: ambiente.environment,
    id: idPublicacao,
    status: situacaoDaPublicacao(bruta?.state ?? bruta?.readyState),
    url: enderecoDaPublicacao(bruta?.url),
    ...temposDaPublicacao(bruta),
    commitSha: clean(bruta?.meta?.githubCommitSha ?? bruta?.meta?.gitCommitSha, 64),
    branch: ambiente.branch,
  };
  return resumo;
}

// Datas de criação e de "pronta" e a duração entre elas (só se não for negativa).
function temposDaPublicacao(bruta) {
  const createdAt = paraDataIso(bruta?.created ?? bruta?.createdAt);
  const readyAt = paraDataIso(bruta?.ready ?? bruta?.readyAt);
  const diferenca = createdAt && readyAt ? new Date(readyAt).getTime() - new Date(createdAt).getTime() : NaN;
  const durationMs = Number.isFinite(diferenca) && diferenca >= 0 ? diferenca : null;
  return { createdAt, readyAt, durationMs };
}

async function buscarPublicacoes(ambiente, config) {
  // Validação isolada: faltar o token ou o projeto DESTE ambiente nunca
  // impede a consulta do outro.
  if (!vercelConfiguradaPara(ambiente, config)) {
    return { notConfigured: true, errorCode: "vercel_not_configured" };
  }

  const chave = `${ambiente.cacheKey}:deployments`;
  const guardado = memoriaDeRepositorios.ler(chave);
  if (guardado) return guardado;

  // Sem teamId na consulta: cada projeto é resolvido só por projectId e branch.
  const parametros = new URLSearchParams({
    projectId: config[ambiente.projectIdKey],
    branch: ambiente.branch,
    limit: String(MAX_PUBLICACOES_POR_AMBIENTE),
  });
  // Token exclusivo deste ambiente, nunca o do outro.
  const resultado = await lerDaVercel(`/v7/deployments?${parametros.toString()}`, config[ambiente.tokenKey]);

  if (!resultado.ok) return { errorCode: codigoDeErroDaVercel(resultado) };
  const brutas = Array.isArray(resultado.body?.deployments) ? resultado.body.deployments : null;
  if (resultado.parseError || !brutas) return { errorCode: "vercel_invalid_response" };

  const items = [];
  for (const bruta of brutas.slice(0, MAX_PUBLICACOES_POR_AMBIENTE)) {
    const resumo = resumirPublicacao(bruta, ambiente);
    if (resumo) items.push(resumo);
  }

  const desfecho = { items, truncated: brutas.length > MAX_PUBLICACOES_POR_AMBIENTE };
  memoriaDeRepositorios.guardar(chave, desfecho);
  return desfecho;
}

async function dadosDasPublicacoes() {
  const config = configuracaoDaVercel();

  // Nenhum ambiente configurado: "não configurado" explícito, sem chamar a
  // Vercel (esse estado nunca depende de uma falha de rede).
  const algumConfigurado = AMBIENTES_NA_VERCEL.some((ambiente) => vercelConfiguradaPara(ambiente, config));
  if (!algumConfigurado) {
    const errors = AMBIENTES_NA_VERCEL.map(({ environment }) => ({ environment, errorCode: "vercel_not_configured" }));
    return { source: "not_configured", items: [], errors };
  }

  const resultados = await Promise.allSettled(
    AMBIENTES_NA_VERCEL.map((ambiente) => buscarPublicacoes(ambiente, config)),
  );

  const desfechos = resultados.map((resultado) => (
    resultado.status === "fulfilled" ? resultado.value : { errorCode: "vercel_unknown_error" }
  ));
  const errors = [];
  const bemSucedidos = [];
  desfechos.forEach((desfecho, posicao) => {
    if (desfecho.errorCode) errors.push({ environment: AMBIENTES_NA_VERCEL[posicao].environment, errorCode: desfecho.errorCode });
    else bemSucedidos.push(desfecho);
  });

  const items = bemSucedidos.flatMap((desfecho) => desfecho.items);
  const algumTruncado = bemSucedidos.some((desfecho) => desfecho.truncated);

  const resposta = { source: origemDasPublicacoes(bemSucedidos.length, errors.length), items: items.slice(0, MAX_PUBLICACOES_NO_TOTAL) };
  if (algumTruncado || items.length > MAX_PUBLICACOES_NO_TOTAL) resposta.truncated = true;
  if (errors.length) resposta.errors = errors;
  return resposta;
}

// Todos ok = "vercel"; mistura = "partial"; nenhum ok = "vercel_error".
function origemDasPublicacoes(qtdOk, qtdFalhas) {
  if (qtdOk === 0) return "vercel_error";
  return qtdFalhas > 0 ? "partial" : "vercel";
}

// ───────────── recurso: health ─────────────
// Todas as sondas são GET sem escrita e nunca leem o corpo da resposta: só o
// status HTTP classifica o resultado. Cada ambiente usa apenas a sua própria
// chave pública (anon), nunca a do outro e nunca a service_role.
const PRAZO_DAS_SONDAS_MS = 5000;

const memoriaDasSondas = criarMemoriaCurta(15000);

const ROTA_SONDADA_DA_API = "/api/access-event";

const alvosDoSite = (siteUrl, prefixoDaChave) => ({
  frontend: { url: siteUrl, cacheKey: `health:${prefixoDaChave}:frontend` },
  api: { url: `${siteUrl}${ROTA_SONDADA_DA_API}`, cacheKey: `health:${prefixoDaChave}:api` },
});

const ALVOS_FRONTEND_E_API = {
  homologacao: alvosDoSite(SITE_DE_HOMOLOGACAO, "hml"),
  producao: alvosDoSite(SITE_DE_PRODUCAO, "prod"),
};

const URL_SUPABASE_HML = "https://zzixvyspwszewhxzusot.supabase.co";
const URL_SUPABASE_PROD = "https://rwnzggjxhxnfrhstbxkm.supabase.co";

const ALVOS_SUPABASE = {
  homologacao: { url: URL_SUPABASE_HML, cacheKey: "health:hml:supabase" },
  producao: { url: URL_SUPABASE_PROD, cacheKey: "health:prod:supabase" },
};

const ALVOS_DO_LOGIN = {
  homologacao: { url: URL_SUPABASE_HML, cacheKey: "health:hml:auth" },
  producao: { url: URL_SUPABASE_PROD, cacheKey: "health:prod:auth" },
};

const ALVOS_DO_TEMPO_REAL = {
  homologacao: { url: URL_SUPABASE_HML, cacheKey: "health:hml:realtime" },
  producao: { url: URL_SUPABASE_PROD, cacheKey: "health:prod:realtime" },
};

// Chave anon fixa por ambiente: cada um lê SOMENTE a sua variável, sem
// alternativa cruzada e sem SUPABASE_SERVICE_ROLE_KEY nem VITE_SUPABASE_ANON_KEY.
function chaveAnonDoAmbiente(ambiente) {
  if (ambiente === "homologacao") return process.env.SUPABASE_HML_ANON_KEY || "";
  if (ambiente === "producao") return process.env.SUPABASE_PROD_ANON_KEY || "";
  return "";
}

const statusHttpDe = (resposta) => (typeof resposta?.status === "number" ? resposta.status : null);

// Resultado padrão de uma sonda classificada.
const veredito = (status, errorCode, latencyMs, httpStatus, extras = {}) => ({
  status, errorCode, latencyMs, httpStatus, ...extras,
});

const ehSucesso = (httpStatus) => httpStatus >= 200 && httpStatus < 300;
const chaveRecusada = (httpStatus) => httpStatus === 401 || httpStatus === 403;

// Frontend e API: ONLINE só em 2xx. 5xx é OFFLINE. Outros 4xx (inclusive
// 401/403 e 404) são DEGRADED (o alvo respondeu, mas fora do esperado, o que
// não prova indisponibilidade total). Status ausente ou que não é número não
// dá para classificar: UNKNOWN.
function classificarFrontendOuApi(resposta, latencyMs) {
  const httpStatus = statusHttpDe(resposta);
  if (httpStatus == null) return veredito("UNKNOWN", "health_unexpected_response", latencyMs, null);
  if (ehSucesso(httpStatus)) return veredito("ONLINE", null, latencyMs, httpStatus);
  if (httpStatus >= 500) return veredito("OFFLINE", "health_http_5xx", latencyMs, httpStatus);
  if (httpStatus >= 400) return veredito("DEGRADED", "health_http_4xx", latencyMs, httpStatus);
  // 1xx e 3xx sobram só se o fetch não seguiu o redirecionamento: o alvo está
  // alcançável, mas a resposta não é a esperada.
  return veredito("DEGRADED", "health_unexpected_response", latencyMs, httpStatus);
}

// Supabase (raiz do PostgREST): é só uma checagem de que o portal responde e
// aplica a política dele. Desde 2026 o Supabase rejeita (401/403) chaves anon
// nessa raiz, e isso é a política esperada, não falha: conta como ONLINE com
// source "policy_probe". 404 e demais 4xx são DEGRADED; 408 e 5xx, OFFLINE.
function classificarSupabase(resposta, latencyMs) {
  const httpStatus = statusHttpDe(resposta);
  if (httpStatus == null) return veredito("UNKNOWN", "supabase_invalid_response", latencyMs, null);
  if (ehSucesso(httpStatus)) return veredito("ONLINE", null, latencyMs, httpStatus);
  if (chaveRecusada(httpStatus)) return veredito("ONLINE", null, latencyMs, httpStatus, { source: "policy_probe" });
  if (httpStatus === 408) return veredito("OFFLINE", "supabase_timeout", latencyMs, httpStatus);
  if (httpStatus >= 500) return veredito("OFFLINE", "supabase_unavailable", latencyMs, httpStatus);
  return veredito("DEGRADED", "supabase_unexpected_response", latencyMs, httpStatus);
}

// Login (GoTrue): ONLINE só em 2xx. 401/403 indica problema com a chave
// (talvez revogada ou errada): DEGRADED, não OFFLINE. 5xx é OFFLINE.
function classificarLogin(resposta, latencyMs) {
  const httpStatus = statusHttpDe(resposta);
  if (httpStatus == null) return veredito("UNKNOWN", "auth_invalid_response", latencyMs, null);
  if (ehSucesso(httpStatus)) return veredito("ONLINE", null, latencyMs, httpStatus);
  if (chaveRecusada(httpStatus)) return veredito("DEGRADED", "auth_key_rejected", latencyMs, httpStatus);
  if (httpStatus >= 500) return veredito("OFFLINE", "auth_unavailable", latencyMs, httpStatus);
  return veredito("DEGRADED", "auth_unexpected_response", latencyMs, httpStatus);
}

// Tempo real: 101 (troca de protocolo aceita) é ONLINE; 401/403 e 429 são
// DEGRADED; 5xx é OFFLINE; qualquer outro status HTTP, ou a falta dele, foge
// do esperado: UNKNOWN.
function classificarTempoReal(httpStatus, latencyMs) {
  if (typeof httpStatus !== "number") return veredito("UNKNOWN", "realtime_invalid_response", latencyMs, null);
  if (httpStatus === 101) return veredito("ONLINE", null, latencyMs, httpStatus);
  if (chaveRecusada(httpStatus)) return veredito("DEGRADED", "realtime_key_rejected", latencyMs, httpStatus);
  if (httpStatus === 429) return veredito("DEGRADED", "realtime_rate_limited", latencyMs, httpStatus);
  if (httpStatus >= 500) return veredito("OFFLINE", "realtime_unavailable", latencyMs, httpStatus);
  return veredito("UNKNOWN", "realtime_invalid_response", latencyMs, httpStatus);
}

// Sonda HTTP genérica: consulta a memória curta, faz a chamada com prazo,
// classifica pelo status e guarda. Erro de rede ou timeout vira OFFLINE com o
// código informado. O `source` padrão é "probe" e a classificação pode
// trocá-lo (a do Supabase usa "policy_probe").
async function sondarPorHttp({ chave, chamar, classificar, codigoDeTimeout, codigoDeRede }) {
  const guardado = memoriaDasSondas.ler(chave);
  if (guardado) return guardado;

  const inicio = Date.now();
  const falhaDaSonda = (erro) => ({
    status: "OFFLINE",
    errorCode: erro?.name === "AbortError" ? codigoDeTimeout : codigoDeRede,
    latencyMs: Date.now() - inicio,
    httpStatus: null,
  });
  const resultado = await comPrazo(PRAZO_DAS_SONDAS_MS, chamar)
    .then((resposta) => classificar(resposta, Date.now() - inicio))
    .catch(falhaDaSonda);

  const verificado = { source: "probe", ...resultado, checkedAt: new Date().toISOString() };
  memoriaDasSondas.guardar(chave, verificado);
  return verificado;
}

const sondarFrontendOuApi = (chave, url) => sondarPorHttp({
  chave,
  chamar: (signal) => fetch(url, { method: "GET", signal }),
  classificar: classificarFrontendOuApi,
  codigoDeTimeout: "health_timeout",
  codigoDeRede: "health_network_error",
});

// Só o cabeçalho `apikey` (o mínimo): nunca o Authorization do operador, nunca
// a service_role, nunca tokens do GitHub ou da Vercel.
const sondarSupabase = (chave, url, apikey) => sondarPorHttp({
  chave,
  chamar: (signal) => fetch(`${url}/rest/v1/`, { method: "GET", signal, headers: { apikey } }),
  classificar: classificarSupabase,
  codigoDeTimeout: "supabase_timeout",
  codigoDeRede: "supabase_network_error",
});

const sondarLogin = (chave, url, apikey) => sondarPorHttp({
  chave,
  chamar: (signal) => fetch(`${url}/auth/v1/health`, { method: "GET", signal, headers: { apikey } }),
  classificar: classificarLogin,
  codigoDeTimeout: "auth_timeout",
  codigoDeRede: "auth_network_error",
});

// Opções do GET de handshake WebSocket. A apikey vai APENAS na query string
// (contrato do protocolo Realtime), nunca em cabeçalho, log ou erro.
const VERSAO_DO_WEBSOCKET = "13";

function opcoesDoHandshake(host, apikey) {
  const caminho = `/realtime/v1/websocket?apikey=${encodeURIComponent(apikey)}&vsn=1.0.0`;
  const cabecalhos = {
    "Sec-WebSocket-Version": VERSAO_DO_WEBSOCKET,
    "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
    Connection: "Upgrade",
    Upgrade: "websocket",
    Host: host,
  };
  return { host, path: caminho, method: "GET", timeout: PRAZO_DAS_SONDAS_MS, headers: cabecalhos };
}

// Handshake WebSocket real e mínimo, com node:https: só o GET com os
// cabeçalhos de Upgrade. Ao receber o upgrade (101) ou qualquer resposta HTTP,
// o socket é destruído na hora: nenhum frame é enviado e nenhum canal é criado.
// O corpo da resposta nunca é lido. É uma Promise sobre https.request para os
// testes poderem simular o node:https.
function abrirRequisicao(host, apikey) {
  try {
    return https.request(opcoesDoHandshake(host, apikey));
  } catch {
    return null;
  }
}

function fazerHandshakeDoTempoReal(host, apikey) {
  return new Promise((resolver) => {
    const inicio = Date.now();
    let encerrado = false;
    const concluir = (resultado) => {
      if (encerrado) return;
      encerrado = true;
      resolver(resultado);
    };
    const falhou = (codigo) => concluir({
      status: "OFFLINE", errorCode: codigo, latencyMs: Date.now() - inicio, httpStatus: null,
    });

    // Classifica o status recebido e solta a conexão sem ler o corpo.
    const encerrarComResposta = (resposta, soltarConexao) => {
      const resultado = classificarTempoReal(resposta.statusCode, Date.now() - inicio);
      soltarConexao();
      concluir(resultado);
    };

    const requisicao = abrirRequisicao(host, apikey);
    if (!requisicao) return falhou("realtime_network_error");

    const ouvintes = {
      upgrade: (resposta, socket) => encerrarComResposta(resposta, () => socket.destroy()),
      response: (resposta) => encerrarComResposta(resposta, () => resposta.resume()),
      timeout: () => {
        requisicao.destroy();
        falhou("realtime_timeout");
      },
      error: () => falhou("realtime_network_error"),
    };
    for (const [evento, ouvinte] of Object.entries(ouvintes)) requisicao.on(evento, ouvinte);

    requisicao.end();
  });
}

async function sondarTempoReal(chave, url, apikey) {
  const guardado = memoriaDasSondas.ler(chave);
  if (guardado) return guardado;

  const resultado = await fazerHandshakeDoTempoReal(new URL(url).host, apikey);
  const verificado = { source: "probe", ...resultado, checkedAt: new Date().toISOString() };
  memoriaDasSondas.guardar(chave, verificado);
  return verificado;
}

// Verificação por ambiente: sem a chave anon dele não há chamada nenhuma
// (UNKNOWN / not_configured, sem latência).
async function verificarNoAmbiente(ambiente, alvos, codigoNaoConfigurado, sondar) {
  const apikey = chaveAnonDoAmbiente(ambiente);
  const naoConfigurado = { status: "UNKNOWN", checkedAt: null, latencyMs: null, errorCode: codigoNaoConfigurado, source: "not_configured" };
  return apikey ? sondar(alvos[ambiente].cacheKey, alvos[ambiente].url, apikey) : naoConfigurado;
}

// Falha inesperada de uma sonda (que não deveria acontecer, pois cada uma
// captura os próprios erros): vira UNKNOWN em vez de derrubar as demais.
const sondaComFalhaInesperada = (codigo) => ({
  status: "UNKNOWN", checkedAt: new Date().toISOString(), latencyMs: null, errorCode: codigo, source: "probe",
});

const valorOuFalha = (resultado, codigo) =>
  (resultado.status === "fulfilled" ? resultado.value : sondaComFalhaInesperada(codigo));

async function dadosDeSaude() {
  const sondas = [];
  for (const ambiente of ["homologacao", "producao"]) {
    for (const verificacao of ["frontend", "api"]) {
      sondas.push({ ambiente, verificacao, ...ALVOS_FRONTEND_E_API[ambiente][verificacao] });
    }
  }

  // Isolamento: uma falha de rede ou de timeout numa sonda não apaga o
  // resultado das outras (allSettled).
  const resultadosDasSondas = await Promise.allSettled(
    sondas.map((sonda) => sondarFrontendOuApi(sonda.cacheKey, sonda.url)),
  );
  const porAmbiente = { homologacao: {}, producao: {} };
  resultadosDasSondas.forEach((resultado, posicao) => {
    const sonda = sondas[posicao];
    porAmbiente[sonda.ambiente][sonda.verificacao] = valorOuFalha(resultado, "health_unknown_error");
  });

  // Supabase, login e tempo real são independentes entre si e dos demais:
  // cada grupo roda no seu próprio allSettled, um depois do outro.
  const rodarGrupo = async (alvos, codigoNaoConfigurado, sondar, codigoDaFalha) => {
    const resultados = await Promise.allSettled([
      verificarNoAmbiente("homologacao", alvos, codigoNaoConfigurado, sondar),
      verificarNoAmbiente("producao", alvos, codigoNaoConfigurado, sondar),
    ]);
    return resultados.map((resultado) => valorOuFalha(resultado, codigoDaFalha));
  };

  const doSupabase = await rodarGrupo(ALVOS_SUPABASE, "supabase_not_configured", sondarSupabase, "supabase_invalid_response");
  const doLogin = await rodarGrupo(ALVOS_DO_LOGIN, "auth_not_configured", sondarLogin, "auth_invalid_response");
  const doTempoReal = await rodarGrupo(ALVOS_DO_TEMPO_REAL, "realtime_not_configured", sondarTempoReal, "realtime_invalid_response");

  const montar = (ambiente, posicao) => ({
    frontend: porAmbiente[ambiente].frontend,
    api: porAmbiente[ambiente].api,
    supabase: doSupabase[posicao],
    auth: doLogin[posicao],
    realtime: doTempoReal[posicao],
  });

  const environments = { homologacao: montar("homologacao", 0), producao: montar("producao", 1) };
  return { environments };
}

// ───────────── demais recursos e entrada ─────────────

const dadosDoHistorico = () => ({ items: [], source: "not_connected" });

// Métricas do banco (Monitoramento do Banco): cada site mostra só o próprio
// ambiente, o que é mais simples e mais seguro do que um ler o outro (sem
// chave cruzada nem risco de rótulo trocado).
const dadosDoBanco = () => buscarMetricasDoProprioBanco();

const ORIGEM_PADRAO_DO_ENVELOPE = {
  ...{ environments: "static" },
  ...Object.fromEntries(["compare", "deployments", "health", "history"].map((recurso) => [recurso, "not_connected"])),
  database: "live",
};

const RECURSOS = {
  environments: dadosDosAmbientes,
  compare: dadosDaComparacao,
  deployments: dadosDasPublicacoes,
  health: dadosDeSaude,
  history: dadosDoHistorico,
  database: dadosDoBanco,
};

// Em "compare" o source depende da execução (not_configured, github,
// github_error); nos demais recursos vale o rótulo fixo.
function origemDoEnvelope(recurso, dados) {
  const temOrigemPropria = dados && typeof dados === "object" && !Array.isArray(dados) && "source" in dados;
  return temOrigemPropria ? dados.source : ORIGEM_PADRAO_DO_ENVELOPE[recurso];
}

// O recurso é obrigatório (sem padrão implícito) para quem consulta sempre
// declarar o que espera. Ausente ou desconhecido: nenhum coletor.
function coletorDoRecurso(req) {
  const recurso = clean(req.query?.resource, 40);
  const coletor = recurso ? RECURSOS[recurso] : null;
  return { recurso, coletor };
}

export default async function handler(pedido, res) {
  if (pedido.method !== "GET") {
    res.setHeader("Allow", "GET");
    return responder(res, 405, { error: "method_not_allowed" });
  }

  const acesso = await conferirAcesso(pedido);
  if (acesso.status !== 200) return responder(res, acesso.status, { error: acesso.error });

  const { recurso, coletor } = coletorDoRecurso(pedido);
  if (!coletor) return responder(res, 400, { error: "resource_invalido" });

  const dados = await coletor();
  return responder(res, 200, {
    ok: true,
    resource: recurso,
    source: origemDoEnvelope(recurso, dados),
    generatedAt: new Date().toISOString(),
    data: dados,
  });
}
