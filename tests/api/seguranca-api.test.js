// @vitest-environment node
// Auditoria de segurança: assinatura do QZ, limite de login, respostas a anônimo e boleto por loja.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import process from "node:process";
import { generateKeyPairSync, createVerify } from "node:crypto";
import accessEvent from "../../api/access-event.js";
import loginBanco from "../../api/login-banco.js";
import analytics from "../../api/landing-analytics.js";
import fiscalEmitir from "../../api/fiscal-emitir.js";

vi.mock("../../server/boleto/coraClient.js", () => ({
  coraConfigurado: () => true,
  emitirBoletoCora: vi.fn(async () => ({ id: "b1", url: "u" })),
}));
const { emitirBoletoCora } = await import("../../server/boleto/coraClient.js");

const resposta = (dados, status = 200) => ({
  ok: status < 300, status,
  json: async () => dados,
  text: async () => (typeof dados === "string" ? dados : JSON.stringify(dados)),
});

async function chamar(handler, { method = "POST", body, headers = {}, query = {} } = {}) {
  const res = { statusCode: 200, corpo: "", cabecalhos: {} };
  res.setHeader = (k, v) => { res.cabecalhos[k] = v; };
  res.end = (b) => { res.corpo = b || ""; };
  await handler({ method, headers, body, query }, res);
  return { status: res.statusCode, json: res.corpo ? JSON.parse(res.corpo) : null, cabecalhos: res.cabecalhos };
}

let chamadas;
function banco(rotas) {
  vi.stubGlobal("fetch", vi.fn(async (url, init = {}) => {
    chamadas.push({ url: String(url), init });
    const rota = Object.keys(rotas).find((trecho) => String(url).includes(trecho));
    if (!rota) throw new Error(`fetch não previsto: ${url}`);
    const r = rotas[rota];
    return typeof r === "function" ? r(init) : resposta(r);
  }));
}

beforeEach(() => {
  chamadas = [];
  process.env.SUPABASE_URL = "https://test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-servico";
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  delete process.env.QZ_PRIVATE_KEY_PEM;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("qz-sign só para usuário logado e ativo", () => {
  const resumo = "a".repeat(64);
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const assinar = (toSign, token = "tk") => chamar(accessEvent, {
    query: { scope: "qz-sign" }, body: { toSign }, headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  const cadastro = (usuario) => {
    process.env.QZ_PRIVATE_KEY_PEM = privateKey;
    banco({ "/auth/v1/user": { email: "caixa_1@loja.com" }, "/rest/v1/tab_usuarios": usuario ? [usuario] : [] });
  };

  it("sem token → 401 sem tocar no banco", async () => {
    banco({});
    expect((await assinar(resumo, "")).status).toBe(401);
    expect(chamadas).toHaveLength(0);
  });
  it("usuário inativo ou fora do cadastro → 401", async () => {
    cadastro({ ativo: false });
    expect((await assinar(resumo)).status).toBe(401);
    cadastro(null);
    expect((await assinar(resumo)).status).toBe(401);
  });
  it("usuário ativo recebe a assinatura, e o curinga do e-mail é escapado", async () => {
    cadastro({ ativo: true });
    const r = await assinar(resumo);
    expect(r.status).toBe(200);
    expect(createVerify("RSA-SHA512").update(resumo).verify(publicKey, r.json.signature, "base64")).toBe(true);
    const consulta = chamadas.find((c) => c.url.includes("tab_usuarios"));
    expect(decodeURIComponent(consulta.url)).toContain("caixa\\_1@loja.com");
  });
  it("só assina o resumo de 64 caracteres do QZ Tray", async () => {
    cadastro({ ativo: true });
    for (const ruim of ["qualquer texto", "a".repeat(65), "z".repeat(64)]) {
      expect((await assinar(ruim)).json).toEqual({ error: "to_sign_invalid" });
    }
  });
  it("chave quebrada não devolve a mensagem interna", async () => {
    cadastro({ ativo: true });
    process.env.QZ_PRIVATE_KEY_PEM = "-----BEGIN PRIVATE KEY-----\nlixo";
    const r = await assinar(resumo);
    expect(r.status).toBe(500);
    expect(r.json).toEqual({ error: "sign_failed" });
  });
});

describe("access-event (aberto a anônimo)", () => {
  it("corta o tamanho, ignora chaves desconhecidas e não devolve o erro do banco", async () => {
    banco({ tab_access_events: () => resposta('{"message":"column secreta"}', 400) });
    const grande = "x".repeat(10000);
    const r = await chamar(accessEvent, {
      body: { eventType: "LOGIN_DENIED", route: grande, description: grande, metadata: { os: grande, via: "usuario", lixo: grande } },
    });
    expect(r.json).toEqual({ ok: false, skipped: true, error: "insert_failed" });
    const linha = JSON.parse(chamadas[0].init.body);
    expect(linha.route).toHaveLength(200);
    expect(linha.description).toHaveLength(300);
    expect(linha.metadata.os).toHaveLength(80);
    expect(Object.keys(linha.metadata)).not.toEqual(expect.arrayContaining(["via"]));
    expect(chamadas[0].init.body.length).toBeLessThan(2000);
  });
});

describe("landing-analytics (aberto a anônimo)", () => {
  it("não devolve o detalhe do banco", async () => {
    banco({ tab_landing_visits: () => resposta('{"message":"column secreta"}', 400) });
    for (const action of ["start", "heartbeat"]) {
      const r = await chamar(analytics, { body: { action, sessionId: "s1" } });
      expect(r.json).toEqual({ ok: false, code: `${action}_400` });
    }
  });
  it("limita tela e duração e aceita data ou corpo inválidos", async () => {
    banco({ tab_landing_visits: {} });
    await chamar(analytics, { body: { sessionId: "s1", screenWidth: 1e300, startedAt: "ontem" } });
    const linha = JSON.parse(chamadas[0].init.body);
    expect(linha.screen_width).toBe(100000);
    expect(Number.isNaN(Date.parse(linha.started_at))).toBe(false);
    await chamar(analytics, { body: { action: "end", sessionId: "s1", startedAt: "1990-01-01" } });
    expect(JSON.parse(chamadas[1].init.body).duration_seconds).toBe(86400);
    expect((await chamar(analytics, { body: "{quebrado" })).status).toBe(202);
  });
});

describe("login-banco: limite por IP e e-mail", () => {
  const corpo = { email: "Dono@Loja.com", senha: "senha-errada" };
  const headers = { "x-forwarded-for": "200.1.2.3, 10.0.0.1" };
  const errada = { ok: false, code: "INVALID_CREDENTIALS" };

  it("estourou o limite → 429 sem conferir a senha", async () => {
    banco({ app_login_tentativa: false });
    const r = await chamar(loginBanco, { body: corpo, headers });
    expect(r.status).toBe(429);
    expect(r.json.code).toBe("TOO_MANY_ATTEMPTS");
    expect(r.cabecalhos["Retry-After"]).toBe("900");
    expect(chamadas).toHaveLength(1);
  });
  it("manda só resumos ao banco e não zera em senha errada", async () => {
    banco({ app_login_tentativa: true, app_validar_login: errada });
    expect((await chamar(loginBanco, { body: corpo, headers })).status).toBe(401);
    const chaves = JSON.parse(chamadas[0].init.body);
    expect(chaves.p_ip).toMatch(/^[0-9a-f]{64}$/);
    expect(chaves.p_email).toMatch(/^[0-9a-f]{64}$/);
    expect(chamadas.some((c) => c.url.includes("app_login_acertou"))).toBe(false);
  });
  it("senha certa de usuário inativo zera a contagem", async () => {
    banco({ app_login_tentativa: true, app_validar_login: { ok: false, code: "INACTIVE" }, app_login_acertou: null });
    expect((await chamar(loginBanco, { body: corpo, headers })).status).toBe(403);
    expect(chamadas.some((c) => c.url.includes("app_login_acertou"))).toBe(true);
  });
  it("sem a migration 351 o login continua funcionando", async () => {
    banco({ app_login_tentativa: () => resposta({ code: "PGRST202" }, 404), app_validar_login: errada });
    expect((await chamar(loginBanco, { body: corpo, headers })).status).toBe(401);
  });
});

describe("boleto do convênio confere a loja antes de emitir", () => {
  const corpo = { acao: "boleto_convenio", fechamentoId: 5, empresaDocumento: "1", valor: 10, vencimento: "2026-12-30" };
  const pedir = () => chamar(fiscalEmitir, { body: corpo, headers: { authorization: "Bearer tk" } });
  beforeEach(() => emitirBoletoCora.mockClear());

  it("fechamento que o usuário não vê, ou de loja sem permissão → 403 e nenhum boleto", async () => {
    banco({ tab_fechamento_convenio: [] });
    expect((await pedir()).status).toBe(403);
    banco({ tab_fechamento_convenio: [{ loja_id: 7 }], app_pode_receber_pagamento: false, app_pp_gestor_da_loja: false });
    expect((await pedir()).status).toBe(403);
    expect(emitirBoletoCora).not.toHaveBeenCalled();
  });
  it("gestor da loja emite e registra", async () => {
    banco({ tab_fechamento_convenio: [{ loja_id: 7 }], app_pode_receber_pagamento: false, app_pp_gestor_da_loja: true, app_convenio_registrar_boleto: { id: 5 } });
    expect((await pedir()).status).toBe(200);
    expect(emitirBoletoCora).toHaveBeenCalledTimes(1);
  });
});
