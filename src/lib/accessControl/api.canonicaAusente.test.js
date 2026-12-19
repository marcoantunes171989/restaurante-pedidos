// @vitest-environment jsdom
// Produção sem a cadeia PDB: as RPCs app_canonical_session_* não existem (PGRST202).
// A admissão canônica ausente não pode impedir a sessão de acesso legada, mas só ela.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("../supabase.js", () => ({ supabase: { rpc: (...a) => rpc(...a) } }));

const CHAVE = "pp_access_session_token";
const MSG = "Este dispositivo está bloqueado. Procure o canal de suporte para auxiliar com o acesso.";
const MEIA_HORA_MS = 30 * 60 * 1000;

/** O erro real que a produção devolve (HTTP 404) para a função canônica inexistente. */
const naoExiste = (funcao) => ({
  data: null,
  error: {
    code: "PGRST202",
    message: `Could not find the function public.${funcao}(p_client_instance_id) in the schema cache`,
    details: `Searched for the function public.${funcao} with parameter p_client_instance_id, but no matches were found in the schema cache.`,
  },
});

const ADMITIDO = { data: { ok: true, code: "SESSION_ADMISSION_ALLOWED" }, error: null };

/** Cada teste usa uma cópia nova do módulo: a memória da ausência é estado do módulo. */
async function carregar() {
  vi.resetModules();
  return import("./api.js");
}

/** Responde cada RPC pelo nome; o que não estiver no mapa devolve `{ data: null, error: null }`. */
function respostas(mapa) {
  rpc.mockImplementation(async (nome) => {
    const r = mapa[nome];
    return typeof r === "function" ? r() : (r ?? { data: null, error: null });
  });
}
const nomes = () => rpc.mock.calls.map((c) => c[0]);
const vezesQue = (nome) => nomes().filter((n) => n === nome).length;

const CANONICAS_AUSENTES = {
  app_canonical_session_start: naoExiste("app_canonical_session_start"),
  app_canonical_session_heartbeat: naoExiste("app_canonical_session_heartbeat"),
  app_canonical_session_close: naoExiste("app_canonical_session_close"),
};

beforeEach(() => {
  rpc.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem("pp_device_id", "dev-1");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("admissão canônica ausente no banco", () => {
  it("a admissão libera e a sessão legada é aberta (era aqui que a produção parava)", async () => {
    const api = await carregar();
    respostas({ ...CANONICAS_AUSENTES, app_sessao_iniciar: { data: "sess-1", error: null } });
    expect(await api.iniciarSessaoAcesso()).toBe("sess-1");
    expect(nomes()).toEqual(["app_canonical_session_start", "app_sessao_iniciar"]);
  });

  it("devolve a admissão como liberada, sem dados de sessão canônica", async () => {
    const api = await carregar();
    respostas(CANONICAS_AUSENTES);
    expect(await api.admitirSessaoCanonica()).toEqual({
      ok: true, code: "CANONICAL_UNAVAILABLE", sessionId: null, status: null, expiresAt: null, surface: null,
    });
  });

  it("aparelho bloqueado continua barrando, pela sessão legada", async () => {
    const api = await carregar();
    respostas({ ...CANONICAS_AUSENTES, app_sessao_iniciar: { data: null, error: { message: "DEVICE_BLOCKED" } } });
    await expect(api.iniciarSessaoAcesso()).rejects.toMatchObject({ code: "DEVICE_BLOCKED", message: MSG });
  });

  it("o heartbeat segue para o legado e a sessão vale como ativa", async () => {
    const api = await carregar();
    sessionStorage.setItem(CHAVE, "t");
    respostas({ ...CANONICAS_AUSENTES, app_sessao_heartbeat: { data: "active", error: null } });
    expect(await api.heartbeatSessaoAcesso()).toEqual({ status: "active", alive: true });
    expect(nomes()).toEqual(["app_canonical_session_heartbeat", "app_sessao_heartbeat"]);
  });

  it("ao sair, fecha só a sessão legada e limpa o token", async () => {
    const api = await carregar();
    sessionStorage.setItem(CHAVE, "t");
    respostas({ ...CANONICAS_AUSENTES, app_sessao_encerrar: { data: 1, error: null } });
    expect(await api.encerrarSessaoAcesso()).toBe(true);
    expect(nomes()).toEqual(["app_canonical_session_close", "app_sessao_encerrar"]);
    expect(sessionStorage.getItem(CHAVE)).toBeNull();
  });

  it("encerrar a canônica ausente é idempotente e não é erro", async () => {
    const api = await carregar();
    sessionStorage.setItem(CHAVE, "t");
    respostas(CANONICAS_AUSENTES);
    expect(await api.encerrarSessaoCanonica()).toEqual({ ok: true, code: "CANONICAL_UNAVAILABLE", idempotent: true });
  });
});

describe("memória da ausência (não repete o 404 a cada pulso)", () => {
  it("descobre uma vez e as outras chamadas canônicas nem saem", async () => {
    const api = await carregar();
    sessionStorage.setItem(CHAVE, "t");
    respostas({
      ...CANONICAS_AUSENTES,
      app_sessao_iniciar: { data: "s", error: null },
      app_sessao_heartbeat: { data: "active", error: null },
      app_sessao_encerrar: { data: 1, error: null },
    });
    await api.iniciarSessaoAcesso();
    await api.heartbeatSessaoAcesso();
    await api.heartbeatSessaoAcesso();
    await api.encerrarSessaoAcesso();
    expect(vezesQue("app_canonical_session_start")).toBe(1);
    expect(vezesQue("app_canonical_session_heartbeat")).toBe(0);
    expect(vezesQue("app_canonical_session_close")).toBe(0);
    expect(vezesQue("app_sessao_heartbeat")).toBe(2);
  });

  it("passada a validade tenta de novo e passa a usar a canônica se ela já existir", async () => {
    const api = await carregar();
    sessionStorage.setItem(CHAVE, "t");
    respostas({ ...CANONICAS_AUSENTES, app_sessao_heartbeat: { data: "active", error: null } });
    await api.heartbeatSessaoAcesso();
    await api.heartbeatSessaoAcesso();
    expect(vezesQue("app_canonical_session_heartbeat")).toBe(1);

    vi.setSystemTime(Date.now() + MEIA_HORA_MS - 1000);
    await api.heartbeatSessaoAcesso();
    expect(vezesQue("app_canonical_session_heartbeat")).toBe(1);

    vi.setSystemTime(Date.now() + 2000);
    respostas({
      app_canonical_session_heartbeat: { data: { ok: false, code: "SESSION_EXPIRED" }, error: null },
    });
    expect(await api.heartbeatSessaoAcesso()).toEqual({ status: "expired", alive: false, code: "SESSION_EXPIRED" });
    expect(vezesQue("app_canonical_session_heartbeat")).toBe(2);
  });
});

describe("só a função inexistente falha aberta; o resto continua recusando", () => {
  it.each([
    ["PGRST202 de outra função", { code: "PGRST202", message: "Could not find the function public.app_outra_coisa(x) in the schema cache" }],
    ["função canônica com outro código (42883)", { code: "42883", message: "function app_canonical_session_start(text) does not exist" }],
    ["404 sem código do PostgREST", { message: "Not Found app_canonical_session_start" }],
    ["erro do servidor", { code: "XX000", message: "boom app_canonical_session_start" }],
    ["manutenção", { message: "MAINTENANCE_LOGIN_LOCKED" }],
  ])("%s", async (_nome, error) => {
    const api = await carregar();
    respostas({ app_canonical_session_start: { data: null, error }, app_sessao_iniciar: { data: "s", error: null } });
    expect((await api.admitirSessaoCanonica()).ok).toBe(false);
    expect(await api.iniciarSessaoAcesso().catch(() => "lançou")).not.toBe("s");
    expect(nomes()).not.toContain("app_sessao_iniciar");
  });

  it("um erro comum não é lembrado como ausência: a próxima admissão consulta a canônica", async () => {
    const api = await carregar();
    respostas({ app_canonical_session_start: { data: null, error: { code: "XX000", message: "boom" } } });
    await api.admitirSessaoCanonica();
    await api.admitirSessaoCanonica();
    expect(vezesQue("app_canonical_session_start")).toBe(2);
  });

  it("o heartbeat com erro comum não segue como se a canônica não existisse", async () => {
    const api = await carregar();
    sessionStorage.setItem(CHAVE, "t");
    respostas({
      app_canonical_session_heartbeat: { data: null, error: { code: "XX000", message: "boom" } },
      app_sessao_heartbeat: { data: "active", error: null },
    });
    await api.heartbeatSessaoAcesso();
    await api.heartbeatSessaoAcesso();
    expect(vezesQue("app_canonical_session_heartbeat")).toBe(2);
  });

  it("canônica existente continua mandando: admissão negada não abre a sessão legada", async () => {
    const api = await carregar();
    respostas({
      app_canonical_session_start: { data: { ok: false, code: "SESSION_FORBIDDEN" }, error: null },
      app_sessao_iniciar: { data: "s", error: null },
    });
    expect(await api.iniciarSessaoAcesso()).toBeNull();
    expect(nomes()).toEqual(["app_canonical_session_start"]);
  });

  it("canônica existente e liberando: abre a sessão legada como sempre", async () => {
    const api = await carregar();
    respostas({ app_canonical_session_start: ADMITIDO, app_sessao_iniciar: { data: "s", error: null } });
    expect(await api.iniciarSessaoAcesso()).toBe("s");
    expect(nomes()).toEqual(["app_canonical_session_start", "app_sessao_iniciar"]);
  });
});
