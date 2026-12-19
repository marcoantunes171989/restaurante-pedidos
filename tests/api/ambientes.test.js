import {
  afterEach, beforeEach, describe, expect, it, vi,
} from "vitest";
import https from "node:https";
import rotaAmbientes from "../../api/ambientes.js";

const handler = rotaAmbientes;

// =============================================================================
// /api/ambientes: backend somente leitura e protegido.
//   - Microgate 09: método HTTP, autenticação/autorização e os 5 resources do contrato.
//   - Microgate 11: integração read-only com o GitHub (environments e compare).
// Nenhum teste fala com Homologação, Produção ou GitHub de verdade: todo fetch é simulado.
// =============================================================================

// ─── Requisição e resposta falsas ───────────────────────────────────────────

function montarRequisicao({ method = "GET", headers = {}, query = {} } = {}) {
  return { headers, method, query };
}

/** Resposta falsa: guarda status, cabeçalhos e o corpo escrito por `end()`. */
function montarResposta() {
  const resposta = {
      body: null,
      headers: {},
      statusCode: 200,
      setHeader(chave, valor) { this.headers[chave] = valor; },
      end(conteudo) { this.body = conteudo; },
      corpoJson() { return JSON.parse(this.body); },
  };
  return resposta;
}

/** Chama o handler como operador autenticado pedindo o resource informado e devolve a resposta falsa. */
async function consultarRecurso(recurso, token = "jwt") {
  const resposta = montarResposta();
  await handler(montarRequisicao({ headers: { authorization: `Bearer ${token}` }, query: { resource: recurso } }), resposta);
  return resposta;
}

// ─── fetch simulado ─────────────────────────────────────────────────────────
// `rotaGithub` e `rotaVercel` são funções (url) => respostaSimulada, chamadas para toda
// requisição a api.github.com / api.vercel.com; sem elas, uma chamada inesperada derruba o teste.
// `saudeRealtime`, quando informada, NÃO simula o fetch (o probe do Realtime já não usa fetch):
// é uma função (host) => resultado e `simularFetch` a liga a `https.request` (node:https)
// por conveniência, mantendo uma única chamada de preparação por teste.
function simularFetch(configuracao = {}) {
  const {
    sessaoValida = true,
    email = "super@teste.com",
    consultaOperadorOk = true,
    linhasOperador = [],
    rotaGithub,
    rotaVercel,
    rotaSaude,
    saudeSupabase,
    saudeAuth,
    saudeRealtime,
    metricasBanco,
  } = configuracao;

  const fetchFalso = vi.fn(async (urlChamada, opcoes) => {
    const alvo = String(urlChamada);

    if (alvo.includes("/auth/v1/user")) {
      if (!sessaoValida) return { ok: false, json: async () => ({}) };
      return { json: async () => ({ email }), ok: true };
    }
    if (alvo.includes("/rest/v1/tab_usuarios")) {
      if (!consultaOperadorOk) return { ok: false, json: async () => [] };
      return { ok: true, json: async () => linhasOperador };
    }
    if (alvo.includes("api.github.com")) {
      if (typeof rotaGithub !== "function") throw new Error(`github fetch inesperado no teste: ${alvo}`);
      return rotaGithub(alvo);
    }
    if (alvo.includes("api.vercel.com")) {
      if (typeof rotaVercel !== "function") throw new Error(`vercel fetch inesperado no teste: ${alvo}`);
      return rotaVercel(alvo);
    }
    if (alvo === URL_PROBE_AUTH_HML || alvo === URL_PROBE_AUTH_PROD) {
      if (typeof saudeAuth !== "function") throw new Error(`auth health fetch inesperado no teste: ${alvo}`);
      return saudeAuth(alvo, opcoes);
    }
    if (alvo === URL_PROBE_SUPABASE_HML || alvo === URL_PROBE_SUPABASE_PROD) {
      if (typeof saudeSupabase !== "function") throw new Error(`supabase health fetch inesperado no teste: ${alvo}`);
      return saudeSupabase(alvo, opcoes);
    }
    if (alvo.includes("pedidoprime.com.br")) {
      if (typeof rotaSaude !== "function") throw new Error(`health fetch inesperado no teste: ${alvo}`);
      return rotaSaude(alvo, opcoes);
    }
    if (alvo.includes("/rpc/app_db_metricas") || alvo.includes("/rpc/app_release_db_metricas")) {
      if (typeof metricasBanco !== "function") throw new Error(`db metrics fetch inesperado no teste: ${alvo}`);
      return metricasBanco(alvo, opcoes);
    }
    throw new Error(`fetch inesperado no teste: ${alvo}`);
  });

  vi.stubGlobal("fetch", fetchFalso);
  if (typeof saudeRealtime === "function") simularHttpsRealtime(saudeRealtime);
  return fetchFalso;
}

// ─── Respostas simuladas do GitHub ──────────────────────────────────────────

const cabecalhosComo = (mapa) => ({ get: (nome) => mapa[nome] ?? null });

function githubRespostaOk(corpo, cabecalhos = {}) {
  return { ok: true, status: 200, json: async () => corpo, headers: cabecalhosComo(cabecalhos) };
}

function githubRespostaErro(status, corpo = {}, cabecalhos = {}) {
  return { ok: false, status, json: async () => corpo, headers: cabecalhosComo(cabecalhos) };
}

/** Simula o estouro de tempo de uma consulta (AbortError lançado pelo fetch). */
function lancarAbortError() {
  const erro = new Error("aborted");
  erro.name = "AbortError";
  throw erro;
}
const githubInterrompido = lancarAbortError;
const vercelInterrompido = lancarAbortError;
const saudeTimeout = lancarAbortError;
const supabaseSaudeTimeout = lancarAbortError;
const authSaudeTimeout = lancarAbortError;

/** Os eventos do node:https nunca são síncronos: o teste os entrega no próximo ciclo (setTimeout 0). */
const agendarEvento = (entrega) => setTimeout(entrega, 0);
const MENSAGEM_FALHA_DE_REDE = "network fail";
function lancarFalhaDeRede() {
  throw new Error(MENSAGEM_FALHA_DE_REDE);
}
const saudeErroDeRede = lancarFalhaDeRede;
const supabaseSaudeErroDeRede = lancarFalhaDeRede;
const authSaudeErroDeRede = lancarFalhaDeRede;

function montarCommit(sha, { message = "feat: ajuste", author = "marco", email: emailAutor = "marco@example.com", date = "2026-01-01T10:00:00Z" } = {}) {
  const dadosDoCommit = { message, author: { name: author, email: emailAutor, date } };
  return { author: { login: author }, commit: dadosDoCommit, sha };
}

/** Roteia /branches/homologacao e /branches/main para as funções informadas. */
function roteadorBranchesGithub({ homologacao, main } = {}) {
  return (urlChamada) => {
    if (urlChamada.includes("/branches/homologacao")) return homologacao();
    if (urlChamada.includes("/branches/main")) return main();
    throw new Error(`branch inesperada no teste: ${urlChamada}`);
  };
}

// ─── Respostas simuladas da Vercel ──────────────────────────────────────────

function vercelRespostaOk(deployments) {
  return { json: async () => ({ deployments }), ok: true, status: 200 };
}

function vercelRespostaErro(status, corpo = {}) {
  return { ok: false, status, json: async () => corpo };
}

function montarDeployment(uid, opcoes = {}) {
  const {
    state = "READY",
    url = `${uid}.vercel.app`,
    created = Date.parse("2026-01-01T10:00:00Z"),
    ready = Date.parse("2026-01-01T10:02:00Z"),
    githubCommitSha = "abc1234567890",
  } = opcoes;
  const meta = githubCommitSha ? { githubCommitSha } : {};
  return { created, meta, ready, state, uid, url };
}

/** Roteia as consultas pelo projectId de cada ambiente. */
function roteadorVercel({ homologacao, producao } = {}) {
  return (urlChamada) => {
    if (urlChamada.includes(`projectId=${ID_PROJETO_VERCEL_HML}`)) return homologacao();
    if (urlChamada.includes(`projectId=${ID_PROJETO_VERCEL_PROD}`)) return producao();
    throw new Error(`projeto vercel inesperado no teste: ${urlChamada}`);
  };
}

const ID_PROJETO_VERCEL_HML = "prj_hml_teste";
const ID_PROJETO_VERCEL_PROD = "prj_prod_teste";
const TOKEN_VERCEL_HML = "token-hml-teste";
const TOKEN_VERCEL_PROD = "token-prod-teste";

function configurarAmbienteVercel() {
  process.env.VERCEL_HML_READ_TOKEN = TOKEN_VERCEL_HML;
  process.env.VERCEL_PROD_READ_TOKEN = TOKEN_VERCEL_PROD;
  process.env.VERCEL_HML_PROJECT_ID = ID_PROJETO_VERCEL_HML;
  process.env.VERCEL_PROD_PROJECT_ID = ID_PROJETO_VERCEL_PROD;
}

// ─── Saúde do frontend e da API (HML e PROD) ────────────────────────────────

const URL_FRONTEND_HML = "https://homologacao.pedidoprime.com.br";
const URL_API_HML = "https://homologacao.pedidoprime.com.br/api/access-event";
const URL_FRONTEND_PROD = "https://pedidoprime.com.br";
const URL_API_PROD = "https://pedidoprime.com.br/api/access-event";

/** Resposta de probe: ok quando o status está em 2xx. */
const respostaDeProbe = (status) => ({ ok: status >= 200 && status < 300, status });
const saudeOk = (status = 200) => respostaDeProbe(status);
const saudeErro = (status) => ({ ok: false, status });

/** Roteador padrão: os 4 probes respondem 200, salvo substituições explícitas. */
function roteadorSaude({ hmlFrontend, hmlApi, prodFrontend, prodApi } = {}) {
  return (urlChamada) => {
    if (urlChamada === URL_API_HML) return (hmlApi || saudeOk)();
    if (urlChamada === URL_FRONTEND_HML) return (hmlFrontend || saudeOk)();
    if (urlChamada === URL_API_PROD) return (prodApi || saudeOk)();
    if (urlChamada === URL_FRONTEND_PROD) return (prodFrontend || saudeOk)();
    throw new Error(`health url inesperada no teste: ${urlChamada}`);
  };
}

// ─── Microgate 17: Supabase real (HML e PROD) ───────────────────────────────

const URL_PROBE_SUPABASE_HML = "https://zzixvyspwszewhxzusot.supabase.co/rest/v1/";
const URL_PROBE_SUPABASE_PROD = "https://rwnzggjxhxnfrhstbxkm.supabase.co/rest/v1/";
const CHAVE_ANON_SUPABASE_HML = "anon-hml-teste";
const CHAVE_ANON_SUPABASE_PROD = "anon-prod-teste";

const definirChaveSupabaseHml = () => {
  process.env.SUPABASE_HML_ANON_KEY = CHAVE_ANON_SUPABASE_HML;
};
const definirChaveSupabaseProd = () => {
  process.env.SUPABASE_PROD_ANON_KEY = CHAVE_ANON_SUPABASE_PROD;
};

const supabaseSaudeOk = (status = 200) => respostaDeProbe(status);
const supabaseSaudeErro = (status) => ({ ok: false, status });

/** Roteador padrão: HML e PROD respondem 200, salvo substituições explícitas. */
function roteadorSupabaseSaude({ hml, prod } = {}) {
  return (urlChamada) => {
    if (urlChamada === URL_PROBE_SUPABASE_HML) return (hml || supabaseSaudeOk)();
    if (urlChamada === URL_PROBE_SUPABASE_PROD) return (prod || supabaseSaudeOk)();
    throw new Error(`supabase health url inesperada no teste: ${urlChamada}`);
  };
}

// ─── Microgate 19: Auth real (HML e PROD) ───────────────────────────────────
// Usa as MESMAS anon keys do Supabase real; o probe do Auth só troca o caminho
// (/auth/v1/health no lugar de /rest/v1/).

const URL_PROBE_AUTH_HML = "https://zzixvyspwszewhxzusot.supabase.co/auth/v1/health";
const URL_PROBE_AUTH_PROD = "https://rwnzggjxhxnfrhstbxkm.supabase.co/auth/v1/health";

const authSaudeOk = (status = 200) => respostaDeProbe(status);
const authSaudeErro = (status) => ({ ok: false, status });

/**
 * Roteador padrão: HML e PROD respondem 200, salvo substituições explícitas.
 * Serve também de reserva segura para testes que não verificam o Auth mas configuram
 * as anon keys (o que dispara o probe do Auth como efeito colateral): o roteador só é
 * consultado se o probe de fato acontecer.
 */
function roteadorAuthSaude({ hml, prod } = {}) {
  return (urlChamada) => {
    if (urlChamada === URL_PROBE_AUTH_HML) return (hml || authSaudeOk)();
    if (urlChamada === URL_PROBE_AUTH_PROD) return (prod || authSaudeOk)();
    throw new Error(`auth health url inesperada no teste: ${urlChamada}`);
  };
}

// ─── Microgates 21 e 38: Realtime real por handshake WebSocket (HML e PROD) ─
// Também usa as MESMAS anon keys. O probe não usa mais fetch/ping HTTP: o teste simula
// `https.request` (node:https), então nenhum socket real é aberto. As URLs de ping ficam
// só para a asserção negativa "o antigo ping HTTP não é mais chamado".

const URL_PROBE_REALTIME_HML = "https://zzixvyspwszewhxzusot.supabase.co/realtime/v1/api/ping";
const URL_PROBE_REALTIME_PROD = "https://rwnzggjxhxnfrhstbxkm.supabase.co/realtime/v1/api/ping";
const HOST_REALTIME_HML = "zzixvyspwszewhxzusot.supabase.co";
const HOST_REALTIME_PROD = "rwnzggjxhxnfrhstbxkm.supabase.co";

// Descritores consumidos por simularHttpsRealtime:
//   "upgrade"  -> emite `upgrade` no ClientRequest (handshake aceito);
//   "response" -> emite `response` (o gateway respondeu HTTP comum, sem upgrade);
//   "timeout" / "error" -> emitem o evento homônimo do node:https.
const realtimeSaudeOk = (status = 101) => ({ type: "upgrade", statusCode: status });
const realtimeSaudeErro = (status) => ({ type: "response", statusCode: status });
const realtimeSaudeInvalida = () => ({ type: "response", statusCode: undefined });
const realtimeSaudeTimeout = () => ({ type: "timeout" });
const realtimeSaudeErroDeRede = () => ({ type: "error" });

/**
 * Roteador padrão: HML e PROD fazem upgrade 101, salvo substituições explícitas.
 * Também é a reserva segura para testes que não verificam o Realtime mas configuram
 * as anon keys; só é consultado se o probe de fato ocorrer.
 */
function roteadorRealtimeSaude({ hml, prod } = {}) {
  return (hostConsultado) => {
    if (hostConsultado === HOST_REALTIME_HML) return (hml || realtimeSaudeOk)();
    if (hostConsultado === HOST_REALTIME_PROD) return (prod || realtimeSaudeOk)();
    throw new Error(`host Realtime inesperado no teste: ${hostConsultado}`);
  };
}

/**
 * Substitui `https.request` (node:https) de forma determinística. `resultadoPorHost(host)`
 * devolve um descritor { type, statusCode } (ver acima). Os eventos saem de forma assíncrona
 * (setTimeout 0), como no node:https real, em que upgrade/response/timeout/error nunca são síncronos.
 * Devolve { spy, sockets, requests, reqs } para os testes que inspecionam as opções enviadas,
 * os sockets destruídos etc.
 */
function simularHttpsRealtime(resultadoPorHost) {
  const socketsPorHost = {};
  const opcoesRecebidas = [];
  const requisicoesPorHost = {};
  const espiao = vi.spyOn(https, "request").mockImplementation((opcoes) => {
    const host = opcoes?.host;
    opcoesRecebidas.push(opcoes);
    const resultado = resultadoPorHost(host);

    const ouvintes = {};
    const requisicao = {
      on(evento, retorno) {
        (ouvintes[evento] ||= []).push(retorno);
        return requisicao;
      },
      end: () => undefined,
      destroy: vi.fn(() => undefined),
    };
    requisicoesPorHost[host] = requisicao;
    const emitir = (evento, ...argumentos) => (ouvintes[evento] || []).forEach((retorno) => retorno(...argumentos));

    agendarEvento(() => {
      if (resultado.type === "upgrade") {
        const socket = { write: vi.fn(), destroy: vi.fn() };
        socketsPorHost[host] = socket;
        emitir("upgrade", { statusCode: resultado.statusCode }, socket);
      } else if (resultado.type === "response") {
        emitir("response", { statusCode: resultado.statusCode, resume: vi.fn() });
      } else if (resultado.type === "timeout") {
        emitir("timeout");
      } else if (resultado.type === "error") {
        emitir("error", new Error(MENSAGEM_FALHA_DE_REDE));
      }
    });

    return requisicao;
  });
  return { spy: espiao, sockets: socketsPorHost, requests: opcoesRecebidas, reqs: requisicoesPorHost };
}

// Verificações compartilhadas.
const arquivoAlterado = (filename, status) => ({ filename, status });
const URL_SUPABASE_DE_TESTE = "https://hml-x.supabase.co";
const CHAVE_DE_SERVICO_DE_TESTE = "chave-teste";
const TOKEN_VERCEL_DEPLOY_PROIBIDO = "token-de-deploy-nao-deve-ser-usado";
const TOKEN_VERCEL_LEGADO_PROIBIDO = "token-legado-nao-deve-ser-usado";
const removerVariavelDeAmbiente = (nome) => {
  delete process.env[nome];
};
const desfazerSimulacoes = () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
};
/** Compare divergente com 1 commit à frente e nenhum atrás; `extras` sobrescreve qualquer campo. */
const compareDivergente = (extras) => ({ ahead_by: 1, behind_by: 0, status: "diverged", ...extras });
const SHA_COMPLETO_HML = "abc1234567890";
const SHA_COMPLETO_PROD = "def9876543210";
const ALVOS_FALSOS_NA_QUERY = { url: "https://evil.example.com", host: "evil.example.com" };
const CABECALHO_OPERADOR = { authorization: "Bearer jwt" };
const erroVercelNaoConfigurado = (ambiente) => ({ environment: ambiente, errorCode: "vercel_not_configured" });
const definirTokenGithub = (valor = "token-teste") => {
  process.env.GITHUB_READ_TOKEN = valor;
};
const esperarCampo = (objeto, campo, valorEsperado) => expect(objeto[campo]).toBe(valorEsperado);
const SEGREDOS_QUE_NAO_PODEM_VAZAR = [/jwt-operador/, /chave-teste/, /token-github-teste/, /token-hml-teste/, /token-prod-teste/];
const esperarSemCredenciais = (textoDosHeaders) => {
  for (const segredo of SEGREDOS_QUE_NAO_PODEM_VAZAR) expect(textoDosHeaders).not.toMatch(segredo);
};

const linhaSuperAdmin = { ativo: true, super_admin: true, loja_id: null, ids_acesso: [] };

// Variáveis de provedores que cada teste pode ligar e que precisam voltar vazias.
const VARIAVEIS_DE_PROVEDORES = [
  "GITHUB_READ_TOKEN",
  "VERCEL_READ_TOKEN",
  "VERCEL_TOKEN",
  "VERCEL_TEAM_ID",
  "VERCEL_HML_READ_TOKEN",
  "VERCEL_PROD_READ_TOKEN",
  "VERCEL_HML_PROJECT_ID",
  "VERCEL_PROD_PROJECT_ID",
  "SUPABASE_HML_ANON_KEY",
  "SUPABASE_PROD_ANON_KEY",
  "RELEASE_PROD_METRICS_KEY",
];
const limparVariaveisDeProvedores = () => {
  for (const nome of VARIAVEIS_DE_PROVEDORES) delete process.env[nome];
};

function prepararAmbienteDeTeste() {
  // Cada teste começa com o Supabase de HML fictício e sem nenhum provedor configurado.
  process.env.SUPABASE_URL = URL_SUPABASE_DE_TESTE;
  process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO_DE_TESTE;
  removerVariavelDeAmbiente("VITE_SUPABASE_URL");
  limparVariaveisDeProvedores();
}
beforeEach(prepararAmbienteDeTeste);

function restaurarAmbienteDeTeste() {
  // Desfaz as simulações e deixa o ambiente limpo para o próximo teste.
  desfazerSimulacoes();
  limparVariaveisDeProvedores();
}
afterEach(restaurarAmbienteDeTeste);

describe("api/ambientes: método", () => {
  it("método não GET resulta em 405", async () => {
    simularFetch();
    const resposta = montarResposta();
    await handler(montarRequisicao({ method: "POST" }), resposta);
    expect(resposta.statusCode).toBe(405);
    expect(resposta.headers.Allow).toBe("GET");
  });
});

describe("api/ambientes: autenticação", () => {
  it("GET sem Authorization resulta em 401", async () => {
    const fetchFalso = simularFetch();
    const resposta = montarResposta();
    await handler(montarRequisicao({ query: { resource: "environments" } }), resposta);
    expect(resposta.statusCode).toBe(401);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("Bearer inválido resulta em 401", async () => {
    simularFetch({ sessaoValida: false });
    const resposta = montarResposta();
    await handler(montarRequisicao({ headers: { authorization: "Bearer invalido" }, query: { resource: "environments" } }), resposta);
    expect(resposta.statusCode).toBe(401);
  });

  it("usuário autenticado porém não autorizado resulta em 403", async () => {
    simularFetch({ linhasOperador: [{ ativo: true, super_admin: false, loja_id: 5, ids_acesso: [] }] });
    const resposta = await consultarRecurso("environments");
    expect(resposta.statusCode).toBe(403);
  });

  it("usuário inativo resulta em 403", async () => {
    simularFetch({ linhasOperador: [{ ativo: false, super_admin: true, loja_id: null, ids_acesso: [] }] });
    const resposta = await consultarRecurso("environments");
    expect(resposta.statusCode).toBe(403);
  });
});

describe("api/ambientes: resources (superAdmin válido)", () => {
  it("resource=environments resulta em 200", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("environments");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    expect(corpo.ok).toBe(true);
    expect(corpo.resource).toBe("environments");
    expect(Array.isArray(corpo.data)).toBe(true);
    expect(corpo.data.every((e) => e.status === "UNKNOWN")).toBe(true);
  });

  it("resource=compare resulta em 200 + UNKNOWN", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("compare");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data.status).toBe("UNKNOWN");
  });

  it("resource=deployments sem config Vercel resulta em 200 + not_configured", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    expect(corpo.data.items).toEqual([]);
    esperarCampo(corpo.data, "source", "not_configured");
    expect(corpo.data.errors).toEqual(expect.arrayContaining([
      erroVercelNaoConfigurado("homologacao"),
      erroVercelNaoConfigurado("producao"),
    ]));
  });

  it("resource=health resulta em 200 + supabase/auth/realtime UNKNOWN nos dois ambientes", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude() });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);
    const { environments } = resposta.corpoJson().data;
    for (const ambiente of ["homologacao", "producao"]) {
      expect(environments[ambiente].supabase.status).toBe("UNKNOWN");
      expect(environments[ambiente].auth.status).toBe("UNKNOWN");
      expect(environments[ambiente].realtime.status).toBe("UNKNOWN");
    }
  });

  it("resource=history resulta em 200 + vazio/not_connected", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("history");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    expect(corpo.data.items).toEqual([]);
    esperarCampo(corpo.data, "source", "not_connected");
  });

  it("resource inválido resulta em 400", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("invalido");
    expect(resposta.statusCode).toBe(400);
  });

  it("resource ausente resulta em 400 (contrato explícito, sem default implícito)", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = montarResposta();
    await handler(montarRequisicao({ headers: CABECALHO_OPERADOR, query: {} }), resposta);
    expect(resposta.statusCode).toBe(400);
  });
});

function metricasSaudaveis(overrides = {}) {
  return {
    ok: true,
    tamanhoBytes: 123456789,
    conexoesAtivas: 3,
    conexoesMax: 100,
    tabelas: 50,
    uptimeSegundos: 3600,
    usuariosOnline: 1,
    medidoEm: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

// resource=database (Monitoramento do Banco): cada ambiente enxerga apenas os PRÓPRIOS dados,
// sem chave cruzada. O ambiente é deduzido do SUPABASE_URL da implantação em execução.
describe("api/ambientes: resource=database (Monitoramento do Banco)", () => {
  it("SUPABASE_URL de HML resulta em ambiente homologacao, chama a RPC própria com service role", async () => {
    process.env.SUPABASE_URL = "https://zzixvyspwszewhxzusot.supabase.co";
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      metricasBanco: (url, opcoes) => {
        expect(String(url)).toBe("https://zzixvyspwszewhxzusot.supabase.co/rest/v1/rpc/app_db_metricas");
        expect(opcoes.headers.apikey).toBe("chave-teste");
        return { ok: true, status: 200, json: async () => metricasSaudaveis() };
      },
    });
    const resposta = await consultarRecurso("database");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data).toMatchObject({ ok: true, ambiente: "homologacao", tamanhoBytes: 123456789, usuariosOnline: 1 });
    expect(fetchFalso.mock.calls.some(([url]) => String(url).includes("/rpc/app_db_metricas"))).toBe(true);
  });

  it("SUPABASE_URL de PROD resulta em ambiente producao", async () => {
    process.env.SUPABASE_URL = "https://rwnzggjxhxnfrhstbxkm.supabase.co";
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      metricasBanco: () => ({ ok: true, status: 200, json: async () => metricasSaudaveis({ usuariosOnline: 0 }) }),
    });
    const resposta = await consultarRecurso("database");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data).toMatchObject({ ok: true, ambiente: "producao", usuariosOnline: 0 });
  });

  it("URL não reconhecida resulta em METRICS_NOT_CONFIGURED, sem chamar fetch de métricas", async () => {
    process.env.SUPABASE_URL = "https://outro-projeto.supabase.co";
    const fetchFalso = simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("database");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data).toEqual({ ok: false, error: "METRICS_NOT_CONFIGURED" });
    expect(fetchFalso.mock.calls.some(([url]) => String(url).includes("/rpc/app_db_metricas"))).toBe(false);
  });

  it("falha na RPC própria resulta em METRICAS_INDISPONIVEIS, nunca lança", async () => {
    process.env.SUPABASE_URL = "https://zzixvyspwszewhxzusot.supabase.co";
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      metricasBanco: () => ({ ok: false, status: 500, json: async () => ({}) }),
    });
    const resposta = await consultarRecurso("database");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data).toEqual({ ok: false, error: "METRICAS_INDISPONIVEIS" });
  });
});

// ------------------------------------------------------------------
// Microgate 15: saúde real do Frontend e da API (HML e PROD).
// Todo fetch de saúde é simulado (roteadorSaude, saudeOk, saudeErro, saudeTimeout,
// saudeErroDeRede): nenhum teste acessa homologacao.pedidoprime.com.br nem pedidoprime.com.br.
// Supabase, Auth e Realtime seguem UNKNOWN/not_connected (fora deste escopo).
// ------------------------------------------------------------------
describe("api/ambientes: health real: Frontend/API (HML + PROD)", () => {
  async function consultarSaude(rotaSaude) {
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude });
    const resposta = await consultarRecurso("health");
    return resposta;
  }

  it("HML frontend 200 resulta em ONLINE", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    expect(resposta.corpoJson().data.environments.homologacao.frontend.status).toBe("ONLINE");
  });

  it("HML API 200 resulta em ONLINE", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    expect(resposta.corpoJson().data.environments.homologacao.api.status).toBe("ONLINE");
  });

  it("PROD frontend 200 resulta em ONLINE", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    expect(resposta.corpoJson().data.environments.producao.frontend.status).toBe("ONLINE");
  });

  it("PROD API 200 resulta em ONLINE", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    expect(resposta.corpoJson().data.environments.producao.api.status).toBe("ONLINE");
  });

  it("frontend 500 resulta em OFFLINE", async () => {
    const resposta = await consultarSaude(roteadorSaude({ hmlFrontend: () => saudeErro(500) }));
    const verificacao = resposta.corpoJson().data.environments.homologacao.frontend;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "health_http_5xx");
  });

  it("API 500 resulta em OFFLINE", async () => {
    const resposta = await consultarSaude(roteadorSaude({ prodApi: () => saudeErro(500) }));
    const verificacao = resposta.corpoJson().data.environments.producao.api;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "health_http_5xx");
  });

  it("404 resulta em nunca ONLINE", async () => {
    const resposta = await consultarSaude(roteadorSaude({ hmlApi: () => saudeErro(404) }));
    expect(resposta.corpoJson().data.environments.homologacao.api.status).not.toBe("ONLINE");
  });

  it("timeout resulta em OFFLINE + health_timeout", async () => {
    const resposta = await consultarSaude(roteadorSaude({ prodFrontend: saudeTimeout }));
    const verificacao = resposta.corpoJson().data.environments.producao.frontend;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "health_timeout");
  });

  it("network error resulta em OFFLINE + health_network_error", async () => {
    const resposta = await consultarSaude(roteadorSaude({ hmlFrontend: saudeErroDeRede }));
    const verificacao = resposta.corpoJson().data.environments.homologacao.frontend;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "health_network_error");
  });

  it("resposta inesperada (status não numérico) resulta em não ONLINE", async () => {
    const resposta = await consultarSaude(roteadorSaude({ prodApi: () => ({ ok: false, status: undefined }) }));
    const verificacao = resposta.corpoJson().data.environments.producao.api;
    expect(["DEGRADED", "UNKNOWN"]).toContain(verificacao.status);
  });

  it("HML falha e PROD funciona resulta em resultados independentes", async () => {
    const resposta = await consultarSaude(roteadorSaude({ hmlFrontend: () => saudeErro(500), hmlApi: () => saudeErro(500) }));
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.frontend, "status", "OFFLINE");
    esperarCampo(homologacao.api, "status", "OFFLINE");
    esperarCampo(producao.frontend, "status", "ONLINE");
    esperarCampo(producao.api, "status", "ONLINE");
  });

  it("frontend falha e API funciona resulta em resultados independentes", async () => {
    const resposta = await consultarSaude(roteadorSaude({ hmlFrontend: () => saudeErro(500) }));
    const homologacao = resposta.corpoJson().data.environments.homologacao;
    esperarCampo(homologacao.frontend, "status", "OFFLINE");
    esperarCampo(homologacao.api, "status", "ONLINE");
  });

  it("API falha e frontend funciona resulta em resultados independentes", async () => {
    const resposta = await consultarSaude(roteadorSaude({ hmlApi: () => saudeErro(500) }));
    const homologacao = resposta.corpoJson().data.environments.homologacao;
    esperarCampo(homologacao.api, "status", "OFFLINE");
    esperarCampo(homologacao.frontend, "status", "ONLINE");
  });

  it("latencyMs vem preenchido com número maior ou igual a 0", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    const verificacao = resposta.corpoJson().data.environments.homologacao.frontend;
    expect(typeof verificacao.latencyMs).toBe("number");
    expect(verificacao.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("checkedAt vem preenchido com ISO string válida", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    const verificacao = resposta.corpoJson().data.environments.producao.api;
    expect(typeof verificacao.checkedAt).toBe("string");
    expect(Number.isNaN(Date.parse(verificacao.checkedAt))).toBe(false);
  });

  it("Supabase sem anon keys configuradas segue UNKNOWN nos dois ambientes (not_configured)", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    expect(homologacao.supabase).toEqual({
      checkedAt: null,
      errorCode: "supabase_not_configured",
      latencyMs: null,
      source: "not_configured",
      status: "UNKNOWN",
    });
    esperarCampo(producao.supabase, "status", "UNKNOWN");
    esperarCampo(producao.supabase, "source", "not_configured");
  });

  it("Auth sem anon keys configuradas segue UNKNOWN nos dois ambientes (not_configured)", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.auth, "status", "UNKNOWN");
    esperarCampo(producao.auth, "status", "UNKNOWN");
    esperarCampo(homologacao.auth, "source", "not_configured");
    esperarCampo(homologacao.auth, "errorCode", "auth_not_configured");
    expect(homologacao.auth["latencyMs"]).toBeNull();
  });

  it("Realtime segue UNKNOWN nos dois ambientes (sem anon key configurada)", async () => {
    const resposta = await consultarSaude(roteadorSaude());
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.realtime, "status", "UNKNOWN");
    esperarCampo(producao.realtime, "status", "UNKNOWN");
    esperarCampo(producao.realtime, "source", "not_configured");
  });

  it("nenhuma credencial do operador nem dos provedores é repassada ao probe", async () => {
    definirTokenGithub("token-github-teste");
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude() });
    const resposta = await consultarRecurso("health", "jwt-operador");
    expect(resposta.statusCode).toBe(200);

    const chamadasSaude = fetchFalso.mock.calls.filter(([url]) => String(url).includes("pedidoprime.com.br"));
    expect(chamadasSaude).toHaveLength(4);
    for (const [, opcoes] of chamadasSaude) {
      const textoDosHeaders = opcoes?.headers ? Object.entries(opcoes.headers).map(([k, v]) => `${k}:${v}`).join(" ") : "";
      esperarSemCredenciais(textoDosHeaders);
      expect(String(opcoes?.method || "GET")).toBe("GET");
    }
  });

  it("nenhuma URL é controlável pelo query param (url/host/alvo ignorados)", async () => {
    const fetchFalso = simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude() });
    const resposta = montarResposta();
    await handler(montarRequisicao({
      headers: CABECALHO_OPERADOR,
      query: { resource: "health", ...ALVOS_FALSOS_NA_QUERY, target: "evil.example.com" },
    }), resposta);
    expect(resposta.statusCode).toBe(200);
    const urlsSaude = fetchFalso.mock.calls.filter(([url]) => String(url).includes("pedidoprime.com.br")).map(([urlChamada]) => String(urlChamada));
    expect(urlsSaude.sort()).toEqual([URL_API_HML, URL_FRONTEND_HML, URL_API_PROD, URL_FRONTEND_PROD].sort());
    expect(urlsSaude.some((u) => u.includes("evil.example.com"))).toBe(false);
  });

  it("resposta não inclui corpo/HTML (implementação nunca lê o corpo do probe)", async () => {
    // saudeOk() não oferece .json()/.text(). Se o código tentasse ler o corpo,
    // a chamada falharia e o status cairia para OFFLINE/UNKNOWN.
    const resposta = await consultarSaude(roteadorSaude());
    const textoBruto = resposta.body;
    expect(textoBruto).not.toMatch(/<html/i);
    expect(resposta.corpoJson().data.environments.homologacao.frontend.status).toBe("ONLINE");
  });

  it("a resposta não traz stack trace", async () => {
    const resposta = await consultarSaude(roteadorSaude({ hmlFrontend: saudeErroDeRede }));
    expect(resposta.body).not.toMatch(/at\s+\S+\s+\(/);
    expect(resposta.body.toLowerCase()).not.toContain("stack");
  });

  it("o cache de saúde usa namespace próprio (desligado sob VITEST, sempre refaz o probe)", async () => {
    const fetchFalso = simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude() });
    const respostaA = await consultarRecurso("health");
    const respostaB = await consultarRecurso("health");
    const totalChamadasSaude = fetchFalso.mock.calls.filter(([url]) => String(url).includes("pedidoprime.com.br"));
    expect(totalChamadasSaude).toHaveLength(8);
  });

  it("os probes de HML e PROD usam as URLs fixas corretas", async () => {
    const fetchFalso = simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude() });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);
    const urlsSaude = fetchFalso.mock.calls.filter(([url]) => String(url).includes("pedidoprime.com.br")).map(([urlChamada]) => String(urlChamada));
    expect(urlsSaude.sort()).toEqual([URL_API_HML, URL_FRONTEND_HML, URL_API_PROD, URL_FRONTEND_PROD].sort());
  });
});

// ------------------------------------------------------------------
// Microgate 17: saúde real do Supabase (HML e PROD), apenas PostgREST (`GET /rest/v1/`)
// com a anon key de cada ambiente. Auth e Realtime seguem UNKNOWN/not_connected.
// Nenhum teste acessa zzixvyspwszewhxzusot.supabase.co ou rwnzggjxhxnfrhstbxkm.supabase.co:
// o fetch é sempre simulado por `saudeSupabase`.
// ------------------------------------------------------------------
describe("api/ambientes: health real: Supabase (HML + PROD)", () => {
  async function consultarSaude({ saudeSupabase, rotaSaude, saudeAuth, saudeRealtime } = {}) {
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: rotaSaude || roteadorSaude(),
      saudeSupabase,
      saudeAuth: saudeAuth || roteadorAuthSaude(),
      saudeRealtime: saudeRealtime || roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    return resposta;
  }

  it("caso 1: HML anon key ausente resulta em HML UNKNOWN/not_configured", async () => {
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ prod: () => supabaseSaudeOk() }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "source", "not_configured");
    esperarCampo(verificacao, "errorCode", "supabase_not_configured");
  });

  it("caso 2: PROD anon key ausente resulta em PROD UNKNOWN/not_configured", async () => {
    definirChaveSupabaseHml();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: () => supabaseSaudeOk() }) });
    const verificacao = resposta.corpoJson().data.environments.producao.supabase;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "source", "not_configured");
    esperarCampo(verificacao, "errorCode", "supabase_not_configured");
  });

  it("caso 3: ambas keys ausentes resulta em nenhum fetch Supabase", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude() });
    const resposta = await consultarRecurso("health");
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.supabase, "source", "not_configured");
    esperarCampo(producao.supabase, "source", "not_configured");
  });

  it("caso 4: HML 200 resulta em ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude() });
    expect(resposta.corpoJson().data.environments.homologacao.supabase.status).toBe("ONLINE");
  });

  it("caso 5: PROD 200 resulta em ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude() });
    expect(resposta.corpoJson().data.environments.producao.supabase.status).toBe("ONLINE");
  });

  it("caso 6: ambas 200 resulta em ambos ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.supabase, "status", "ONLINE");
    esperarCampo(producao.supabase, "status", "ONLINE");
  });

  it("caso 7: HML funciona / PROD falha resulta em independentes", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({
      saudeSupabase: roteadorSupabaseSaude({ prod: () => supabaseSaudeErro(500) }),
    });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.supabase, "status", "ONLINE");
    esperarCampo(producao.supabase, "status", "OFFLINE");
  });

  it("caso 8: PROD funciona / HML falha resulta em independentes", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({
      saudeSupabase: roteadorSupabaseSaude({ hml: () => supabaseSaudeErro(500) }),
    });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.supabase, "status", "OFFLINE");
    esperarCampo(producao.supabase, "status", "ONLINE");
  });

  it("caso 9 (Microgate 38 — contrato 2026): 401 na raiz /rest/v1/ resulta em ONLINE/policy_probe (política esperada, não falha)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: () => supabaseSaudeErro(401) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "ONLINE");
    expect(verificacao.errorCode).toBeNull();
    esperarCampo(verificacao, "source", "policy_probe");
  });

  it("caso 10 (Microgate 38 — contrato 2026): 403 na raiz /rest/v1/ resulta em ONLINE/policy_probe (política esperada, não falha)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: () => supabaseSaudeErro(403) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "ONLINE");
    expect(verificacao.errorCode).toBeNull();
    esperarCampo(verificacao, "source", "policy_probe");
  });

  it("caso 9b (Microgate 38): 408 continua OFFLINE/supabase_timeout (não mascarado como ONLINE)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: () => supabaseSaudeErro(408) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "supabase_timeout");
  });

  it("caso 11: 404 resulta em DEGRADED/supabase_unexpected_response", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: () => supabaseSaudeErro(404) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "DEGRADED");
    esperarCampo(verificacao, "errorCode", "supabase_unexpected_response");
  });

  it("caso 12: 500 resulta em OFFLINE/supabase_unavailable", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: () => supabaseSaudeErro(500) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "supabase_unavailable");
  });

  it("caso 13: timeout resulta em OFFLINE/supabase_timeout", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: supabaseSaudeTimeout }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "supabase_timeout");
  });

  it("caso 14: network error resulta em OFFLINE/supabase_network_error", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: supabaseSaudeErroDeRede }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "supabase_network_error");
  });

  it("caso 15: resposta inválida (status não numérico) resulta em UNKNOWN/supabase_invalid_response", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude({ hml: () => ({ ok: false, status: undefined }) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "errorCode", "supabase_invalid_response");
  });

  it("caso 16: checkedAt preenchido (ISO string válida)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude() });
    const verificacao = resposta.corpoJson().data.environments.homologacao.supabase;
    expect(typeof verificacao.checkedAt).toBe("string");
    expect(Number.isNaN(Date.parse(verificacao.checkedAt))).toBe(false);
  });

  it("caso 17: latencyMs preenchido (número >= 0)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude() });
    const verificacao = resposta.corpoJson().data.environments.producao.supabase;
    expect(typeof verificacao.latencyMs).toBe("number");
    expect(verificacao.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("caso 18/19/20: key HML só para URL HML, key PROD só para URL PROD, sem fallback cruzado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);

    const chamadaHml = fetchFalso.mock.calls.find(([url]) => String(url) === URL_PROBE_SUPABASE_HML);
    const chamadaProd = fetchFalso.mock.calls.find(([url]) => String(url) === URL_PROBE_SUPABASE_PROD);
    expect(chamadaHml[1]?.headers?.apikey).toBe(CHAVE_ANON_SUPABASE_HML);
    expect(chamadaProd[1]?.headers?.apikey).toBe(CHAVE_ANON_SUPABASE_PROD);
    expect(chamadaHml[1]?.headers?.apikey).not.toBe(CHAVE_ANON_SUPABASE_PROD);
    expect(chamadaProd[1]?.headers?.apikey).not.toBe(CHAVE_ANON_SUPABASE_HML);
  });

  it("caso 21/22/23/24: nenhuma credencial da sessão/operador/service_role/GitHub/Vercel é encaminhada ao probe Supabase", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    definirTokenGithub("token-github-teste");
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health", "jwt-operador");
    expect(resposta.statusCode).toBe(200);

    const chamadasSupabase = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_SUPABASE_HML || String(url) === URL_PROBE_SUPABASE_PROD
    ));
    expect(chamadasSupabase).toHaveLength(2);
    for (const [, opcoes] of chamadasSupabase) {
      const textoDosHeaders = opcoes?.headers ? Object.entries(opcoes.headers).map(([k, v]) => `${k}:${v}`).join(" ") : "";
      esperarSemCredenciais(textoDosHeaders);
      expect(textoDosHeaders.toLowerCase()).not.toContain("authorization");
      expect(String(opcoes?.method || "GET")).toBe("GET");
    }
  });

  it("caso 25: anon keys não aparecem no payload", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude() });
    expect(resposta.body).not.toMatch(new RegExp(CHAVE_ANON_SUPABASE_HML));
    expect(resposta.body).not.toMatch(new RegExp(CHAVE_ANON_SUPABASE_PROD));
  });

  it("caso 26: response corpo Supabase não aparece (implementação nunca lê o corpo do probe)", async () => {
    // supabaseSaudeOk() não oferece .json()/.text(). Se o código tentasse ler o corpo,
    // a chamada falharia e o status cairia para OFFLINE/UNKNOWN.
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude() });
    expect(resposta.body).not.toMatch(/openapi/i);
    expect(resposta.body).not.toMatch(/swagger/i);
    expect(resposta.corpoJson().data.environments.homologacao.supabase.status).toBe("ONLINE");
  });

  it("caso 27: query url/host/project não altera o alvo do probe Supabase", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = montarResposta();
    await handler(montarRequisicao({
      headers: CABECALHO_OPERADOR,
      query: { resource: "health", ...ALVOS_FALSOS_NA_QUERY, project: "evil-project", supabase: "evil", ref: "evil" },
    }), resposta);
    expect(resposta.statusCode).toBe(200);
    const supabaseUrls = fetchFalso.mock.calls
      .map(([urlChamada]) => String(urlChamada))
      .filter((url) => url === URL_PROBE_SUPABASE_HML || url === URL_PROBE_SUPABASE_PROD || url.includes("evil"));
    expect(supabaseUrls.sort()).toEqual([URL_PROBE_SUPABASE_HML, URL_PROBE_SUPABASE_PROD].sort());
  });

  it("caso 28: Frontend/API continuam funcionando no contrato junto com Supabase real", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.frontend, "status", "ONLINE");
    esperarCampo(homologacao.api, "status", "ONLINE");
    esperarCampo(producao.frontend, "status", "ONLINE");
    esperarCampo(producao.api, "status", "ONLINE");
  });

  it("caso 29: Auth agora é real (probe) quando as mesmas anon keys estão configuradas", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude(), saudeAuth: roteadorAuthSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.auth, "status", "ONLINE");
    esperarCampo(homologacao.auth, "source", "probe");
    esperarCampo(producao.auth, "status", "ONLINE");
  });

  it("caso 30: Realtime agora é real (probe) quando as mesmas anon keys estão configuradas", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeSupabase: roteadorSupabaseSaude(), saudeRealtime: roteadorRealtimeSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.realtime, "status", "ONLINE");
    esperarCampo(homologacao.realtime, "source", "probe");
    esperarCampo(producao.realtime, "status", "ONLINE");
  });

  it("caso 31: cache do Supabase tem namespace separado (desabilitado sob VITEST, sempre reprobe)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const respostaA = await consultarRecurso("health");
    const respostaB = await consultarRecurso("health");
    const totalChamadasSupabase = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_SUPABASE_HML || String(url) === URL_PROBE_SUPABASE_PROD
    ));
    expect(totalChamadasSupabase).toHaveLength(4);
  });

  it("caso 32: nenhuma chamada POST/PUT/PATCH/DELETE ocorre no probe Supabase", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    const chamadasSupabase = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_SUPABASE_HML || String(url) === URL_PROBE_SUPABASE_PROD
    ));
    expect(chamadasSupabase.length).toBeGreaterThan(0);
    for (const [, opcoes] of chamadasSupabase) {
      expect(opcoes?.method === undefined || opcoes.method === "GET").toBe(true);
    }
  });
});

// ------------------------------------------------------------------
// Microgate 19: saúde real do Auth (HML e PROD), apenas GoTrue (`GET /auth/v1/health`)
// com a MESMA anon key de cada ambiente usada no Supabase real (Microgate 17).
// É propositalmente independente de api/auth-health.js (diagnóstico administrativo com
// service_role, RPC e admin/users, que nunca é chamado aqui). O Realtime segue UNKNOWN/not_connected.
// Nenhum teste acessa zzixvyspwszewhxzusot.supabase.co ou rwnzggjxhxnfrhstbxkm.supabase.co:
// o fetch é sempre simulado por `saudeAuth`.
// ------------------------------------------------------------------
describe("api/ambientes: health real: Auth (HML + PROD)", () => {
  async function consultarSaude({ saudeAuth, rotaSaude, saudeSupabase, saudeRealtime } = {}) {
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: rotaSaude || roteadorSaude(),
      saudeSupabase: saudeSupabase || roteadorSupabaseSaude(),
      saudeAuth,
      saudeRealtime: saudeRealtime || roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    return resposta;
  }

  it("caso 1: HML anon key ausente resulta em HML Auth UNKNOWN/not_configured", async () => {
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ prod: () => authSaudeOk() }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "source", "not_configured");
    esperarCampo(verificacao, "errorCode", "auth_not_configured");
    expect(verificacao.latencyMs).toBeNull();
  });

  it("caso 2: PROD anon key ausente resulta em PROD Auth UNKNOWN/not_configured", async () => {
    definirChaveSupabaseHml();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ hml: () => authSaudeOk() }) });
    const verificacao = resposta.corpoJson().data.environments.producao.auth;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "source", "not_configured");
    esperarCampo(verificacao, "errorCode", "auth_not_configured");
    expect(verificacao.latencyMs).toBeNull();
  });

  it("caso 3: ambas keys ausentes resulta em nenhum fetch Auth", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude() });
    const resposta = await consultarRecurso("health");
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.auth, "source", "not_configured");
    esperarCampo(producao.auth, "source", "not_configured");
  });

  it("caso 4: HML health 200 resulta em ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    expect(resposta.corpoJson().data.environments.homologacao.auth.status).toBe("ONLINE");
  });

  it("caso 5: PROD health 200 resulta em ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    expect(resposta.corpoJson().data.environments.producao.auth.status).toBe("ONLINE");
  });

  it("caso 6: ambos 200 resulta em ambos ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.auth, "status", "ONLINE");
    esperarCampo(producao.auth, "status", "ONLINE");
  });

  it("caso 7: HML funciona / PROD falha resulta em independentes", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({
      saudeAuth: roteadorAuthSaude({ prod: () => authSaudeErro(500) }),
    });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.auth, "status", "ONLINE");
    esperarCampo(producao.auth, "status", "OFFLINE");
  });

  it("caso 8: PROD funciona / HML falha resulta em independentes", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({
      saudeAuth: roteadorAuthSaude({ hml: () => authSaudeErro(500) }),
    });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.auth, "status", "OFFLINE");
    esperarCampo(producao.auth, "status", "ONLINE");
  });

  it("caso 9: 401 resulta em DEGRADED/auth_key_rejected", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ hml: () => authSaudeErro(401) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    esperarCampo(verificacao, "status", "DEGRADED");
    esperarCampo(verificacao, "errorCode", "auth_key_rejected");
  });

  it("caso 10: 403 resulta em DEGRADED/auth_key_rejected", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ hml: () => authSaudeErro(403) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    esperarCampo(verificacao, "status", "DEGRADED");
    esperarCampo(verificacao, "errorCode", "auth_key_rejected");
  });

  it("caso 11: 404 resulta em DEGRADED/auth_unexpected_response", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ hml: () => authSaudeErro(404) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    esperarCampo(verificacao, "status", "DEGRADED");
    esperarCampo(verificacao, "errorCode", "auth_unexpected_response");
  });

  it("caso 12: 500 resulta em OFFLINE/auth_unavailable", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ hml: () => authSaudeErro(500) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "auth_unavailable");
  });

  it("caso 13: timeout resulta em OFFLINE/auth_timeout", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ hml: authSaudeTimeout }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "auth_timeout");
  });

  it("caso 14: network error resulta em OFFLINE/auth_network_error", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ hml: authSaudeErroDeRede }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "auth_network_error");
  });

  it("caso 15: resposta inválida (status não numérico) resulta em UNKNOWN/auth_invalid_response", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude({ hml: () => ({ ok: false, status: undefined }) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "errorCode", "auth_invalid_response");
  });

  it("caso 16: checkedAt preenchido (ISO string válida)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    const verificacao = resposta.corpoJson().data.environments.homologacao.auth;
    expect(typeof verificacao.checkedAt).toBe("string");
    expect(Number.isNaN(Date.parse(verificacao.checkedAt))).toBe(false);
  });

  it("caso 17: latencyMs preenchido (número >= 0)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    const verificacao = resposta.corpoJson().data.environments.producao.auth;
    expect(typeof verificacao.latencyMs).toBe("number");
    expect(verificacao.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("caso 18/19/20: key HML só para URL HML, key PROD só para URL PROD, sem fallback cruzado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);

    const chamadaHml = fetchFalso.mock.calls.find(([url]) => String(url) === URL_PROBE_AUTH_HML);
    const chamadaProd = fetchFalso.mock.calls.find(([url]) => String(url) === URL_PROBE_AUTH_PROD);
    expect(chamadaHml[1]?.headers?.apikey).toBe(CHAVE_ANON_SUPABASE_HML);
    expect(chamadaProd[1]?.headers?.apikey).toBe(CHAVE_ANON_SUPABASE_PROD);
    expect(chamadaHml[1]?.headers?.apikey).not.toBe(CHAVE_ANON_SUPABASE_PROD);
    expect(chamadaProd[1]?.headers?.apikey).not.toBe(CHAVE_ANON_SUPABASE_HML);
  });

  it("caso 21/22/23/24: nenhuma credencial da sessão/operador/service_role/GitHub/Vercel é encaminhada ao probe Auth", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    definirTokenGithub("token-github-teste");
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health", "jwt-operador");
    expect(resposta.statusCode).toBe(200);

    const chamadasAuth = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_AUTH_HML || String(url) === URL_PROBE_AUTH_PROD
    ));
    expect(chamadasAuth).toHaveLength(2);
    for (const [, opcoes] of chamadasAuth) {
      const textoDosHeaders = opcoes?.headers ? Object.entries(opcoes.headers).map(([k, v]) => `${k}:${v}`).join(" ") : "";
      esperarSemCredenciais(textoDosHeaders);
      expect(textoDosHeaders.toLowerCase()).not.toContain("authorization");
      expect(String(opcoes?.method || "GET")).toBe("GET");
    }
  });

  it("caso 25: anon keys não aparecem no payload", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    expect(resposta.body).not.toMatch(new RegExp(CHAVE_ANON_SUPABASE_HML));
    expect(resposta.body).not.toMatch(new RegExp(CHAVE_ANON_SUPABASE_PROD));
  });

  it("caso 26/27: corpo do GoTrue não aparece no payload — classificação não depende de response.json()", async () => {
    // authSaudeOk() não oferece .json()/.text(). Se o código tentasse ler o corpo,
    // a chamada falharia e o status cairia para OFFLINE/UNKNOWN.
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    expect(resposta.body).not.toMatch(/gotrue/i);
    expect(resposta.body).not.toMatch(/"version"/);
    expect(resposta.body).not.toMatch(/"description"/);
    expect(resposta.corpoJson().data.environments.homologacao.auth.status).toBe("ONLINE");
  });

  it("caso 28: query url/host/project/ref/auth não altera o alvo do probe Auth", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = montarResposta();
    await handler(montarRequisicao({
      headers: CABECALHO_OPERADOR,
      query: { resource: "health", ...ALVOS_FALSOS_NA_QUERY, project: "evil-project", ref: "evil", auth: "evil", target: "evil" },
    }), resposta);
    expect(resposta.statusCode).toBe(200);
    const authUrls = fetchFalso.mock.calls
      .map(([urlChamada]) => String(urlChamada))
      .filter((url) => url === URL_PROBE_AUTH_HML || url === URL_PROBE_AUTH_PROD || url.includes("evil"));
    expect(authUrls.sort()).toEqual([URL_PROBE_AUTH_HML, URL_PROBE_AUTH_PROD].sort());
  });

  it("caso 29/30/31/32: nenhuma chamada POST, /admin/users, /token, /signup ou /otp ocorre no probe Auth", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);

    // A única URL de Auth chamada é `.../auth/v1/health`. Se o código tentasse qualquer variante
    // (/admin/users, /token, /signup, /otp), simularFetch lançaria "fetch inesperado no teste"
    // e este teste falharia.
    const chamadasRelacionadasAuth = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_AUTH_HML || String(url) === URL_PROBE_AUTH_PROD
    ));
    expect(chamadasRelacionadasAuth).toHaveLength(2);
    for (const [urlChamada, opcoes] of chamadasRelacionadasAuth) {
      expect(String(urlChamada)).toMatch(/\/auth\/v1\/health$/);
      expect(String(urlChamada)).not.toMatch(/\/admin\/users/);
      expect(String(urlChamada)).not.toMatch(/\/token/);
      expect(String(urlChamada)).not.toMatch(/\/signup/);
      expect(String(urlChamada)).not.toMatch(/\/otp/);
      expect(String(opcoes?.method || "GET")).toBe("GET");
    }
  });

  it("caso 33: Frontend continua preservado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.frontend, "status", "ONLINE");
    esperarCampo(producao.frontend, "status", "ONLINE");
  });

  it("caso 34: API continua preservada", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.api, "status", "ONLINE");
    esperarCampo(producao.api, "status", "ONLINE");
  });

  it("caso 35: Supabase continua preservado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.supabase, "status", "ONLINE");
    esperarCampo(producao.supabase, "status", "ONLINE");
  });

  it("caso 36: Realtime agora é real (probe) quando as mesmas anon keys estão configuradas", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeAuth: roteadorAuthSaude(), saudeRealtime: roteadorRealtimeSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.realtime, "status", "ONLINE");
    esperarCampo(homologacao.realtime, "source", "probe");
    esperarCampo(producao.realtime, "status", "ONLINE");
  });

  it("caso 37: cache do Auth tem namespace separado (desabilitado sob VITEST, sempre reprobe)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const respostaA = await consultarRecurso("health");
    const respostaB = await consultarRecurso("health");
    const totalChamadasAuth = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_AUTH_HML || String(url) === URL_PROBE_AUTH_PROD
    ));
    expect(totalChamadasAuth).toHaveLength(4);
  });

  it("caso 38: cache do Auth não colide com o cache do Supabase (chaves e contadores independentes)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    const chamadasSupabase = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_SUPABASE_HML || String(url) === URL_PROBE_SUPABASE_PROD
    ));
    const chamadasAuth = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_AUTH_HML || String(url) === URL_PROBE_AUTH_PROD
    ));
    expect(chamadasSupabase).toHaveLength(2);
    expect(chamadasAuth).toHaveLength(2);
  });

  it("caso 39: api/auth-health.js não é chamado pelo provider (nenhuma chamada exige service_role/RPC/admin)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO_DE_TESTE;
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);

    // api/auth-health.js chamaria /auth/v1/admin/users e/ou /rest/v1/rpc/app_validar_login com
    // apikey=service_role. Se o provider de Auth desta Central reaproveitasse aquele código,
    // alguma dessas chamadas apareceria aqui e falharia como "fetch inesperado".
    const chamadasSuspeitas = fetchFalso.mock.calls.filter(([urlChamada]) => (
      String(urlChamada).includes("/admin/users") || String(urlChamada).includes("/rpc/app_validar_login")
    ));
    expect(chamadasSuspeitas).toHaveLength(0);
  });
});

// ------------------------------------------------------------------
// Microgates 21 e 38: saúde real do Realtime (HML e PROD) por handshake WebSocket (sem channel,
// sem subscribe, sem broadcast/Presence/postgres_changes e sem enviar nenhum frame), autenticado
// com a MESMA anon key de cada ambiente usada no Supabase e no Auth reais (Microgates 17 e 19).
// O antigo probe HTTP (`GET /realtime/v1/api/ping`) foi REMOVIDO e não prova mais a saúde do
// Realtime. `https.request` (node:https) é sempre simulado por simularHttpsRealtime: nenhum
// teste abre socket real nem depende de internet.
// ------------------------------------------------------------------
describe("api/ambientes: health real: Realtime (HML + PROD)", () => {
  async function consultarSaude({ saudeRealtime, rotaSaude, saudeSupabase, saudeAuth } = {}) {
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: rotaSaude || roteadorSaude(),
      saudeSupabase: saudeSupabase || roteadorSupabaseSaude(),
      saudeAuth: saudeAuth || roteadorAuthSaude(),
      saudeRealtime,
    });
    const resposta = await consultarRecurso("health");
    return resposta;
  }

  it("caso 1: HML anon key ausente resulta em HML Realtime UNKNOWN/not_configured", async () => {
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ prod: () => realtimeSaudeOk() }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "source", "not_configured");
    esperarCampo(verificacao, "errorCode", "realtime_not_configured");
    expect(verificacao.latencyMs).toBeNull();
  });

  it("caso 2: PROD anon key ausente resulta em PROD Realtime UNKNOWN/not_configured", async () => {
    definirChaveSupabaseHml();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ hml: () => realtimeSaudeOk() }) });
    const verificacao = resposta.corpoJson().data.environments.producao.realtime;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "source", "not_configured");
    esperarCampo(verificacao, "errorCode", "realtime_not_configured");
    expect(verificacao.latencyMs).toBeNull();
  });

  it("caso 3: ambas keys ausentes resulta em nenhum handshake https.request é aberto", async () => {
    const espiaoDoRequest = vi.spyOn(https, "request");
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude() });
    const resposta = await consultarRecurso("health");
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.realtime, "source", "not_configured");
    esperarCampo(producao.realtime, "source", "not_configured");
    expect(espiaoDoRequest).not.toHaveBeenCalled();
  });

  it("caso 4: HML upgrade 101 resulta em ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    expect(resposta.corpoJson().data.environments.homologacao.realtime.status).toBe("ONLINE");
  });

  it("caso 5: PROD upgrade 101 resulta em ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    expect(resposta.corpoJson().data.environments.producao.realtime.status).toBe("ONLINE");
  });

  it("caso 6: ambos 101 resulta em ambos ONLINE", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.realtime, "status", "ONLINE");
    esperarCampo(producao.realtime, "status", "ONLINE");
  });

  it("caso 7: HML funciona / PROD falha resulta em independentes", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({
      saudeRealtime: roteadorRealtimeSaude({ prod: () => realtimeSaudeErro(500) }),
    });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.realtime, "status", "ONLINE");
    esperarCampo(producao.realtime, "status", "OFFLINE");
  });

  it("caso 8: PROD funciona / HML falha resulta em independentes", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({
      saudeRealtime: roteadorRealtimeSaude({ hml: () => realtimeSaudeErro(500) }),
    });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.realtime, "status", "OFFLINE");
    esperarCampo(producao.realtime, "status", "ONLINE");
  });

  it("caso 9: resposta HTTP 401 (sem upgrade) resulta em DEGRADED/realtime_key_rejected", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ hml: () => realtimeSaudeErro(401) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "DEGRADED");
    esperarCampo(verificacao, "errorCode", "realtime_key_rejected");
  });

  it("caso 10: resposta HTTP 403 (sem upgrade) resulta em DEGRADED/realtime_key_rejected", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ hml: () => realtimeSaudeErro(403) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "DEGRADED");
    esperarCampo(verificacao, "errorCode", "realtime_key_rejected");
  });

  it("caso 11: resposta HTTP 429 resulta em DEGRADED/realtime_rate_limited", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ hml: () => realtimeSaudeErro(429) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "DEGRADED");
    esperarCampo(verificacao, "errorCode", "realtime_rate_limited");
  });

  it("caso 12: resposta HTTP 500 resulta em OFFLINE/realtime_unavailable", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ hml: () => realtimeSaudeErro(500) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "realtime_unavailable");
  });

  it("caso 13: timeout resulta em OFFLINE/realtime_timeout e req.destroy() é chamado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const { reqs } = simularHttpsRealtime(roteadorRealtimeSaude({ hml: realtimeSaudeTimeout }));
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude(), saudeSupabase: roteadorSupabaseSaude(), saudeAuth: roteadorAuthSaude() });
    const resposta = await consultarRecurso("health");
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "realtime_timeout");
    expect(reqs[HOST_REALTIME_HML].destroy).toHaveBeenCalledTimes(1);
  });

  it("caso 14: erro de rede resulta em OFFLINE/realtime_network_error", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ hml: realtimeSaudeErroDeRede }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "OFFLINE");
    esperarCampo(verificacao, "errorCode", "realtime_network_error");
  });

  it("caso 15: resposta inesperada (200 sem upgrade / status não numérico) resulta em UNKNOWN/realtime_invalid_response", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ hml: () => realtimeSaudeErro(200) }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "errorCode", "realtime_invalid_response");
  });

  it("caso 15b: status ausente/não numérico resulta em UNKNOWN/realtime_invalid_response", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude({ hml: () => realtimeSaudeInvalida() }) });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    esperarCampo(verificacao, "status", "UNKNOWN");
    esperarCampo(verificacao, "errorCode", "realtime_invalid_response");
  });

  it("caso 16: checkedAt preenchido (ISO string válida)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    const verificacao = resposta.corpoJson().data.environments.homologacao.realtime;
    expect(typeof verificacao.checkedAt).toBe("string");
    expect(Number.isNaN(Date.parse(verificacao.checkedAt))).toBe(false);
  });

  it("caso 17: latencyMs preenchido (número >= 0)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    const verificacao = resposta.corpoJson().data.environments.producao.realtime;
    expect(typeof verificacao.latencyMs).toBe("number");
    expect(verificacao.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("caso 18/19/20: apikey HML só na conexão HML, apikey PROD só na conexão PROD, sem fallback cruzado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const { requests } = simularHttpsRealtime(roteadorRealtimeSaude());
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude(), saudeSupabase: roteadorSupabaseSaude(), saudeAuth: roteadorAuthSaude() });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);

    const hmlReq = requests.find((o) => o.host === HOST_REALTIME_HML);
    const prodReq = requests.find((o) => o.host === HOST_REALTIME_PROD);
    expect(hmlReq.path).toContain(encodeURIComponent(CHAVE_ANON_SUPABASE_HML));
    expect(prodReq.path).toContain(encodeURIComponent(CHAVE_ANON_SUPABASE_PROD));
    expect(hmlReq.path).not.toContain(encodeURIComponent(CHAVE_ANON_SUPABASE_PROD));
    expect(prodReq.path).not.toContain(encodeURIComponent(CHAVE_ANON_SUPABASE_HML));
  });

  it("caso 21/22/23/24: nenhuma credencial da sessão/operador/service_role/GitHub/Vercel é encaminhada ao handshake Realtime (nem em header, nem Authorization)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    definirTokenGithub("token-github-teste");
    configurarAmbienteVercel();
    const { requests } = simularHttpsRealtime(roteadorRealtimeSaude());
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude(), saudeSupabase: roteadorSupabaseSaude(), saudeAuth: roteadorAuthSaude() });
    const resposta = await consultarRecurso("health", "jwt-operador");
    expect(resposta.statusCode).toBe(200);

    expect(requests.length).toBe(2);
    for (const opcoes of requests) {
      const textoDosHeaders = opcoes?.headers ? Object.entries(opcoes.headers).map(([k, v]) => `${k}:${v}`).join(" ") : "";
      esperarSemCredenciais(textoDosHeaders);
      expect(textoDosHeaders.toLowerCase()).not.toContain("authorization");
      expect(String(opcoes?.method || "GET")).toBe("GET");
    }
  });

  it("caso 25/26: anon keys não aparecem no payload da resposta (só na conexão, nunca logadas/expostas)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    expect(resposta.body).not.toMatch(new RegExp(CHAVE_ANON_SUPABASE_HML));
    expect(resposta.body).not.toMatch(new RegExp(CHAVE_ANON_SUPABASE_PROD));
  });

  it("caso 27: query url/host/project/ref/realtime/socket não altera o host do handshake Realtime", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const { requests } = simularHttpsRealtime(roteadorRealtimeSaude());
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude(), saudeSupabase: roteadorSupabaseSaude(), saudeAuth: roteadorAuthSaude() });
    const resposta = montarResposta();
    await handler(montarRequisicao({
      headers: CABECALHO_OPERADOR,
      query: { resource: "health", ...ALVOS_FALSOS_NA_QUERY, project: "evil-project", ref: "evil", realtime: "evil", socket: "evil" },
    }), resposta);
    expect(resposta.statusCode).toBe(200);
    const hosts = requests.map((opcoesDaRequisicao) => opcoesDaRequisicao.host).sort();
    expect(hosts).toEqual([HOST_REALTIME_HML, HOST_REALTIME_PROD].sort());
  });

  it("caso 28: após upgrade 101, socket.destroy() é chamado imediatamente e nenhum frame WebSocket é enviado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const { sockets } = simularHttpsRealtime(roteadorRealtimeSaude());
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude(), saudeSupabase: roteadorSupabaseSaude(), saudeAuth: roteadorAuthSaude() });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);

    expect(sockets[HOST_REALTIME_HML].destroy).toHaveBeenCalledTimes(1);
    expect(sockets[HOST_REALTIME_PROD].destroy).toHaveBeenCalledTimes(1);
    expect(sockets[HOST_REALTIME_HML].write).not.toHaveBeenCalled();
    expect(sockets[HOST_REALTIME_PROD].write).not.toHaveBeenCalled();
  });

  it("caso 29: não existe mais fetch para /realtime/v1/api/ping", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaSaude: roteadorSaude(),
      saudeSupabase: roteadorSupabaseSaude(),
      saudeAuth: roteadorAuthSaude(),
      saudeRealtime: roteadorRealtimeSaude(),
    });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);

    const chamadasPing = fetchFalso.mock.calls.filter(([url]) => (
      String(url) === URL_PROBE_REALTIME_HML || String(url) === URL_PROBE_REALTIME_PROD
    ));
    expect(chamadasPing).toHaveLength(0);
  });

  it("caso 30: handshake usa método GET, path /realtime/v1/websocket com vsn=1.0.0, e headers mínimos de Upgrade", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const { requests } = simularHttpsRealtime(roteadorRealtimeSaude());
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude(), saudeSupabase: roteadorSupabaseSaude(), saudeAuth: roteadorAuthSaude() });
    const resposta = await consultarRecurso("health");
    expect(resposta.statusCode).toBe(200);

    for (const opcoes of requests) {
      expect(opcoes.method).toBe("GET");
      expect(opcoes.path).toMatch(/^\/realtime\/v1\/websocket\?apikey=.+&vsn=1\.0\.0$/);
      expect(opcoes.headers.Upgrade).toBe("websocket");
      expect(opcoes.headers.Connection).toBe("Upgrade");
      expect(typeof opcoes.headers["Sec-WebSocket-Key"]).toBe("string");
      expect(opcoes.headers["Sec-WebSocket-Version"]).toBe("13");
      expect(opcoes.path).not.toMatch(/\/broadcast/);
      expect(opcoes.path).not.toMatch(/\/channel/);
    }
  });

  it("caso 31: Frontend continua preservado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.frontend, "status", "ONLINE");
    esperarCampo(producao.frontend, "status", "ONLINE");
  });

  it("caso 32: API continua preservada", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.api, "status", "ONLINE");
    esperarCampo(producao.api, "status", "ONLINE");
  });

  it("caso 33: Supabase continua preservado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.supabase, "status", "ONLINE");
    esperarCampo(producao.supabase, "status", "ONLINE");
  });

  it("caso 34: Auth continua preservado", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const resposta = await consultarSaude({ saudeRealtime: roteadorRealtimeSaude() });
    const { homologacao, producao } = resposta.corpoJson().data.environments;
    esperarCampo(homologacao.auth, "status", "ONLINE");
    esperarCampo(producao.auth, "status", "ONLINE");
  });

  it("caso 35: cache do Realtime tem namespace isolado (desabilitado sob VITEST, sempre reabre o handshake)", async () => {
    definirChaveSupabaseHml();
    definirChaveSupabaseProd();
    const { requests } = simularHttpsRealtime(roteadorRealtimeSaude());
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaSaude: roteadorSaude(), saudeSupabase: roteadorSupabaseSaude(), saudeAuth: roteadorAuthSaude() });
    const respostaA = await consultarRecurso("health");
    const respostaB = await consultarRecurso("health");

    // Sem cache (VITEST=true) cada chamada ao handler refaz o handshake:
    // 2 hosts x 2 chamadas = 4.
    expect(requests.length).toBe(4);
  });
});

describe("api/ambientes: sanitização de payload", () => {
  it("a resposta não traz segredos nem dados sensíveis", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("environments");
    const textoBruto = resposta.body;
    expect(textoBruto).not.toMatch(/service_role/i);
    expect(textoBruto).not.toMatch(/authorization/i);
    expect(textoBruto).not.toMatch(/secret/i);
    expect(textoBruto).not.toMatch(/Bearer /);
    expect(textoBruto).not.toMatch(/stack/i);
  });
});

// ------------------------------------------------------------------
// Microgate 11: integração read-only com o GitHub (environments e compare).
// O GITHUB_READ_TOKEN nunca é real: o fetch para api.github.com é sempre simulado
// por `rotaGithub` (ver simularFetch).
// ------------------------------------------------------------------
describe("api/ambientes: GitHub sem token configurado", () => {
  it("caso 1: compare sem GITHUB_READ_TOKEN resulta em UNKNOWN/not_configured", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("compare");
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "status", "UNKNOWN");
    esperarCampo(corpo.data, "source", "not_configured");
    esperarCampo(corpo.data, "errorCode", "github_not_configured");
    expect(corpo.data.ahead).toBeNull();
    expect(corpo.data.behind).toBeNull();
    expect(corpo.data.mergeBase).toBeNull();
    expect(corpo.data.commits).toEqual([]);
    expect(corpo.data.files).toEqual([]);
  });

  it("caso 2: environments sem GITHUB_READ_TOKEN resulta em commit null / source not_configured", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("environments");
    const corpo = resposta.corpoJson();
    for (const ambiente of corpo.data) {
      expect(ambiente.commit).toBeNull();
      esperarCampo(ambiente, "source", "not_configured");
      esperarCampo(ambiente, "status", "UNKNOWN");
    }
  });
});

describe("api/ambientes: GitHub com token: environments", () => {
  it("caso 3: main + homologacao resolvidas resulta em SHAs corretos", async () => {
    definirTokenGithub();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaGithub: roteadorBranchesGithub({
        homologacao: () => githubRespostaOk({ commit: montarCommit("abc1234567890") }),
        main: () => githubRespostaOk({ commit: montarCommit("def9876543210") }),
      }),
    });
    const resposta = await consultarRecurso("environments");
    const corpo = resposta.corpoJson();
    const hml = corpo.data.find((e) => e.environment === "homologacao");
    const prod = corpo.data.find((e) => e.environment === "producao");
    expect(hml.commit.sha).toBe(SHA_COMPLETO_HML);
    expect(hml.commit.shortSha).toBe(SHA_COMPLETO_HML.slice(0, 7));
    esperarCampo(hml, "source", "github");
    expect(prod.commit.sha).toBe(SHA_COMPLETO_PROD);
    expect(prod.commit.shortSha).toBe(SHA_COMPLETO_PROD.slice(0, 7));
    esperarCampo(prod, "source", "github");
  });
});

describe("api/ambientes: GitHub com token: compare status", () => {
  const DISTANCIA_PADRAO = { ahead_by: 2, behind_by: 1 };
  const baseCompareBody = (status) => ({
    ...DISTANCIA_PADRAO,
    commits: [montarCommit("c1"), montarCommit("c2")],
    files: [arquivoAlterado("src/x.js", "modified")],
    merge_base_commit: { sha: "base123" },
    status,
  });

  it("caso 4: identical resulta em SYNCED", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubRespostaOk(baseCompareBody("identical")) });
    const resposta = await consultarRecurso("compare");
    expect(resposta.corpoJson().data.status).toBe("SYNCED");
  });

  it("caso 5: ahead resulta em HML_AHEAD", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubRespostaOk(baseCompareBody("ahead")) });
    const resposta = await consultarRecurso("compare");
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "status", "HML_AHEAD");
    expect(corpo.data.ahead).toBe(2);
    expect(corpo.data.behind).toBe(1);
    expect(corpo.data.mergeBase).toBe("base123");
    esperarCampo(corpo.data, "source", "github");
  });

  it("caso 6: behind resulta em PROD_AHEAD", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubRespostaOk(baseCompareBody("behind")) });
    const resposta = await consultarRecurso("compare");
    expect(resposta.corpoJson().data.status).toBe("PROD_AHEAD");
  });

  it("caso 7: diverged resulta em DIVERGED", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubRespostaOk(baseCompareBody("diverged")) });
    const resposta = await consultarRecurso("compare");
    expect(resposta.corpoJson().data.status).toBe("DIVERGED");
  });

  it("valor inesperado de status resulta em UNKNOWN", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubRespostaOk(baseCompareBody("qualquer-coisa")) });
    const resposta = await consultarRecurso("compare");
    expect(resposta.corpoJson().data.status).toBe("UNKNOWN");
  });
});

describe("api/ambientes: GitHub com token: falhas isoladas (não derrubam a Central)", () => {
  it("caso 8: timeout resulta em 200 + UNKNOWN + github_timeout", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubInterrompido() });
    const resposta = await consultarRecurso("compare");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "status", "UNKNOWN");
    esperarCampo(corpo.data, "errorCode", "github_timeout");
    esperarCampo(corpo.data, "source", "github_error");
  });

  it("caso 9: 401 upstream resulta em UNKNOWN + github_auth_failed", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubRespostaErro(401, { message: "Bad credentials" }) });
    const resposta = await consultarRecurso("compare");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data.errorCode).toBe("github_auth_failed");
  });

  it("caso 10: 403 rate limit resulta em UNKNOWN + github_rate_limited", async () => {
    definirTokenGithub();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaGithub: () => githubRespostaErro(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0" }),
    });
    const resposta = await consultarRecurso("compare");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data.errorCode).toBe("github_rate_limited");
  });

  it("caso 11: 404 resulta em UNKNOWN + github_not_found", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubRespostaErro(404, { message: "Not Found" }) });
    const resposta = await consultarRecurso("compare");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data.errorCode).toBe("github_not_found");
  });

  it("caso 12: 5xx resulta em UNKNOWN + github_unavailable", async () => {
    definirTokenGithub();
    simularFetch({ linhasOperador: [linhaSuperAdmin], rotaGithub: () => githubRespostaErro(502, { message: "Bad Gateway" }) });
    const resposta = await consultarRecurso("compare");
    expect(resposta.statusCode).toBe(200);
    expect(resposta.corpoJson().data.errorCode).toBe("github_unavailable");
  });

  it("falha isolada também não derruba environments (500 upstream resulta em github_error)", async () => {
    definirTokenGithub();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaGithub: roteadorBranchesGithub({
        homologacao: () => githubRespostaErro(503, { message: "Service Unavailable" }),
        main: () => githubRespostaOk({ commit: montarCommit("def9876543210") }),
      }),
    });
    const resposta = await consultarRecurso("environments");
    expect(resposta.statusCode).toBe(200);
    const hml = resposta.corpoJson().data.find((e) => e.environment === "homologacao");
    expect(hml["commit"]).toBeNull();
    esperarCampo(hml, "source", "github_error");
    esperarCampo(hml, "errorCode", "github_unavailable");
  });
});

describe("api/ambientes: GitHub: sanitização e limites", () => {
  it("caso 13: payload não contém token, Authorization, e-mail ou stack", async () => {
    definirTokenGithub("token-super-secreto");
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaGithub: roteadorBranchesGithub({
        homologacao: () => githubRespostaOk({ commit: montarCommit("abc1234567890", { email: "vazamento@exemplo.com" }) }),
        main: () => githubRespostaOk({ commit: montarCommit("def9876543210", { email: "vazamento@exemplo.com" }) }),
      }),
    });
    const resposta = await consultarRecurso("environments");
    const textoBruto = resposta.body;
    expect(textoBruto).not.toMatch(/token-super-secreto/);
    expect(textoBruto).not.toMatch(/authorization/i);
    expect(textoBruto).not.toMatch(/vazamento@exemplo\.com/);
    expect(textoBruto).not.toMatch(/stack/i);
  });

  it("caso 14: commits limitados a <=100", async () => {
    definirTokenGithub();
    const manyCommits = Array.from({ length: 150 }, (_, i) => montarCommit(`sha${i}`));
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaGithub: () => githubRespostaOk({ status: "diverged", ahead_by: 150, behind_by: 0, commits: manyCommits, files: [] }),
    });
    const resposta = await consultarRecurso("compare");
    const corpo = resposta.corpoJson();
    expect(corpo.data.commits.length).toBe(100);
    expect(corpo.data.truncated).toBe(true);
  });

  it("caso 15: files limitados a <=100", async () => {
    definirTokenGithub();
    const manyFiles = Array.from({ length: 120 }, (_, i) => (arquivoAlterado(`src/f${i}.js`, "modified")));
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaGithub: () => githubRespostaOk({ status: "diverged", ahead_by: 1, behind_by: 0, commits: [], files: manyFiles }),
    });
    const resposta = await consultarRecurso("compare");
    const corpo = resposta.corpoJson();
    expect(corpo.data.files.length).toBe(100);
    expect(corpo.data.truncated).toBe(true);
  });

  it("caso 16: patch/diff bruto não aparece no payload", async () => {
    definirTokenGithub();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaGithub: () => githubRespostaOk(compareDivergente({
        commits: [montarCommit("c1")],
        files: [{ ...arquivoAlterado("src/x.js", "modified"), patch: "@@ -1,3 +1,3 @@\n-old\n+new", raw_url: "https://x" }],
      })),
    });
    const resposta = await consultarRecurso("compare");
    const textoBruto = resposta.body;
    expect(textoBruto).not.toMatch(/@@ -1,3/);
    expect(textoBruto).not.toMatch(/"patch"/);
    expect(textoBruto).not.toMatch(/raw_url/);
  });

  it("changeType é mapeado para added, modified, deleted, renamed e unknown", async () => {
    definirTokenGithub();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaGithub: () => githubRespostaOk(compareDivergente({
        commits: [],
        files: [
          arquivoAlterado("a.js", "added"),
          arquivoAlterado("b.js", "modified"),
          arquivoAlterado("c.js", "removed"),
          arquivoAlterado("d.js", "renamed"),
          arquivoAlterado("e.js", "algo-novo"),
        ],
      })),
    });
    const resposta = await consultarRecurso("compare");
    const files = resposta.corpoJson().data.files;
    expect(files.map((arquivo) => arquivo.changeType)).toEqual(["added", "modified", "deleted", "renamed", "unknown"]);
  });
});

// ------------------------------------------------------------------
// Microgate 13 (revisado, CENTRAL-ENV-05): integração read-only com a Vercel (resource=deployments),
// com token e projeto independentes por ambiente: VERCEL_HML_READ_TOKEN + ID_PROJETO_VERCEL_HML
// (homologação) e VERCEL_PROD_READ_TOKEN + ID_PROJETO_VERCEL_PROD (produção). Não há
// VERCEL_TEAM_ID (saiu do contrato) nem reserva em VERCEL_READ_TOKEN/VERCEL_TOKEN (legado, escopo de
// time). Nenhum token real é usado: o fetch para api.vercel.com é sempre simulado por `rotaVercel`
// (ver simularFetch), e nenhum request usa método diferente de GET.
// ------------------------------------------------------------------
describe("api/ambientes: Vercel: configuração ausente", () => {
  it("caso L: ambos ambientes ausentes resulta em not_configured, items=[]", async () => {
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "source", "not_configured");
    expect(corpo.data.items).toEqual([]);
    expect(corpo.data.errors).toEqual(expect.arrayContaining([
      erroVercelNaoConfigurado("homologacao"),
      erroVercelNaoConfigurado("producao"),
    ]));
  });

  it("caso C: VERCEL_HML_READ_TOKEN ausente (PROD completo) resulta em somente HML not_configured; PROD continua funcionando", async () => {
    process.env.VERCEL_PROD_READ_TOKEN = TOKEN_VERCEL_PROD;
    process.env.VERCEL_HML_PROJECT_ID = ID_PROJETO_VERCEL_HML;
    process.env.VERCEL_PROD_PROJECT_ID = ID_PROJETO_VERCEL_PROD;
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({ producao: () => vercelRespostaOk([montarDeployment("dpl-prod-1")]) }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "source", "partial");
    expect(corpo.data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_not_configured" }]);
    expect(corpo.data.items).toHaveLength(1);
    expect(corpo.data.items[0].environment).toBe("producao");
  });

  it("caso D: VERCEL_PROD_READ_TOKEN ausente (HML completo) resulta em somente PROD not_configured; HML continua funcionando", async () => {
    process.env.VERCEL_HML_READ_TOKEN = TOKEN_VERCEL_HML;
    process.env.VERCEL_HML_PROJECT_ID = ID_PROJETO_VERCEL_HML;
    process.env.VERCEL_PROD_PROJECT_ID = ID_PROJETO_VERCEL_PROD;
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({ homologacao: () => vercelRespostaOk([montarDeployment("dpl-hml-1")]) }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "source", "partial");
    expect(corpo.data.errors).toEqual([{ environment: "producao", errorCode: "vercel_not_configured" }]);
    expect(corpo.data.items).toHaveLength(1);
    expect(corpo.data.items[0].environment).toBe("homologacao");
  });

  it("ID_PROJETO_VERCEL_HML ausente (resto completo) resulta em somente HML not_configured", async () => {
    process.env.VERCEL_HML_READ_TOKEN = TOKEN_VERCEL_HML;
    process.env.VERCEL_PROD_READ_TOKEN = TOKEN_VERCEL_PROD;
    process.env.VERCEL_PROD_PROJECT_ID = ID_PROJETO_VERCEL_PROD;
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({ producao: () => vercelRespostaOk([montarDeployment("dpl-prod-1")]) }),
    });
    const resposta = await consultarRecurso("deployments");
    const corpo = resposta.corpoJson();
    expect(corpo.data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_not_configured" }]);
    expect(corpo.data.items[0].environment).toBe("producao");
  });

  it("ID_PROJETO_VERCEL_PROD ausente (resto completo) resulta em somente PROD not_configured", async () => {
    process.env.VERCEL_HML_READ_TOKEN = TOKEN_VERCEL_HML;
    process.env.VERCEL_PROD_READ_TOKEN = TOKEN_VERCEL_PROD;
    process.env.VERCEL_HML_PROJECT_ID = ID_PROJETO_VERCEL_HML;
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({ homologacao: () => vercelRespostaOk([montarDeployment("dpl-hml-1")]) }),
    });
    const resposta = await consultarRecurso("deployments");
    const corpo = resposta.corpoJson();
    expect(corpo.data.errors).toEqual([{ environment: "producao", errorCode: "vercel_not_configured" }]);
    expect(corpo.data.items[0].environment).toBe("homologacao");
  });

  it("caso M: nunca usa VERCEL_READ_TOKEN (legado team-scoped) como fallback", async () => {
    process.env.VERCEL_READ_TOKEN = TOKEN_VERCEL_LEGADO_PROIBIDO;
    process.env.VERCEL_HML_PROJECT_ID = ID_PROJETO_VERCEL_HML;
    process.env.VERCEL_PROD_PROJECT_ID = ID_PROJETO_VERCEL_PROD;
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.source).toBe("not_configured");
  });

  it("caso N: nunca usa VERCEL_TOKEN (token de deploy) como fallback", async () => {
    process.env.VERCEL_TOKEN = TOKEN_VERCEL_DEPLOY_PROIBIDO;
    process.env.VERCEL_HML_PROJECT_ID = ID_PROJETO_VERCEL_HML;
    process.env.VERCEL_PROD_PROJECT_ID = ID_PROJETO_VERCEL_PROD;
    simularFetch({ linhasOperador: [linhaSuperAdmin] });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.source).toBe("not_configured");
  });

  it("nunca exige VERCEL_TEAM_ID (saiu do contrato)", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1")]),
        producao: () => vercelRespostaOk([montarDeployment("d2")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.source).toBe("vercel");
  });
});

describe("api/ambientes: Vercel: isolamento de tokens por ambiente", () => {
  it("caso E: header Authorization da request HML contém somente o token HML fictício", async () => {
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1")]),
        producao: () => vercelRespostaOk([montarDeployment("d2")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const chamadaHml = fetchFalso.mock.calls.find(([url]) => String(url).includes(`projectId=${ID_PROJETO_VERCEL_HML}`));
    expect(chamadaHml[1]?.headers?.Authorization).toBe(`Bearer ${TOKEN_VERCEL_HML}`);
  });

  it("caso F: header Authorization da request PROD contém somente o token PROD fictício", async () => {
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1")]),
        producao: () => vercelRespostaOk([montarDeployment("d2")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const chamadaProd = fetchFalso.mock.calls.find(([url]) => String(url).includes(`projectId=${ID_PROJETO_VERCEL_PROD}`));
    expect(chamadaProd[1]?.headers?.Authorization).toBe(`Bearer ${TOKEN_VERCEL_PROD}`);
  });

  it("caso G/H: token HML nunca aparece na request PROD e o token PROD nunca aparece na request HML", async () => {
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1")]),
        producao: () => vercelRespostaOk([montarDeployment("d2")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const chamadaHml = fetchFalso.mock.calls.find(([url]) => String(url).includes(`projectId=${ID_PROJETO_VERCEL_HML}`));
    const chamadaProd = fetchFalso.mock.calls.find(([url]) => String(url).includes(`projectId=${ID_PROJETO_VERCEL_PROD}`));
    expect(chamadaHml[1]?.headers?.Authorization).not.toContain(TOKEN_VERCEL_PROD);
    expect(chamadaProd[1]?.headers?.Authorization).not.toContain(TOKEN_VERCEL_HML);
  });

  it("caso I: nenhum token aparece no payload JSON retornado ao frontend", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1")]),
        producao: () => vercelRespostaOk([montarDeployment("d2")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.body).not.toMatch(new RegExp(TOKEN_VERCEL_HML));
    expect(resposta.body).not.toMatch(new RegExp(TOKEN_VERCEL_PROD));
  });

  it("caso O: query da request Vercel não contém teamId", async () => {
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const chamadasVercel = fetchFalso.mock.calls.filter(([url]) => String(url).includes("api.vercel.com"));
    expect(chamadasVercel.length).toBeGreaterThan(0);
    for (const [urlChamada] of chamadasVercel) {
      expect(String(urlChamada)).not.toMatch(/teamId/);
    }
  });

  it("caso P: query contém projectId correto por ambiente", async () => {
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const chamadaHml = fetchFalso.mock.calls.find(([url]) => String(url).includes(`projectId=${ID_PROJETO_VERCEL_HML}`));
    const chamadaProd = fetchFalso.mock.calls.find(([url]) => String(url).includes(`projectId=${ID_PROJETO_VERCEL_PROD}`));
    expect(chamadaHml).toBeTruthy();
    expect(chamadaProd).toBeTruthy();
  });

  it("caso Q: query contém branch correta por ambiente (homologacao / main)", async () => {
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const chamadaHml = fetchFalso.mock.calls.find(([url]) => String(url).includes(`projectId=${ID_PROJETO_VERCEL_HML}`));
    const chamadaProd = fetchFalso.mock.calls.find(([url]) => String(url).includes(`projectId=${ID_PROJETO_VERCEL_PROD}`));
    expect(String(chamadaHml[0])).toMatch(/branch=homologacao/);
    expect(String(chamadaProd[0])).toMatch(/branch=main/);
  });
});

describe("api/ambientes: Vercel com config: sucesso e status parcial", () => {
  it("caso 5: HML + PROD success resulta em source=vercel", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("dpl-hml-1")]),
        producao: () => vercelRespostaOk([montarDeployment("dpl-prod-1")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "source", "vercel");
    expect(corpo.data.items).toHaveLength(2);
    expect(corpo.data.items.find((d) => d.id === "dpl-hml-1").environment).toBe("homologacao");
    expect(corpo.data.items.find((d) => d.id === "dpl-prod-1").environment).toBe("producao");
  });

  it("caso 6: HML success + PROD failure resulta em source=partial (HML preservado)", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("dpl-hml-1")]),
        producao: () => vercelRespostaErro(500, { error: { message: "Internal Error" } }),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "source", "partial");
    expect(corpo.data.items).toHaveLength(1);
    expect(corpo.data.items[0].environment).toBe("homologacao");
    expect(corpo.data.errors).toEqual([{ environment: "producao", errorCode: "vercel_unavailable" }]);
  });

  it("caso 7: PROD success + HML failure resulta em source=partial (PROD preservado)", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaErro(500, {}),
        producao: () => vercelRespostaOk([montarDeployment("dpl-prod-1")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "source", "partial");
    expect(corpo.data.items).toHaveLength(1);
    expect(corpo.data.items[0].environment).toBe("producao");
    expect(corpo.data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_unavailable" }]);
  });

  it("ambas falham resulta em source=vercel_error", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaErro(500, {}),
        producao: () => vercelRespostaErro(500, {}),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const corpo = resposta.corpoJson();
    esperarCampo(corpo.data, "source", "vercel_error");
    expect(corpo.data.items).toEqual([]);
  });
});

describe("api/ambientes: Vercel: mapeamento de status", () => {
  it("caso 8: READY mapeado corretamente", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { state: "READY" })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.items[0].status).toBe("READY");
  });

  it("caso 9: BUILDING mapeado corretamente", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { state: "BUILDING" })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.items[0].status).toBe("BUILDING");
  });

  it("caso 10: ERROR mapeado corretamente", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { state: "ERROR" })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.items[0].status).toBe("ERROR");
  });

  it("caso 11: estado desconhecido resulta em UNKNOWN", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { state: "ALGO_NOVO" })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.items[0].status).toBe("UNKNOWN");
  });
});

describe("api/ambientes: Vercel: normalização de campos", () => {
  it("caso 12: timestamp convertido para ISO / caso 13: durationMs calculado", async () => {
    configurarAmbienteVercel();
    const created = Date.parse("2026-01-01T10:00:00Z"); // 10:00:00
    const ready = created + 150_000; // 10:02:30
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { created, ready })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const entrada = resposta.corpoJson().data.items[0];
    expect(entrada.createdAt).toBe(new Date(created).toISOString());
    expect(entrada.readyAt).toBe(new Date(ready).toISOString());
    expect(entrada.durationMs).toBe(ready - created);
  });

  it("durationMs fica null quando createdAt/readyAt faltam ou são inválidos", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { created: null, ready: null })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const entrada = resposta.corpoJson().data.items[0];
    expect(entrada.createdAt).toBeNull();
    expect(entrada.readyAt).toBeNull();
    expect(entrada.durationMs).toBeNull();
  });

  it("caso 14: URL normalizada para https", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { url: "meu-app-abc123.vercel.app" })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.items[0].url).toBe("https://meu-app-abc123.vercel.app");
  });

  it("URL ausente resulta em null", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([{ uid: "d1", state: "READY" }]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.items[0].url).toBeNull();
  });

  it("caso 15: commit SHA sanitizado (extraído de meta.githubCommitSha)", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { githubCommitSha: "abc123def456" })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.items[0].commitSha).toBe("abc123def456");
    expect(resposta.corpoJson().data.items[0].branch).toBe("homologacao");
  });

  it("commit SHA ausente resulta em null", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1", { githubCommitSha: null })]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.items[0].commitSha).toBeNull();
  });
});

describe("api/ambientes: Vercel: sanitização de payload", () => {
  it("caso 16/17/18/19: resposta não contém meta bruto, e-mail, token ou Authorization", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([{
          ...montarDeployment("d1", { url: "app.vercel.app" }),
          meta: { githubCommitSha: "abc123", secret: "nao-pode-vazar" },
          creator: { email: "vazamento@exemplo.com", uid: "usr_1" },
        }]),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const textoBruto = resposta.body;
    expect(textoBruto).not.toMatch(/vazamento@exemplo\.com/);
    expect(textoBruto).not.toMatch(new RegExp(TOKEN_VERCEL_HML));
    expect(textoBruto).not.toMatch(new RegExp(TOKEN_VERCEL_PROD));
    expect(textoBruto).not.toMatch(/authorization/i);
    expect(textoBruto).not.toMatch(/creator/i);
    expect(textoBruto).not.toMatch(/nao-pode-vazar/);
  });
});

describe("api/ambientes: Vercel: isolamento de falhas por ambiente", () => {
  it("caso 20: timeout resulta em vercel_timeout", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelInterrompido(),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.corpoJson();
    expect(corpo.data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_timeout" }]);
  });

  it("caso 21: 401 resulta em vercel_auth_failed", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaErro(401, {}),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_auth_failed" }]);
  });

  it("caso 22: 403 resulta em vercel_forbidden", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaErro(403, {}),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_forbidden" }]);
  });

  it("caso 23: 404 resulta em vercel_not_found", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaErro(404, {}),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_not_found" }]);
  });

  it("caso 24: 429 resulta em vercel_rate_limited", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaErro(429, {}),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_rate_limited" }]);
  });

  it("caso 25: 5xx resulta em vercel_unavailable", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaErro(503, {}),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.errors).toEqual([{ environment: "homologacao", errorCode: "vercel_unavailable" }]);
  });
});

describe("api/ambientes: Vercel: limites de quantidade", () => {
  it("caso 26: mais de 10 deploys HML resulta em limita a 10 e marca truncated", async () => {
    configurarAmbienteVercel();
    const manyHml = Array.from({ length: 15 }, (_, i) => montarDeployment(`hml-${i}`));
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk(manyHml),
        producao: () => vercelRespostaOk([]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const corpo = resposta.corpoJson();
    expect(corpo.data.items.filter((d) => d.environment === "homologacao")).toHaveLength(10);
    expect(corpo.data.truncated).toBe(true);
  });

  it("caso 27: mais de 10 deploys PROD resulta em limita a 10 e marca truncated", async () => {
    configurarAmbienteVercel();
    const manyProd = Array.from({ length: 12 }, (_, i) => montarDeployment(`prod-${i}`));
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([]),
        producao: () => vercelRespostaOk(manyProd),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    const corpo = resposta.corpoJson();
    expect(corpo.data.items.filter((d) => d.environment === "producao")).toHaveLength(10);
    expect(corpo.data.truncated).toBe(true);
  });

  it("não marca truncated sem evidência (até 10 por ambiente)", async () => {
    configurarAmbienteVercel();
    simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1")]),
        producao: () => vercelRespostaOk([montarDeployment("d2")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.corpoJson().data.truncated).toBeUndefined();
  });
});

describe("api/ambientes: Vercel: apenas leitura", () => {
  it("caso 28: nenhum método de escrita é utilizado (todas as chamadas Vercel são GET)", async () => {
    configurarAmbienteVercel();
    const fetchFalso = simularFetch({
      linhasOperador: [linhaSuperAdmin],
      rotaVercel: roteadorVercel({
        homologacao: () => vercelRespostaOk([montarDeployment("d1")]),
        producao: () => vercelRespostaOk([montarDeployment("d2")]),
      }),
    });
    const resposta = await consultarRecurso("deployments");
    expect(resposta.statusCode).toBe(200);
    const chamadasVercel = fetchFalso.mock.calls.filter(([url]) => String(url).includes("api.vercel.com"));
    expect(chamadasVercel.length).toBeGreaterThan(0);
    for (const [, opcoes] of chamadasVercel) {
      expect(opcoes?.method === undefined || opcoes.method === "GET").toBe(true);
    }
  });
});
