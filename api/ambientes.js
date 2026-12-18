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

import https from "node:https";
import crypto from "node:crypto";
import { buscarMetricasDoProprioBanco } from "../server/db-metrics.js";

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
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
async function buscarUsuarioDoToken(token) {
  try {
    const resposta = await fetch(`${urlDoSupabase()}/auth/v1/user`, {
      headers: { apikey: chaveDeServico(), authorization: `Bearer ${token}` },
    });
    if (!resposta.ok) return { falha: { status: 401, error: "Token inválido." } };
    return { usuario: await resposta.json() };
  } catch {
    return { falha: { status: 500, error: "Erro interno ao validar sessão." } };
  }
}

// No ilike, "_" e "%" são curingas: sem escapar, um e-mail parecido casaria
// com o de outra pessoa.
async function buscarPerfilPorEmail(email) {
  const filtro = encodeURIComponent(email.replace(/[\\%_*]/g, "\\$&"));
  const falha = { falha: { status: 500, error: "Erro interno ao validar operador." } };
  try {
    const resposta = await fetch(
      `${urlDoSupabase()}/rest/v1/tab_usuarios?email=ilike.${filtro}&select=ativo,super_admin,loja_id,ids_acesso&limit=1`,
      { headers: { apikey: chaveDeServico(), authorization: `Bearer ${chaveDeServico()}` } },
    );
    if (!resposta.ok) return falha;
    return { linhas: await resposta.json() };
  } catch {
    return falha;
  }
}

async function conferirAcesso(req) {
  const cabecalho = req.headers.authorization || req.headers.Authorization || "";
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
  if (!token) return { status: 401, error: "Token ausente." };
  if (!chaveDeServico() || !urlDoSupabase()) {
    return { status: 500, error: "Configuração do servidor indisponível." };
  }

  const sessao = await buscarUsuarioDoToken(token);
  if (sessao.falha) return sessao.falha;

  const email = clean(sessao.usuario?.email, 160)?.toLowerCase();
  if (!email) return { status: 401, error: "Token inválido." };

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
      if (Date.now() > item.venceEm) {
        itens.delete(chave);
        return null;
      }
      return item.valor;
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
async function pegarJsonComPrazo(url, { prazoMs, cabecalhos, comLimite = false }) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), prazoMs);
  try {
    const resposta = await fetch(url, { signal: controle.signal, headers: cabecalhos });
    let corpo = null;
    let parseError = false;
    try {
      corpo = await resposta.json();
    } catch {
      parseError = true;
    }
    const resultado = { ok: resposta.ok, status: resposta.status, body: corpo, parseError };
    if (comLimite) {
      resultado.rateLimitRemaining = typeof resposta.headers?.get === "function"
        ? resposta.headers.get("x-ratelimit-remaining")
        : null;
    }
    return resultado;
  } catch (erro) {
    if (erro?.name === "AbortError") return { ok: false, status: 0, timeout: true };
    return { ok: false, status: 0, networkError: true };
  } finally {
    clearTimeout(relogio);
  }
}

const lerDoGithub = (caminho, token) => pegarJsonComPrazo(`${URL_API_GITHUB}${caminho}`, {
  prazoMs: PRAZO_GITHUB_MS,
  comLimite: true,
  cabecalhos: {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "PedidoPrime-Ambientes/1.0",
  },
});

// Transforma qualquer falha do GitHub num código limpo: nunca repassa corpo
// bruto nem pilha de erro ao navegador.
function codigoDeErroDoGithub(resultado) {
  if (resultado.timeout) return "github_timeout";
  if (resultado.networkError) return "github_unavailable";
  const status = resultado.status;
  if (status === 401) return "github_auth_failed";
  if (status === 403) {
    const mensagem = String(resultado.body?.message || "").toLowerCase();
    const estourouLimite = resultado.rateLimitRemaining === "0" || mensagem.includes("rate limit");
    return estourouLimite ? "github_rate_limited" : "github_forbidden";
  }
  if (status === 404) return "github_not_found";
  if (status >= 500) return "github_unavailable";
  return "github_unknown_error";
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

const buscarComparacao = (token) => lerDoGithubComMemoria(
  `compare:${BRANCH_DE_PRODUCAO}...${BRANCH_DE_HOMOLOGACAO}`,
  `/repos/${DONO_DO_REPOSITORIO}/${NOME_DO_REPOSITORIO}/compare/${BRANCH_DE_PRODUCAO}...${BRANCH_DE_HOMOLOGACAO}`,
  token,
);

// Commit do GitHub (mesmo formato em branches.commit e compare.commits[i]) sem
// o e-mail do autor e com a mensagem cortada na primeira linha (até 200).
function resumirCommit(bruto) {
  const sha = bruto?.sha ? String(bruto.sha) : null;
  if (!sha) return null;
  const primeiraLinha = clean(bruto?.commit?.message, 2000)?.split("\n")[0]?.slice(0, 200) || "";
  return {
    sha,
    shortSha: sha.slice(0, 7),
    message: primeiraLinha,
    author: clean(bruto?.commit?.author?.name, 100) || clean(bruto?.author?.login, 100) || null,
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

const AMBIENTES = [
  {
    environment: "homologacao",
    label: "Homologação",
    url: "https://homologacao.pedidoprime.com.br",
    branch: BRANCH_DE_HOMOLOGACAO,
  },
  {
    environment: "producao",
    label: "Produção",
    url: "https://pedidoprime.com.br",
    branch: BRANCH_DE_PRODUCAO,
  },
];

const ambienteSemCommit = (ambiente, source, extras = {}) => ({
  ...ambiente,
  status: "UNKNOWN",
  commit: null,
  deploy: null,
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
    return {
      ...ambiente,
      status: "UNKNOWN",
      commit: resumirCommit(resultado.body.commit),
      deploy: null,
      source: "github",
    };
  }));
}

// ───────────── recurso: compare ─────────────

const comparacaoVazia = (source, errorCode) => ({
  status: "UNKNOWN",
  source,
  errorCode,
  ahead: null,
  behind: null,
  mergeBase: null,
  commits: [],
  files: [],
  truncated: false,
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

  return {
    status: situacaoDaComparacao(corpo.status),
    source: "github",
    ahead: typeof corpo.ahead_by === "number" ? corpo.ahead_by : null,
    behind: typeof corpo.behind_by === "number" ? corpo.behind_by : null,
    mergeBase: corpo.merge_base_commit?.sha ? String(corpo.merge_base_commit.sha) : null,
    commits,
    files,
    truncated: commitsBrutos.length > MAX_ITENS_GITHUB || arquivosBrutos.length > MAX_ITENS_GITHUB,
  };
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

const AMBIENTES_NA_VERCEL = [
  {
    environment: "homologacao", branch: "homologacao", tokenKey: "hmlToken", projectIdKey: "hmlProjectId", cacheKey: "vercel-hml",
  },
  {
    environment: "producao", branch: "main", tokenKey: "prodToken", projectIdKey: "prodProjectId", cacheKey: "vercel-prod",
  },
];

const configuracaoDaVercel = () => ({
  hmlToken: process.env.VERCEL_HML_READ_TOKEN || "",
  prodToken: process.env.VERCEL_PROD_READ_TOKEN || "",
  hmlProjectId: process.env.VERCEL_HML_PROJECT_ID || "",
  prodProjectId: process.env.VERCEL_PROD_PROJECT_ID || "",
});

// A configuração vale POR AMBIENTE: a homologação pode estar configurada com
// a produção não (e o contrário). Nunca um teste único para os dois.
const vercelConfiguradaPara = (ambiente, config) =>
  Boolean(config[ambiente.tokenKey] && config[ambiente.projectIdKey]);

const lerDaVercel = (caminho, token) => pegarJsonComPrazo(`${URL_API_VERCEL}${caminho}`, {
  prazoMs: PRAZO_VERCEL_MS,
  cabecalhos: { Authorization: `Bearer ${token}`, Accept: "application/json" },
});

function codigoDeErroDaVercel(resultado) {
  if (resultado.timeout) return "vercel_timeout";
  if (resultado.networkError) return "vercel_unavailable";
  const status = resultado.status;
  if (status === 401) return "vercel_auth_failed";
  if (status === 403) return "vercel_forbidden";
  if (status === 404) return "vercel_not_found";
  if (status === 429) return "vercel_rate_limited";
  if (status >= 500) return "vercel_unavailable";
  return "vercel_unknown_error";
}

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
  const id = clean(bruta?.uid ?? bruta?.id, 100);
  if (!id) return null;

  const criadaEm = paraDataIso(bruta?.created ?? bruta?.createdAt);
  const prontaEm = paraDataIso(bruta?.ready ?? bruta?.readyAt);
  let duracaoMs = null;
  if (criadaEm && prontaEm) {
    const diferenca = new Date(prontaEm).getTime() - new Date(criadaEm).getTime();
    if (Number.isFinite(diferenca) && diferenca >= 0) duracaoMs = diferenca;
  }

  return {
    environment: ambiente.environment,
    id,
    status: situacaoDaPublicacao(bruta?.state ?? bruta?.readyState),
    url: enderecoDaPublicacao(bruta?.url),
    createdAt: criadaEm,
    readyAt: prontaEm,
    durationMs: duracaoMs,
    commitSha: clean(bruta?.meta?.githubCommitSha ?? bruta?.meta?.gitCommitSha, 64),
    branch: ambiente.branch,
  };
}

async function buscarPublicacoes(ambiente, config) {
  // Validação isolada: faltar o token ou o projeto DESTE ambiente nunca
  // impede a consulta do outro.
  if (!vercelConfiguradaPara(ambiente, config)) {
    return { errorCode: "vercel_not_configured", notConfigured: true };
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

  const items = brutas
    .slice(0, MAX_PUBLICACOES_POR_AMBIENTE)
    .map((item) => resumirPublicacao(item, ambiente))
    .filter(Boolean);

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
    return {
      source: "not_configured",
      items: [],
      errors: AMBIENTES_NA_VERCEL.map((ambiente) => ({
        environment: ambiente.environment,
        errorCode: "vercel_not_configured",
      })),
    };
  }

  const resultados = await Promise.allSettled(
    AMBIENTES_NA_VERCEL.map((ambiente) => buscarPublicacoes(ambiente, config)),
  );

  const items = [];
  const errors = [];
  let algumTruncado = false;
  let algumOk = false;
  let algumFalhou = false;

  resultados.forEach((resultado, posicao) => {
    const ambiente = AMBIENTES_NA_VERCEL[posicao];
    const desfecho = resultado.status === "fulfilled" ? resultado.value : { errorCode: "vercel_unknown_error" };
    if (desfecho.errorCode) {
      algumFalhou = true;
      errors.push({ environment: ambiente.environment, errorCode: desfecho.errorCode });
      return;
    }
    algumOk = true;
    items.push(...desfecho.items);
    if (desfecho.truncated) algumTruncado = true;
  });

  let source = "vercel_error";
  if (algumOk) source = algumFalhou ? "partial" : "vercel";

  const resposta = { source, items: items.slice(0, MAX_PUBLICACOES_NO_TOTAL) };
  if (algumTruncado || items.length > MAX_PUBLICACOES_NO_TOTAL) resposta.truncated = true;
  if (errors.length) resposta.errors = errors;
  return resposta;
}

// ───────────── recurso: health ─────────────
// Todas as sondas são GET sem escrita e nunca leem o corpo da resposta: só o
// status HTTP classifica o resultado. Cada ambiente usa apenas a sua própria
// chave pública (anon), nunca a do outro e nunca a service_role.
const PRAZO_DAS_SONDAS_MS = 5000;

const memoriaDasSondas = criarMemoriaCurta(15000);

const ALVOS_FRONTEND_E_API = {
  homologacao: {
    frontend: { url: "https://homologacao.pedidoprime.com.br", cacheKey: "health:hml:frontend" },
    api: { url: "https://homologacao.pedidoprime.com.br/api/access-event", cacheKey: "health:hml:api" },
  },
  producao: {
    frontend: { url: "https://pedidoprime.com.br", cacheKey: "health:prod:frontend" },
    api: { url: "https://pedidoprime.com.br/api/access-event", cacheKey: "health:prod:api" },
  },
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

// Frontend e API: ONLINE só em 2xx. 5xx é OFFLINE. Outros 4xx (inclusive
// 401/403 e 404) são DEGRADED (o alvo respondeu, mas fora do esperado, o que
// não prova indisponibilidade total). Status ausente ou que não é número não
// dá para classificar: UNKNOWN.
function classificarFrontendOuApi(resposta, latencyMs) {
  const httpStatus = statusHttpDe(resposta);
  if (httpStatus == null) {
    return { status: "UNKNOWN", errorCode: "health_unexpected_response", latencyMs, httpStatus: null };
  }
  if (httpStatus >= 200 && httpStatus < 300) return { status: "ONLINE", errorCode: null, latencyMs, httpStatus };
  if (httpStatus >= 500) return { status: "OFFLINE", errorCode: "health_http_5xx", latencyMs, httpStatus };
  if (httpStatus >= 400) return { status: "DEGRADED", errorCode: "health_http_4xx", latencyMs, httpStatus };
  // 1xx e 3xx sobram só se o fetch não seguiu o redirecionamento: o alvo está
  // alcançável, mas a resposta não é a esperada.
  return { status: "DEGRADED", errorCode: "health_unexpected_response", latencyMs, httpStatus };
}

// Supabase (raiz do PostgREST): é só uma checagem de que o portal responde e
// aplica a política dele. Desde 2026 o Supabase rejeita (401/403) chaves anon
// nessa raiz, e isso é a política esperada, não falha: conta como ONLINE com
// source "policy_probe". 404 e demais 4xx são DEGRADED; 408 e 5xx, OFFLINE.
function classificarSupabase(resposta, latencyMs) {
  const httpStatus = statusHttpDe(resposta);
  if (httpStatus == null) {
    return { status: "UNKNOWN", errorCode: "supabase_invalid_response", latencyMs, httpStatus: null };
  }
  if (httpStatus >= 200 && httpStatus < 300) return { status: "ONLINE", errorCode: null, latencyMs, httpStatus };
  if (httpStatus === 401 || httpStatus === 403) {
    return { status: "ONLINE", errorCode: null, latencyMs, httpStatus, source: "policy_probe" };
  }
  if (httpStatus === 408) return { status: "OFFLINE", errorCode: "supabase_timeout", latencyMs, httpStatus };
  if (httpStatus >= 500) return { status: "OFFLINE", errorCode: "supabase_unavailable", latencyMs, httpStatus };
  return { status: "DEGRADED", errorCode: "supabase_unexpected_response", latencyMs, httpStatus };
}

// Login (GoTrue): ONLINE só em 2xx. 401/403 indica problema com a chave
// (talvez revogada ou errada): DEGRADED, não OFFLINE. 5xx é OFFLINE.
function classificarLogin(resposta, latencyMs) {
  const httpStatus = statusHttpDe(resposta);
  if (httpStatus == null) {
    return { status: "UNKNOWN", errorCode: "auth_invalid_response", latencyMs, httpStatus: null };
  }
  if (httpStatus >= 200 && httpStatus < 300) return { status: "ONLINE", errorCode: null, latencyMs, httpStatus };
  if (httpStatus === 401 || httpStatus === 403) {
    return { status: "DEGRADED", errorCode: "auth_key_rejected", latencyMs, httpStatus };
  }
  if (httpStatus >= 500) return { status: "OFFLINE", errorCode: "auth_unavailable", latencyMs, httpStatus };
  return { status: "DEGRADED", errorCode: "auth_unexpected_response", latencyMs, httpStatus };
}

// Tempo real: 101 (troca de protocolo aceita) é ONLINE; 401/403 e 429 são
// DEGRADED; 5xx é OFFLINE; qualquer outro status HTTP, ou a falta dele, foge
// do esperado: UNKNOWN.
function classificarTempoReal(httpStatus, latencyMs) {
  if (typeof httpStatus !== "number") {
    return { status: "UNKNOWN", errorCode: "realtime_invalid_response", latencyMs, httpStatus: null };
  }
  if (httpStatus === 101) return { status: "ONLINE", errorCode: null, latencyMs, httpStatus };
  if (httpStatus === 401 || httpStatus === 403) {
    return { status: "DEGRADED", errorCode: "realtime_key_rejected", latencyMs, httpStatus };
  }
  if (httpStatus === 429) return { status: "DEGRADED", errorCode: "realtime_rate_limited", latencyMs, httpStatus };
  if (httpStatus >= 500) return { status: "OFFLINE", errorCode: "realtime_unavailable", latencyMs, httpStatus };
  return { status: "UNKNOWN", errorCode: "realtime_invalid_response", latencyMs, httpStatus };
}

// Sonda HTTP genérica: consulta a memória curta, faz a chamada com prazo,
// classifica pelo status e guarda. Erro de rede ou timeout vira OFFLINE com o
// código informado. O `source` padrão é "probe" e a classificação pode
// trocá-lo (a do Supabase usa "policy_probe").
async function sondarPorHttp({ chave, chamar, classificar, codigoDeTimeout, codigoDeRede }) {
  const guardado = memoriaDasSondas.ler(chave);
  if (guardado) return guardado;

  const inicio = Date.now();
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), PRAZO_DAS_SONDAS_MS);
  let resultado;
  try {
    const resposta = await chamar(controle.signal);
    resultado = classificar(resposta, Date.now() - inicio);
  } catch (erro) {
    const codigo = erro?.name === "AbortError" ? codigoDeTimeout : codigoDeRede;
    resultado = { status: "OFFLINE", errorCode: codigo, latencyMs: Date.now() - inicio, httpStatus: null };
  } finally {
    clearTimeout(relogio);
  }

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

// Handshake WebSocket real e mínimo, com node:https: só o GET com os
// cabeçalhos de Upgrade. A apikey vai APENAS na query string (contrato do
// protocolo Realtime), nunca em cabeçalho, log ou erro. Ao receber o upgrade
// (101) ou qualquer resposta HTTP, o socket é destruído na hora: nenhum frame
// é enviado e nenhum canal é criado. O corpo da resposta nunca é lido. É uma
// Promise sobre https.request para os testes poderem simular o node:https.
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

    let requisicao;
    try {
      requisicao = https.request({
        host,
        path: `/realtime/v1/websocket?apikey=${encodeURIComponent(apikey)}&vsn=1.0.0`,
        method: "GET",
        timeout: PRAZO_DAS_SONDAS_MS,
        headers: {
          Host: host,
          Upgrade: "websocket",
          Connection: "Upgrade",
          "Sec-WebSocket-Key": crypto.randomBytes(16).toString("base64"),
          "Sec-WebSocket-Version": "13",
        },
      });
    } catch {
      falhou("realtime_network_error");
      return;
    }

    requisicao.on("upgrade", (resposta, socket) => {
      const resultado = classificarTempoReal(resposta.statusCode, Date.now() - inicio);
      socket.destroy();
      concluir(resultado);
    });

    requisicao.on("response", (resposta) => {
      const resultado = classificarTempoReal(resposta.statusCode, Date.now() - inicio);
      resposta.resume();
      concluir(resultado);
    });

    requisicao.on("timeout", () => {
      requisicao.destroy();
      falhou("realtime_timeout");
    });

    requisicao.on("error", () => falhou("realtime_network_error"));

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
  if (!apikey) {
    return {
      status: "UNKNOWN", checkedAt: null, latencyMs: null, errorCode: codigoNaoConfigurado, source: "not_configured",
    };
  }
  const alvo = alvos[ambiente];
  return sondar(alvo.cacheKey, alvo.url, apikey);
}

// Falha inesperada de uma sonda (que não deveria acontecer, pois cada uma
// captura os próprios erros): vira UNKNOWN em vez de derrubar as demais.
const sondaComFalhaInesperada = (codigo) => ({
  status: "UNKNOWN", checkedAt: new Date().toISOString(), latencyMs: null, errorCode: codigo, source: "probe",
});

const valorOuFalha = (resultado, codigo) =>
  (resultado.status === "fulfilled" ? resultado.value : sondaComFalhaInesperada(codigo));

async function dadosDeSaude() {
  const sondas = [
    { ambiente: "homologacao", verificacao: "frontend", ...ALVOS_FRONTEND_E_API.homologacao.frontend },
    { ambiente: "homologacao", verificacao: "api", ...ALVOS_FRONTEND_E_API.homologacao.api },
    { ambiente: "producao", verificacao: "frontend", ...ALVOS_FRONTEND_E_API.producao.frontend },
    { ambiente: "producao", verificacao: "api", ...ALVOS_FRONTEND_E_API.producao.api },
  ];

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

  return {
    environments: {
      homologacao: montar("homologacao", 0),
      producao: montar("producao", 1),
    },
  };
}

// ───────────── demais recursos e entrada ─────────────

const dadosDoHistorico = () => ({ items: [], source: "not_connected" });

// Métricas do banco (Monitoramento do Banco): cada site mostra só o próprio
// ambiente, o que é mais simples e mais seguro do que um ler o outro (sem
// chave cruzada nem risco de rótulo trocado).
const dadosDoBanco = () => buscarMetricasDoProprioBanco();

const ORIGEM_PADRAO_DO_ENVELOPE = {
  environments: "static",
  compare: "not_connected",
  deployments: "not_connected",
  health: "not_connected",
  history: "not_connected",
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

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return responder(res, 405, { error: "method_not_allowed" });
  }

  const acesso = await conferirAcesso(req);
  if (acesso.status !== 200) return responder(res, acesso.status, { error: acesso.error });

  // O recurso é obrigatório (sem padrão implícito) para quem consulta sempre
  // declarar o que espera. Ausente ou desconhecido: 400.
  const recurso = clean(req.query?.resource, 40);
  const montar = recurso ? RECURSOS[recurso] : null;
  if (!montar) return responder(res, 400, { error: "resource_invalido" });

  const dados = await montar();
  // Em "compare" o source depende da execução (not_configured, github,
  // github_error); nos demais recursos vale o rótulo fixo.
  const temOrigemPropria = dados && typeof dados === "object" && !Array.isArray(dados) && "source" in dados;
  return responder(res, 200, {
    ok: true,
    resource: recurso,
    source: temOrigemPropria ? dados.source : ORIGEM_PADRAO_DO_ENVELOPE[recurso],
    generatedAt: new Date().toISOString(),
    data: dados,
  });
}
