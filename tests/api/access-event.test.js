import {
  afterEach, beforeEach, describe, expect, it, vi,
} from "vitest";
import rotaAccessEvent from "../../api/access-event.js";

const handler = rotaAccessEvent;

// Garantia REL-02C-SUPA-ISO-D: /api/access-event não pode cair numa URL fixa de
// produção como reserva e deve falhar fechado (sem nenhum fetch) quando a
// configuração do Supabase está incompleta.

const VARIAVEIS_DE_AMBIENTE = ["SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
const URL_HML = "https://hml-x.supabase.co";
const CHAVE_DE_SERVICO = "chave-teste";
const URL_CORRETA = "https://hml-correta.supabase.co";
const URL_VITE_PROIBIDA = "https://vite-nao-deve-ser-usada.supabase.co";
const URL_COMPATIVEL = "https://hml-compat.supabase.co";
const REF_PRODUCAO_FIXA = /rwnzggjxhxnfrhstbxkm/;
const EVENTO_VALIDO = { eventType: "LOGIN_DENIED", email: "teste@demo.com" };
const RESPOSTA_SEM_CONFIG = { ok: false, skipped: true, error: "missing_config" };

/** Requisição POST mínima aceita pelo handler. */
function criarRequisicao(corpo) {
  return { body: corpo, headers: {}, method: "POST" };
}

/** Resposta falsa que guarda status, cabeçalhos e o corpo enviado. */
function criarResposta() {
  return {
    body: null,
    _headers: {},
    statusCode: 200,
    setHeader(nome, valor) { this._headers[nome] = valor; },
    end(conteudo) { this.body = conteudo; },
    json() { return JSON.parse(String(this.body)); },
  };
}

/** Executa o handler com o fetch global substituído por `fetchFalso` e devolve a resposta. */
async function dispararEvento(fetchFalso) {
  vi.stubGlobal("fetch", fetchFalso);
  const resposta = criarResposta();
  await handler(criarRequisicao(EVENTO_VALIDO), resposta);
  return resposta;
}

/** fetch que responde sucesso vazio, usado quando o handler deveria chamar o Supabase. */
const fetchComSucesso = () => vi.fn(async () => ({ ok: true, text: async () => "" }));

beforeEach(function limparConfiguracao() {
  for (const nome of VARIAVEIS_DE_AMBIENTE) delete process.env[nome];
});

afterEach(function desfazerSimulacoes() {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("access-event: falha fechada quando falta configuração", () => {
  it("não chama fetch quando não há URL nem chave de serviço", async () => {
    const fetchFalso = vi.fn();

    const resposta = await dispararEvento(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(200);
    expect(resposta.json()).toMatchObject(RESPOSTA_SEM_CONFIG);
  });

  it("não chama fetch quando há URL mas falta a chave de serviço", async () => {
    process.env.SUPABASE_URL = URL_HML;
    const fetchFalso = vi.fn();

    const resposta = await dispararEvento(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.json()).toMatchObject(RESPOSTA_SEM_CONFIG);
  });

  it("não chama fetch quando há chave de serviço mas nenhuma URL", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO;
    const fetchFalso = vi.fn();

    const resposta = await dispararEvento(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.json()).toMatchObject(RESPOSTA_SEM_CONFIG);
  });
});

describe("access-event: SUPABASE_URL tem precedência sobre VITE_SUPABASE_URL", () => {
  it("usa SUPABASE_URL quando as duas variáveis existem com valores diferentes", async () => {
    process.env.SUPABASE_URL = URL_CORRETA;
    process.env.VITE_SUPABASE_URL = URL_VITE_PROIBIDA;
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO;
    const fetchFalso = fetchComSucesso();

    const resposta = await dispararEvento(fetchFalso);

    expect(fetchFalso).toHaveBeenCalledTimes(1);
    const [urlChamada] = fetchFalso.mock.calls[0];
    expect(String(urlChamada)).toContain(URL_CORRETA);
    expect(String(urlChamada)).not.toContain("vite-nao-deve-ser-usada");
    expect(resposta.json()).toMatchObject({ ok: true });
  });

  it("aceita VITE_SUPABASE_URL como alternativa quando SUPABASE_URL não existe", async () => {
    process.env.VITE_SUPABASE_URL = URL_COMPATIVEL;
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_DE_SERVICO;
    const fetchFalso = fetchComSucesso();

    const resposta = await dispararEvento(fetchFalso);

    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(String(fetchFalso.mock.calls[0][0])).toContain(URL_COMPATIVEL);
    expect(resposta.json()).toMatchObject({ ok: true });
  });
});

describe("access-event: sem referência ao projeto fixo de produção", () => {
  it("o código-fonte do handler não contém a URL/ref fixa de produção", async () => {
    const modulo = await import("node:fs");
    const codigoFonte = modulo.readFileSync(new URL("../../api/access-event.js", import.meta.url), "utf8");
    expect(codigoFonte).not.toMatch(REF_PRODUCAO_FIXA);
  });
});
