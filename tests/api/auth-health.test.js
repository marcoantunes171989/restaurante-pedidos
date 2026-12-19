import {
  afterEach, beforeEach, describe, expect, it, vi,
} from "vitest";
import rota from "../../api/auth-health.js";

const handler = rota;

// Garantia REL-02C-SUPA-ISO-D: /api/auth-health não usa URL fixa de produção,
// não inverte a precedência da anon key e falha fechado (sem fetch) quando a
// configuração está ausente.

const VARIAVEIS_DE_AMBIENTE = [
  "SUPABASE_URL",
  "VITE_SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "VITE_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];
const URL_HML = "https://hml-x.supabase.co";
const CHAVE_DE_SERVICO = "chave-teste";
const URL_CORRETA = "https://hml-correta.supabase.co";
const REF_PRODUCAO_FIXA = /rwnzggjxhxnfrhstbxkm/;

/** GET autenticado com o token informado (ou sem cabeçalho de autorização quando `token` é vazio). */
function criarRequisicao({ token = "jwt-operador" } = {}) {
  return {
    method: "GET",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  };
}

function criarResposta() {
  return {
    statusCode: 200,
    _headers: {},
    body: null,
    setHeader(nome, valor) { this._headers[nome] = valor; },
    end(conteudo) { this.body = conteudo; },
    json() { return JSON.parse(this.body); },
  };
}

/** Linha de tab_usuarios de um operador administrador ativo. */
const linhaOperadorAdmin = () => ({ ativo: true, super_admin: true, ids_acesso: [], perfil: "" });

/**
 * fetch falso que imita os endpoints do Supabase usados pelo handler e registra
 * cada chamada (url + apikey) em `chamadas`.
 */
function criarFetchSupabase(urlBase, { apikeyEsperada } = {}) {
  const chamadas = [];
  const fetchFalso = vi.fn(async (urlChamada, opcoes = {}) => {
    const url = String(urlChamada);
    chamadas.push({ url, apikey: opcoes.headers?.apikey });

    if (apikeyEsperada && opcoes.headers?.apikey !== apikeyEsperada) {
      return { ok: false, status: 401, json: async () => ({}) };
    }
    if (url === `${urlBase}/auth/v1/user`) {
      return { ok: true, json: async () => ({ email: "admin@demo.com" }) };
    }
    if (url.startsWith(`${urlBase}/rest/v1/tab_usuarios`)) {
      return { ok: true, json: async () => [linhaOperadorAdmin()] };
    }
    if (url.startsWith(`${urlBase}/auth/v1/admin/users`)) {
      return { ok: true, json: async () => ({ users: [] }) };
    }
    if (url.startsWith(`${urlBase}/rest/v1/rpc/app_validar_login`)) {
      return { ok: true, json: async () => ({ ok: false }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  });
  return { fetchFalso, chamadas };
}

/** Executa o handler com o fetch global substituído e devolve a resposta. */
async function consultarSaude(fetchFalso) {
  vi.stubGlobal("fetch", fetchFalso);
  const resposta = criarResposta();
  await handler(criarRequisicao(), resposta);
  return resposta;
}

beforeEach(() => {
  for (const nome of VARIAVEIS_DE_AMBIENTE) delete process.env[nome];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("auth-health: falha fechada sem configuração", () => {
  it("sem nenhuma URL: não chama fetch e devolve 401 genérico, sem vazar detalhes", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO;
    const fetchFalso = vi.fn();

    const resposta = await consultarSaude(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(401);
    const conteudo = resposta.json();
    expect(conteudo.error).not.toMatch(/SUPABASE|rwnzggjxhxnfrhstbxkm|http/i);
  });

  it("sem service role e sem anon key: não chama fetch", async () => {
    process.env.SUPABASE_URL = URL_HML;
    const fetchFalso = vi.fn();

    const resposta = await consultarSaude(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(401);
  });
});

describe("auth-health: precedência das variáveis de configuração", () => {
  it("prefere SUPABASE_URL quando as duas variáveis de URL estão definidas", async () => {
    const urlCorreta = URL_CORRETA;
    process.env.SUPABASE_URL = urlCorreta;
    process.env.VITE_SUPABASE_URL = "https://vite-nao-deve-ser-usada.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key-teste";
    const { fetchFalso, chamadas } = criarFetchSupabase(urlCorreta);

    const resposta = await consultarSaude(fetchFalso);

    expect(resposta.statusCode).toBe(200);
    expect(chamadas.every((chamada) => chamada.url.startsWith(urlCorreta))).toBe(true);
    expect(chamadas.some((chamada) => chamada.url.includes("vite-nao-deve-ser-usada"))).toBe(false);
  });

  it("usa SUPABASE_ANON_KEY (e não VITE_SUPABASE_ANON_KEY) quando não há service role", async () => {
    process.env.SUPABASE_URL = URL_HML;
    process.env.SUPABASE_ANON_KEY = "anon-correta";
    process.env.VITE_SUPABASE_ANON_KEY = "anon-nao-deve-ser-usada";
    const { fetchFalso, chamadas } = criarFetchSupabase(URL_HML);

    await consultarSaude(fetchFalso);

    // Só a verificação de sessão (/auth/v1/user) usa a anon key como apikey;
    // a consulta a tab_usuarios usa a service role por desenho (ver operadorAdmin),
    // qualquer que seja a anon key.
    const chamadaDeSessao = chamadas.find((chamada) => chamada.url === `${URL_HML}/auth/v1/user`);
    expect(chamadaDeSessao).toBeTruthy();
    expect(chamadaDeSessao.apikey).toBe("anon-correta");
    expect(chamadas.some((chamada) => chamada.apikey === "anon-nao-deve-ser-usada")).toBe(false);
  });
});

describe("auth-health: configuração válida segue funcionando", () => {
  it("com SUPABASE_URL e service role válidos, responde 200 com o status coerente", async () => {
    process.env.SUPABASE_URL = URL_HML;
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key-teste";
    const { fetchFalso } = criarFetchSupabase(URL_HML);

    const resposta = await consultarSaude(fetchFalso);

    expect(resposta.statusCode).toBe(200);
    const conteudo = resposta.json();
    expect(conteudo).toHaveProperty("serviceRoleConfigured", true);
    expect(conteudo).toHaveProperty("status");
  });
});

describe("auth-health: sem referência ao projeto fixo de produção", () => {
  it("o código-fonte do handler não contém a URL/ref fixa de produção", async () => {
    const modulo = await import("node:fs");
    const codigoFonte = modulo.readFileSync(new URL("../../api/auth-health.js", import.meta.url), "utf8");
    expect(codigoFonte).not.toMatch(REF_PRODUCAO_FIXA);
  });
});
