// Peças compartilhadas pelos testes dos handlers de operação (releases, executor,
// maintenance e plano de banco): requisição/resposta simuladas, chaves falsas,
// roteador de fetch, GitHub falso e registro de releases em memória.
import { afterEach, beforeEach, expect, vi } from "vitest";

// ───────────── identidades, SHAs e chaves falsas ─────────────

export const URL_SUPABASE_HML = "https://hml-x.supabase.co";
export const ID_OPERADOR = "22222222-2222-4222-8222-222222222222";
export const SHA = {
  main: "a".repeat(40),
  hml: "b".repeat(40),
  outro: "c".repeat(40),
};
export const LINHA_SUPER_ADMIN = { ativo: true, super_admin: true, loja_id: null, ids_acesso: [] };
export const LINHA_USUARIO_COMUM = { ativo: true, super_admin: false, loja_id: "loja-1", ids_acesso: [] };
export const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const emBase64Url = (objeto) => Buffer.from(JSON.stringify(objeto)).toString("base64url");

// JWT sem validade criptográfica: só o formato e o `role` interessam ao código testado.
export function jwtFalso(payload, cabecalho = { alg: "HS256", typ: "JWT" }, assinatura = "assinatura-fake-de-teste-nao-real") {
  return `${emBase64Url(cabecalho)}.${emBase64Url(payload)}.${assinatura}`;
}

const PAYLOAD_BASE = { iss: "supabase-mock-teste", iat: 1700000000, exp: 9999999999 };
export const CHAVE_SERVICE_ROLE = jwtFalso({ role: "service_role", ...PAYLOAD_BASE });
export const JWT_ANON = jwtFalso({ role: "anon", ...PAYLOAD_BASE });
export const JWT_SEM_ROLE = jwtFalso({ iss: "x" }, { alg: "HS256" }, "assinatura");

export const cabecalhoBearer = (token) => ({ authorization: `Bearer ${token}` });

// ───────────── requisição e resposta do handler ─────────────

export function requisicao({ metodo = "POST", cabecalhos = {}, query = {}, corpo } = {}) {
  return { method: metodo, headers: cabecalhos, query, body: corpo };
}

export class RespostaFalsa {
  statusCode = 200;
  corpo = null;
  cabecalhos = {};

  setHeader(nome, valor) {
    this.cabecalhos[nome] = valor;
  }

  end(carga) {
    this.corpo = carga;
  }

  json() {
    return JSON.parse(this.corpo);
  }
}

// Executa o handler com uma requisição e devolve a resposta capturada.
export async function invocar(handler, req) {
  const res = new RespostaFalsa();
  await handler(req, res);
  return res;
}

// ───────────── respostas HTTP falsas ─────────────

export function respostaHttp(status, carga = {}, ok = status >= 200 && status < 300) {
  const texto = JSON.stringify(carga);
  return { ok, status, json: async () => carga, text: async () => texto };
}

export function respostaVazia(status = 204) {
  return {
    ok: true,
    status,
    json: async () => {
      throw new Error("empty body");
    },
    text: async () => "",
  };
}

// ───────────── ambiente e fetch ─────────────

// Registra beforeEach/afterEach que preparam as variáveis do Supabase (mais as
// `extras`; valor undefined remove a variável) e desfazem stubs/mocks depois.
export function prepararAmbienteSupabase(extras = {}) {
  const chaves = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VITE_SUPABASE_URL", ...Object.keys(extras)];
  beforeEach(() => {
    process.env.SUPABASE_URL = URL_SUPABASE_HML;
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_SERVICE_ROLE;
    delete process.env.VITE_SUPABASE_URL;
    for (const [nome, valor] of Object.entries(extras)) {
      if (valor === undefined) delete process.env[nome];
      else process.env[nome] = valor;
    }
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const nome of chaves) delete process.env[nome];
  });
}

export const rotaPara = (trecho, responde) => ({
  quando: (alvo) => alvo.includes(trecho),
  responde,
});

// Instala um fetch global que responde pela primeira rota cujo `quando` casar.
export function instalarFetch(rotas, descricaoInesperada = "fetch inesperado no teste") {
  const falso = vi.fn(async (url, opcoes) => {
    const alvo = String(url);
    const rota = rotas.find((candidata) => candidata.quando(alvo, opcoes));
    if (!rota) throw new Error(`${descricaoInesperada}: ${alvo}`);
    return rota.responde(alvo, opcoes);
  });
  vi.stubGlobal("fetch", falso);
  return falso;
}

// Rotas de /auth/v1/user e de tab_usuarios (o perfil do operador autenticado).
export function rotasOperador({
  sessaoValida = true,
  email = "super@teste.com",
  idUsuario = ID_OPERADOR,
  linhasUsuario = [],
  consultaPerfilOk = true,
} = {}) {
  return [
    rotaPara("/auth/v1/user", () => (
      sessaoValida
        ? { ok: true, json: async () => ({ id: idUsuario, email }) }
        : { ok: false, json: async () => ({}) }
    )),
    rotaPara("/rest/v1/tab_usuarios", () => (
      consultaPerfilOk
        ? { ok: true, json: async () => linhasUsuario }
        : { ok: false, json: async () => [] }
    )),
  ];
}

// ───────────── inspeção das chamadas ao fetch ─────────────

const metodoDe = (opcoes) => String(opcoes?.method || "GET").toUpperCase();

// Chamadas cuja URL contém todos os trechos; `metodo` (opcional) restringe o verbo.
export function chamadasCom(chamadas, trechos, metodo) {
  const lista = Array.isArray(trechos) ? trechos : [trechos];
  return chamadas.filter(([url, opcoes]) => (
    lista.every((trecho) => String(url).includes(trecho))
    && (!metodo || metodoDe(opcoes) === metodo)
  ));
}

export function posicaoDaChamada(falso, trechos, metodo) {
  const alvo = chamadasCom(falso.mock.calls, trechos, metodo)[0];
  return alvo ? falso.mock.calls.indexOf(alvo) : -1;
}

export function exigirSemSegredos(texto, segredos) {
  for (const segredo of segredos) expect(texto).not.toContain(segredo);
  expect(texto).not.toMatch(/Bearer /i);
  expect(texto).not.toContain("authorization");
}

// ───────────── GitHub falso ─────────────

export function commitFalso(sha, { mensagem = "feat: ajuste", autor = "marco", data = "2026-09-09T10:00:00Z" } = {}) {
  return {
    sha,
    commit: { message: mensagem, author: { name: autor, email: "marco@example.com", date: data } },
    author: { login: autor },
  };
}

export const corpoBranch = (sha) => ({ commit: commitFalso(sha) });

export function corpoCompare({
  status = "ahead",
  adiante = 2,
  atras = 0,
  baseComum = SHA.main,
  commits = [commitFalso(SHA.hml)],
  arquivos = [{ filename: "src/x.js", status: "modified" }],
} = {}) {
  return {
    status,
    ahead_by: adiante,
    behind_by: atras,
    merge_base_commit: baseComum ? { sha: baseComum } : null,
    commits,
    files: arquivos,
  };
}

// Compare de branches idênticas (nada a liberar) e de branches divergentes.
export const compareIdentico = (sha = SHA.main) => corpoCompare({
  status: "identical", adiante: 0, atras: 0, baseComum: sha, commits: [], arquivos: [],
});
export const compareDivergente = (baseComum = SHA.outro) => corpoCompare({
  status: "diverged", adiante: 2, atras: 1, baseComum,
});

const ENDPOINTS_GITHUB = [
  { nome: "homologacao", casa: (u) => u.includes("/branches/homologacao") },
  { nome: "main", casa: (u) => u.includes("/branches/main") },
  { nome: "compare", casa: (u) => u.includes("/compare/main...homologacao") },
  { nome: "arvore", casa: (u) => /\/git\/trees\/[0-9a-f]{40}:supabase\/migrations$/.test(u) },
  { nome: "contents", casa: (u) => u.includes("/contents/supabase/migrations/") },
  { nome: "runs", casa: (u) => u.includes("/actions/workflows/") && u.includes("/runs") },
  { nome: "dispatch", casa: (u) => u.includes("/actions/workflows/") && u.includes("/dispatches") },
];

// Cada endpoint vira uma função fornecida pelo teste; endpoint sem função é erro.
export function roteadorGithub(respostas) {
  return (url, opcoes) => {
    const endpoint = ENDPOINTS_GITHUB.find((candidato) => candidato.casa(url));
    if (!endpoint) throw new Error(`github url inesperada no teste: ${url}`);
    const responder = respostas[endpoint.nome];
    if (typeof responder !== "function") throw new Error(`github ${endpoint.nome} inesperado no teste: ${url}`);
    return responder(url, opcoes);
  };
}

// Pasta de migrations num commit. `arquivos`: { nome: hash do conteúdo }.
export const corpoArvore = (arquivos, extras = {}) => ({
  tree: Object.entries({ "001_base.sql": "base", ...arquivos }).map(([path, sha]) => ({ path, sha, type: "blob" })),
  truncated: false,
  ...extras,
});

// Monta as duas pastas a partir dos arquivos do compare falso: "added" só existe
// na homologação; "modified" existe nas duas, com conteúdo diferente.
function arvoreDoCompare(compare) {
  return async (url) => {
    const corpo = await compare().json().catch(() => null);
    const naMain = url.includes(`/git/trees/${SHA.main}:`);
    const arquivos = {};
    for (const { filename, status } of corpo?.files || []) {
      if (!filename.startsWith("supabase/migrations/") || (naMain && status === "added")) continue;
      const nome = filename.split("/").pop();
      arquivos[nome] = `${nome}-${naMain ? "main" : "hml"}`;
    }
    return respostaHttp(200, corpoArvore(arquivos));
  };
}

// GitHub no estado "tudo pronto para liberar": main atrás da homologação, sem runs ativos.
export function githubPronto(sobrescritas = {}) {
  const compare = sobrescritas.compare || (() => respostaHttp(200, corpoCompare()));
  return roteadorGithub({
    arvore: arvoreDoCompare(compare),
    main: () => respostaHttp(200, corpoBranch(SHA.main)),
    homologacao: () => respostaHttp(200, corpoBranch(SHA.hml)),
    compare: () => respostaHttp(200, corpoCompare()),
    runs: () => respostaHttp(200, { workflow_runs: [] }),
    dispatch: () => respostaVazia(),
    ...sobrescritas,
  });
}

export const conteudoMigration = (sql) => respostaHttp(200, { content: Buffer.from(sql, "utf8").toString("base64") });

// ───────────── registro de releases em memória (app_release_runs) ─────────────

const STATUS_ATIVOS = new Set(["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"]);

function filtroPostgrest(valor, filtro) {
  if (!filtro) return true;
  const texto = String(valor ?? "");
  if (filtro.startsWith("eq.")) return texto === filtro.slice(3);
  if (filtro.startsWith("lte.")) return texto <= filtro.slice(4);
  if (filtro.startsWith("in.(") && filtro.endsWith(")")) return filtro.slice(4, -1).split(",").includes(texto);
  return true;
}

function lerCorpoJson(opcoes) {
  try {
    return JSON.parse(opcoes.body);
  } catch {
    return null;
  }
}

// `camposFiltro` diz quais parâmetros da URL viram filtro; `criaLinhas` liga o POST
// com a regra de uma release ativa por vez; `interceptaPatch` pode forçar a resposta.
export function criarRegistroRelease({
  semente = [],
  camposFiltro = ["id", "status"],
  criaLinhas = true,
  falhaEscrita = false,
  falhaEscritaSe = null,
  interceptaPatch = null,
} = {}) {
  const linhas = new Map(semente.map((linha) => [linha.id, { ...linha }]));

  function selecionar(url) {
    const params = new URL(url).searchParams;
    let achadas = [...linhas.values()].filter((linha) => (
      camposFiltro.every((campo) => filtroPostgrest(linha[campo], params.get(campo)))
    ));
    const ordem = params.get("order");
    if (ordem) {
      const [campo, sentido] = ordem.split(".");
      const sinal = sentido === "desc" ? -1 : 1;
      achadas = achadas.sort((a, b) => sinal * String(a[campo] || "").localeCompare(String(b[campo] || "")));
    }
    const limite = params.get("limit");
    return limite ? achadas.slice(0, Number(limite)) : achadas;
  }

  function inserir(opcoes) {
    const corpo = JSON.parse(opcoes.body);
    const jaHaAtiva = [...linhas.values()].some((linha) => STATUS_ATIVOS.has(linha.status));
    if (STATUS_ATIVOS.has(corpo.status) && jaHaAtiva) {
      return respostaHttp(409, {
        code: "23505",
        message: 'duplicate key value violates unique constraint "app_release_runs_single_active_uidx"',
      });
    }
    const agora = new Date().toISOString();
    const nova = { created_at: agora, updated_at: agora, ...corpo };
    linhas.set(nova.id, nova);
    return respostaHttp(201, [nova]);
  }

  function atualizar(url, opcoes) {
    const alteracoes = JSON.parse(opcoes.body);
    return respostaHttp(200, selecionar(url).map((linha) => {
      const proxima = { ...linha, ...alteracoes, updated_at: alteracoes.updated_at || new Date().toISOString() };
      linhas.set(linha.id, proxima);
      return proxima;
    }));
  }

  return {
    linhas,
    async tratar(url, opcoes = {}) {
      const metodo = metodoDe(opcoes);
      const escreve = metodo === "POST" || metodo === "PATCH";
      if (escreve && (falhaEscrita || falhaEscritaSe?.(lerCorpoJson(opcoes), metodo))) {
        return respostaHttp(500, { message: "registry down" });
      }
      if (metodo === "PATCH") {
        const forcada = interceptaPatch?.(url, opcoes, linhas);
        return forcada || atualizar(url, opcoes);
      }
      if (metodo === "POST" && criaLinhas) return inserir(opcoes);
      return respostaHttp(200, selecionar(url));
    },
  };
}

// Timeline (app_release_events): guarda em memória o que for inserido.
export function criarRegistroEventos() {
  const linhas = [];
  return {
    linhas,
    tratar(url, opcoes = {}) {
      if (metodoDe(opcoes) !== "POST") return respostaHttp(200, linhas);
      const corpo = JSON.parse(opcoes.body);
      linhas.push(corpo);
      return respostaHttp(201, [corpo]);
    },
  };
}
