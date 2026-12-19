import {
  afterEach, beforeEach, describe, expect, it, vi,
} from "vitest";
import rota from "../../api/landing-analytics.js";

const handler = rota;

// Garantia REL-02C-SUPA-ISO-D: /api/landing-analytics não usa URL fixa de
// produção como reserva e falha fechado (sem fetch) quando a configuração do
// Supabase está ausente.

const VARIAVEIS_DE_AMBIENTE = ["SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
const URL_HML = "https://hml-x.supabase.co";
const CHAVE_DE_SERVICO = "chave-teste";
const REF_PRODUCAO_FIXA = /rwnzggjxhxnfrhstbxkm/;
const VISITA_VALIDA = { action: "start", sessionId: "s1", visitorId: "v1", path: "/" };
const CABECALHO_COM_TOKEN = { authorization: "Bearer jwt" };

function criarRequisicao({ method = "POST", body, headers = {}, query = {} } = {}) {
  return { method, headers, body, query };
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

/** Executa o handler com o fetch global substituído e devolve a resposta. */
async function enviar(requisicao, fetchFalso) {
  vi.stubGlobal("fetch", fetchFalso);
  const resposta = criarResposta();
  await handler(requisicao, resposta);
  return resposta;
}

const registrarVisita = (fetchFalso) => enviar(criarRequisicao({ body: VISITA_VALIDA }), fetchFalso);
const fetchComSucesso = () => vi.fn(async () => ({ ok: true, text: async () => "" }));

beforeEach(() => {
  for (const nome of VARIAVEIS_DE_AMBIENTE) delete process.env[nome];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("landing-analytics: falha fechada sem configuração (POST)", () => {
  it("sem URL e sem chave de serviço: não chama fetch e responde 202 com skipped", async () => {
    const fetchFalso = vi.fn();

    const resposta = await registrarVisita(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(202);
    expect(resposta.json()).toMatchObject({ ok: false, skipped: true });
  });

  it("com URL mas sem chave de serviço: não chama fetch", async () => {
    process.env.SUPABASE_URL = URL_HML;
    const fetchFalso = vi.fn();

    const resposta = await registrarVisita(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.json()).toMatchObject({ ok: false, skipped: true });
  });
});

describe("landing-analytics: falha fechada sem configuração (GET e DELETE protegidos)", () => {
  it("GET sem configuração: não chama fetch e responde 403 genérico", async () => {
    const fetchFalso = vi.fn();

    const resposta = await enviar(criarRequisicao({ method: "GET", headers: CABECALHO_COM_TOKEN }), fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(403);
  });

  it("DELETE sem configuração: não chama fetch e responde 403 genérico", async () => {
    const fetchFalso = vi.fn();

    const resposta = await enviar(
      criarRequisicao({ method: "DELETE", headers: CABECALHO_COM_TOKEN, query: { id: "1" } }),
      fetchFalso,
    );

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(403);
  });
});

describe("landing-analytics: SUPABASE_URL tem precedência sobre VITE_SUPABASE_URL", () => {
  it("usa SUPABASE_URL quando as duas variáveis estão definidas", async () => {
    process.env.SUPABASE_URL = "https://hml-correta.supabase.co";
    process.env.VITE_SUPABASE_URL = "https://vite-nao-deve-ser-usada.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO;
    const fetchFalso = fetchComSucesso();

    const resposta = await registrarVisita(fetchFalso);

    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(String(fetchFalso.mock.calls[0][0])).toContain("https://hml-correta.supabase.co");
    expect(resposta.json()).toMatchObject({ ok: true });
  });
});

describe("landing-analytics: configuração válida segue funcionando", () => {
  it("registra a visita quando SUPABASE_URL e a chave de serviço estão presentes", async () => {
    process.env.SUPABASE_URL = URL_HML;
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO;

    const resposta = await registrarVisita(fetchComSucesso());

    expect(resposta.statusCode).toBe(202);
    expect(resposta.json()).toMatchObject({ ok: true });
  });
});

describe("landing-analytics: sem referência ao projeto fixo de produção", () => {
  it("o código-fonte do handler não contém a URL/ref fixa de produção", async () => {
    const modulo = await import("node:fs");
    const codigoFonte = modulo.readFileSync(new URL("../../api/landing-analytics.js", import.meta.url), "utf8");
    expect(codigoFonte).not.toMatch(REF_PRODUCAO_FIXA);
  });
});
