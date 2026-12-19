import {
  afterEach, beforeEach, describe, expect, it, vi,
} from "vitest";
import rota from "../../api/login-banco.js";

const handler = rota;

// Garantia REL-02C-SUPA-ISO-D: /api/login-banco não usa URL fixa de produção
// como reserva e falha fechado (sem fetch) quando a configuração do Supabase
// está ausente.

const VARIAVEIS_DE_AMBIENTE = ["SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
const URL_HML = "https://hml-x.supabase.co";
const CHAVE_DE_SERVICO = "chave-teste";
const REF_PRODUCAO_FIXA = /rwnzggjxhxnfrhstbxkm/;
const CREDENCIAIS = { email: "usuario@demo.com", senha: "senha123456" };

function criarRequisicao(corpo) {
  return { method: "POST", headers: {}, body: corpo };
}

function criarResposta() {
  return {
    statusCode: 200,
    body: null,
    setHeader() {},
    end(conteudo) { this.body = conteudo; },
    json() { return JSON.parse(this.body); },
  };
}

/** Tenta o login com as credenciais padrão usando `fetchFalso` no lugar do fetch global. */
async function tentarLogin(fetchFalso) {
  vi.stubGlobal("fetch", fetchFalso);
  const resposta = criarResposta();
  await handler(criarRequisicao(CREDENCIAIS), resposta);
  return resposta;
}

beforeEach(() => {
  for (const nome of VARIAVEIS_DE_AMBIENTE) delete process.env[nome];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("login-banco: falha fechada sem configuração", () => {
  it("sem URL e sem chave de serviço: não chama fetch e responde 503 sem expor detalhes internos", async () => {
    const fetchFalso = vi.fn();

    const resposta = await tentarLogin(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(503);
    const conteudo = resposta.json();
    expect(conteudo.code).toBe("SERVICE_ROLE_MISSING");
    expect(conteudo.error).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY|rwnzggjxhxnfrhstbxkm|https?:\/\//i);
  });

  it("com URL mas sem chave de serviço: não chama fetch", async () => {
    process.env.SUPABASE_URL = URL_HML;
    const fetchFalso = vi.fn();

    const resposta = await tentarLogin(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(503);
  });

  it("com chave de serviço mas nenhuma URL: não chama fetch", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO;
    const fetchFalso = vi.fn();

    const resposta = await tentarLogin(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(503);
  });
});

describe("login-banco: SUPABASE_URL tem precedência sobre VITE_SUPABASE_URL e o fluxo válido continua", () => {
  it("usa SUPABASE_URL (e não VITE_SUPABASE_URL) em todas as chamadas e conclui o login", async () => {
    const urlCorreta = "https://hml-correta.supabase.co";
    process.env.SUPABASE_URL = urlCorreta;
    process.env.VITE_SUPABASE_URL = "https://vite-nao-deve-ser-usada.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO;

    const idAuth = "auth-uuid-1";
    const chamadas = [];
    const fetchFalso = vi.fn(async (urlChamada, opcoes = {}) => {
      const url = String(urlChamada);
      const metodo = (opcoes.method || "GET").toUpperCase();
      chamadas.push({ url, method: metodo });

      if (url === `${urlCorreta}/rest/v1/rpc/app_validar_login`) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            usuario: { id: 1, email: CREDENCIAIS.email, nome: "Teste", loja_id: 9, perfil: "Operador" },
          }),
        };
      }
      if (url.startsWith(`${urlCorreta}/auth/v1/admin/users?email=`)) {
        return { ok: true, json: async () => ({ users: [{ id: idAuth, email: CREDENCIAIS.email, user_metadata: {} }] }) };
      }
      if (url === `${urlCorreta}/auth/v1/admin/users/${idAuth}` && metodo === "PUT") {
        return { ok: true, json: async () => ({ id: idAuth, email: CREDENCIAIS.email }) };
      }
      throw new Error(`Unmocked fetch no teste: ${metodo} ${url}`);
    });

    const resposta = await tentarLogin(fetchFalso);

    expect(resposta.statusCode).toBe(200);
    expect(resposta.json().ok).toBe(true);
    expect(chamadas.every((chamada) => chamada.url.startsWith(urlCorreta))).toBe(true);
    expect(chamadas.some((chamada) => chamada.url.includes("vite-nao-deve-ser-usada"))).toBe(false);
  });
});

describe("login-banco: sem referência ao projeto fixo de produção", () => {
  it("o código-fonte do handler não contém a URL/ref fixa de produção", async () => {
    const modulo = await import("node:fs");
    const codigoFonte = modulo.readFileSync(new URL("../../api/login-banco.js", import.meta.url), "utf8");
    expect(codigoFonte).not.toMatch(REF_PRODUCAO_FIXA);
  });
});
