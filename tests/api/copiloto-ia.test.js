import {
  afterEach, beforeEach, describe, expect, it, vi,
} from "vitest";
import rota from "../../api/copiloto-ia.js";

const handler = rota;

// Garantia REL-02C-SUPA-ISO-D: /api/copiloto-ia não usa mais URL nem anon key
// fixas de produção ao validar a sessão e falha fechado (sem fetch ao Supabase)
// quando a configuração está ausente.
//
// Copiloto com tool-use real: a loja e o perfil são sempre resolvidos no
// servidor (nada vindo do cliente é confiável) e um perfil sem ferramentas
// liberadas nunca chega a chamar a Anthropic.

const VARIAVEIS_SUPABASE = [
  "SUPABASE_URL",
  "VITE_SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "VITE_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];
const URL_HML = "https://hml-x.supabase.co";
const URL_ANTHROPIC = "https://api.anthropic.com/v1/messages";
const ANON_DE_TESTE = "anon-teste";
const CHAVE_ANTHROPIC_DE_TESTE = "sk-ant-teste";
const ANON_CORRETA = "anon-correta";
const REF_PRODUCAO_FIXA = /rwnzggjxhxnfrhstbxkm/;
const PERGUNTA_VALIDA = { pergunta: "Como estão as vendas?", resumoDados: "vendas: 100" };

/** POST autenticado (ou sem cabeçalho de autorização quando `token` é vazio). */
function criarRequisicao(corpo, { token = "jwt-usuario" } = {}) {
  return {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: corpo,
  };
}

/** Resposta no estilo Express: status() encadeável e json() que guarda o corpo em _body. */
function criarResposta() {
  return {
    statusCode: 200,
    _body: null,
    status(codigo) { this.statusCode = codigo; return this; },
    json(conteudo) { this._body = conteudo; return this; },
  };
}

/** Faz a pergunta padrão ao handler com o fetch global trocado por `fetchFalso`. */
async function perguntarAoCopiloto(fetchFalso) {
  vi.stubGlobal("fetch", fetchFalso);
  const resposta = criarResposta();
  await handler(criarRequisicao(PERGUNTA_VALIDA), resposta);
  return resposta;
}

const respostaJson = (conteudo) => ({ ok: true, json: async () => conteudo });

/** Ambiente com URL, anon key e (opcionalmente) service role do HML fictício. */
function configurarSupabase({ comServiceRole = false } = {}) {
  process.env.SUPABASE_URL = URL_HML;
  process.env.SUPABASE_ANON_KEY = ANON_DE_TESTE;
  if (comServiceRole) process.env.SUPABASE_SERVICE_ROLE_KEY = "service-teste";
}

/** Linha de tab_usuarios de um usuário comum (não super admin) da loja 10. */
const usuarioDaLoja = (campos) => ({ loja_id: 10, super_admin: false, ativo: true, ...campos });

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = CHAVE_ANTHROPIC_DE_TESTE;
  for (const nome of VARIAVEIS_SUPABASE) delete process.env[nome];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const nome of ["ANTHROPIC_API_KEY", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) {
    delete process.env[nome];
  }
});

describe("copiloto-ia: falha fechada sem configuração do Supabase", () => {
  it("sem URL e sem anon key: não chama fetch e responde 401 genérico", async () => {
    const fetchFalso = vi.fn();

    const resposta = await perguntarAoCopiloto(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(401);
    expect(resposta._body.error).not.toMatch(/SUPABASE|rwnzggjxhxnfrhstbxkm/i);
  });

  it("com URL e sem anon key: não chama fetch", async () => {
    process.env.SUPABASE_URL = URL_HML;
    const fetchFalso = vi.fn();

    const resposta = await perguntarAoCopiloto(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(401);
  });

  it("com anon key e sem URL: não chama fetch", async () => {
    process.env.SUPABASE_ANON_KEY = ANON_DE_TESTE;
    const fetchFalso = vi.fn();

    const resposta = await perguntarAoCopiloto(fetchFalso);

    expect(fetchFalso).not.toHaveBeenCalled();
    expect(resposta.statusCode).toBe(401);
  });
});

describe("copiloto-ia: precedência das variáveis de configuração", () => {
  it("usa SUPABASE_URL e SUPABASE_ANON_KEY, nunca as variantes VITE_*", async () => {
    const urlCorreta = "https://hml-correta.supabase.co";
    process.env.SUPABASE_URL = urlCorreta;
    process.env.VITE_SUPABASE_URL = "https://vite-nao-deve-ser-usada.supabase.co";
    process.env.SUPABASE_ANON_KEY = ANON_CORRETA;
    process.env.VITE_SUPABASE_ANON_KEY = "anon-nao-deve-ser-usada";

    const chamadas = [];
    const fetchFalso = vi.fn(async (urlChamada, opcoes = {}) => {
      const url = String(urlChamada);
      chamadas.push({ url, apikey: opcoes.headers?.apikey });
      if (url === `${urlCorreta}/auth/v1/user`) return respostaJson({ id: "u1" });
      // As rotas da Anthropic e do REST não são simuladas aqui: só importa a chamada de sessão.
      return { ok: false, status: 500, json: async () => ({}) };
    });

    await perguntarAoCopiloto(fetchFalso);

    const chamadaDeSessao = chamadas.find((chamada) => chamada.url === `${urlCorreta}/auth/v1/user`);
    expect(chamadaDeSessao).toBeTruthy();
    expect(chamadaDeSessao.apikey).toBe(ANON_CORRETA);
    expect(chamadas.some((chamada) => chamada.url.includes("vite-nao-deve-ser-usada"))).toBe(false);
  });
});

describe("copiloto-ia: loja e perfil são resolvidos sempre no servidor", () => {
  it("sem SUPABASE_SERVICE_ROLE_KEY não resolve loja/perfil e falha fechado com 403", async () => {
    configurarSupabase();
    const fetchFalso = vi.fn(async (urlChamada) => {
      const url = String(urlChamada);
      if (url === `${URL_HML}/auth/v1/user`) return respostaJson({ id: "u1", email: "gestor@teste.com" });
      throw new Error(`Unmocked fetch: ${url}`);
    });

    const resposta = await perguntarAoCopiloto(fetchFalso);

    expect(resposta.statusCode).toBe(403);
  });

  it("perfil sem ferramentas liberadas (ex.: Cliente) nunca chama a Anthropic", async () => {
    configurarSupabase({ comServiceRole: true });
    const fetchFalso = vi.fn(async (urlChamada) => {
      const url = String(urlChamada);
      if (url === `${URL_HML}/auth/v1/user`) return respostaJson({ id: "u1", email: "cliente@teste.com" });
      if (url.startsWith(`${URL_HML}/rest/v1/tab_usuarios`)) {
        return respostaJson([usuarioDaLoja({ id: 2, perfil: "Cliente", nome: "Cliente Teste" })]);
      }
      throw new Error(`Unmocked fetch: ${url}`);
    });

    const resposta = await perguntarAoCopiloto(fetchFalso);

    expect(resposta.statusCode).toBe(200);
    expect(resposta._body.restrito).toBe(true);
    expect(fetchFalso).not.toHaveBeenCalledWith(URL_ANTHROPIC, expect.anything());
  });
});

describe("copiloto-ia: configuração válida segue funcionando (sessão, loja e IA)", () => {
  it("com Supabase e Anthropic configurados, resolve a loja do Gestor e devolve resultado estruturado", async () => {
    configurarSupabase({ comServiceRole: true });

    let totalChamadasAnthropic = 0;
    const fetchFalso = vi.fn(async (urlChamada) => {
      const url = String(urlChamada);
      if (url === `${URL_HML}/auth/v1/user`) return respostaJson({ id: "u1", email: "gestor@teste.com" });
      if (url.startsWith(`${URL_HML}/rest/v1/tab_usuarios`)) {
        return respostaJson([usuarioDaLoja({ id: 1, perfil: "Gestor", nome: "Gestor Teste" })]);
      }
      if (url === URL_ANTHROPIC) {
        totalChamadasAnthropic += 1;
        if (totalChamadasAnthropic === 1) {
          // Primeira rodada (coleta): a IA decide não chamar nenhuma ferramenta.
          return respostaJson({ model: "claude-haiku-5-5", content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" });
        }
        // Chamada final: resposta estruturada forçada.
        return respostaJson({
          model: "claude-haiku-5-5",
          content: [{
            type: "tool_use",
            name: "responder_gestor",
            input: {
              summary: "ok", evidence: [], diagnosis: "d", recommendations: [],
              impact: "i", confidence: "alta", limitations: [],
            },
          }],
        });
      }
      throw new Error(`Unmocked fetch: ${url}`);
    });

    const resposta = await perguntarAoCopiloto(fetchFalso);

    expect(resposta.statusCode).toBe(200);
    expect(resposta._body.resultado.summary).toBe("ok");
    expect(totalChamadasAnthropic).toBe(2);
  });
});

describe("copiloto-ia: sem credenciais fixas de produção", () => {
  it("o código-fonte não traz a URL fixa nem a anon key fixa de produção", async () => {
    const modulo = await import("node:fs");
    const codigoFonte = modulo.readFileSync(new URL("../../api/copiloto-ia.js", import.meta.url), "utf8");
    expect(codigoFonte).not.toMatch(REF_PRODUCAO_FIXA);
    // O JWT completo da chave anon antiga não pode mais existir no fonte.
    expect(codigoFonte).not.toMatch(/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.eyJpc3MiOiJzdXBhYmFzZSI/);
  });
});
