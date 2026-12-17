// @vitest-environment jsdom
// Caracterização: bloqueio de aparelho, admissão, ciclo da sessão legada e login negado.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("../supabase.js", () => ({ supabase: { rpc: (...a) => rpc(...a) } }));

const api = await import("./api.js");
const CHAVE = "pp_access_session_token";
const MSG = "Este dispositivo está bloqueado. Procure o canal de suporte para auxiliar com o acesso.";

/** Responde cada RPC pelo nome; o que não estiver no mapa devolve `{ data: null, error: null }`. */
function respostas(mapa) {
  rpc.mockImplementation(async (nome) => {
    const r = mapa[nome];
    return typeof r === "function" ? r() : (r ?? { data: null, error: null });
  });
}
const nomes = () => rpc.mock.calls.map((c) => c[0]);

beforeEach(() => {
  rpc.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem("pp_device_id", "dev-1");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("token da sessão", () => {
  it("cria uma vez, reaproveita e limpa", () => {
    const t = api.obterSessionToken();
    expect(t).toMatch(/^[0-9a-f-]{36}$/);
    expect(sessionStorage.getItem(CHAVE)).toBe(t);
    expect(api.obterSessionToken()).toBe(t);
    api.limparSessionToken();
    expect(sessionStorage.getItem(CHAVE)).toBeNull();
  });

  it("sem sessionStorage devolve um token novo a cada chamada", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("x"); });
    const a = api.obterSessionToken();
    const b = api.obterSessionToken();
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(a).not.toBe(b);
  });

  it("sem crypto.randomUUID usa o formato v4 de reserva", () => {
    vi.stubGlobal("crypto", {});
    expect(api.obterSessionToken()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("verificarDispositivoBloqueado", () => {
  it("sem aparelho não consulta nada", async () => {
    expect(await api.verificarDispositivoBloqueado("")).toEqual({ blocked: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("usa o id estável por padrão e normaliza o retorno", async () => {
    respostas({ app_dispositivo_esta_bloqueado: { data: { blocked: "true", motivo: "roubo" }, error: null } });
    expect(await api.verificarDispositivoBloqueado()).toEqual({ blocked: true, motivo: "roubo", mensagem: MSG });
    expect(rpc).toHaveBeenCalledWith("app_dispositivo_esta_bloqueado", { p_device_id: "dev-1" });
  });

  it.each([
    [{ blocked: true, mensagem: "m" }, { blocked: true, motivo: null, mensagem: "m" }],
    [{ blocked: false }, { blocked: false, motivo: null, mensagem: MSG }],
    [{ blocked: 1 }, { blocked: false, motivo: null, mensagem: MSG }],
    [null, { blocked: false, motivo: null, mensagem: MSG }],
  ])("dados %j", async (data, esperado) => {
    respostas({ app_dispositivo_esta_bloqueado: { data, error: null } });
    expect(await api.verificarDispositivoBloqueado("d")).toEqual(esperado);
  });

  it("erro do banco não bloqueia e avisa", async () => {
    respostas({ app_dispositivo_esta_bloqueado: { data: null, error: { message: "boom" } } });
    expect(await api.verificarDispositivoBloqueado("d")).toEqual({ blocked: false });
    expect(console.warn).toHaveBeenCalledWith("[access-control] check bloqueio:", "boom");
  });
});

describe("admitirSessaoCanonica", () => {
  it("manda token, aparelho e a superfície (informada ou deduzida da aba)", async () => {
    respostas({ app_canonical_session_start: { data: { ok: true, code: "SESSION_ADMISSION_ALLOWED", session_id: "s", status: "active", expires_at: "e", surface: "PDV" }, error: null } });
    const r = await api.admitirSessaoCanonica({ tab: "cashier" });
    expect(r).toEqual({ ok: true, code: "SESSION_ADMISSION_ALLOWED", sessionId: "s", status: "active", expiresAt: "e", surface: "PDV" });
    expect(rpc).toHaveBeenCalledWith("app_canonical_session_start", {
      p_client_instance_id: sessionStorage.getItem(CHAVE), p_device_id: "dev-1", p_surface: "PDV",
    });
    await api.admitirSessaoCanonica({ surface: "TABLET", tab: "admin" });
    expect(rpc.mock.calls[1][1].p_surface).toBe("TABLET");
  });

  it.each([
    [{ message: "MAINTENANCE_LOGIN_LOCKED x" }, { ok: false, code: "MAINTENANCE_LOGIN_LOCKED" }],
    [{ message: "Device_Blocked" }, { ok: false, code: "DEVICE_BLOCKED" }],
    [{ message: "outro" }, { ok: false, code: "SESSION_FORBIDDEN", error: "outro" }],
    [{ code: "42" }, { ok: false, code: "SESSION_FORBIDDEN", error: "42" }],
    [{}, { ok: false, code: "SESSION_FORBIDDEN", error: "" }],
  ])("erro %j", async (error, esperado) => {
    respostas({ app_canonical_session_start: { data: null, error } });
    expect(await api.admitirSessaoCanonica()).toEqual(esperado);
  });

  it.each([
    [{ ok: true }, { ok: true, code: "SESSION_ADMISSION_ALLOWED" }],
    [{ ok: true, code: "OUTRO" }, { ok: false, code: "OUTRO" }],
    [{ ok: "true", code: "SESSION_ADMISSION_ALLOWED" }, { ok: false, code: "SESSION_ADMISSION_ALLOWED" }],
    [{}, { ok: false, code: "SESSION_FORBIDDEN" }],
    ["texto", { ok: false, code: "SESSION_FORBIDDEN" }],
    [null, { ok: false, code: "SESSION_FORBIDDEN" }],
  ])("dados %j", async (data, esperado) => {
    respostas({ app_canonical_session_start: { data, error: null } });
    expect(await api.admitirSessaoCanonica()).toMatchObject({ sessionId: null, status: null, expiresAt: null, surface: null, ...esperado });
  });
});

describe("surfaceDaSessaoAtual", () => {
  it("aba > caminho informado > caminho da janela", () => {
    expect(api.surfaceDaSessaoAtual({ tab: "tablet", pathname: "/app/caixa" })).toBe("TABLET");
    expect(api.surfaceDaSessaoAtual({ pathname: "/app/caixa" })).toBe("PDV");
    expect(api.surfaceDaSessaoAtual({ pathname: "" })).toBe("ADMIN");
    expect(api.surfaceDaSessaoAtual()).toBe("ADMIN");
    window.history.pushState({}, "", "/operacional/x");
    expect(api.surfaceDaSessaoAtual()).toBe("OPERACIONAL");
    window.history.pushState({}, "", "/");
  });
});

describe("heartbeat e encerramento canônicos", () => {
  it("sem token", async () => {
    expect(await api.heartbeatSessaoCanonica()).toEqual({ ok: false, code: "SESSION_NOT_FOUND" });
    expect(await api.encerrarSessaoCanonica()).toEqual({ ok: true, code: "SESSION_CLOSED", idempotent: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("heartbeat normaliza como a admissão", async () => {
    sessionStorage.setItem(CHAVE, "t");
    respostas({ app_canonical_session_heartbeat: { data: { ok: true, code: "SESSION_ADMISSION_ALLOWED" }, error: null } });
    expect(await api.heartbeatSessaoCanonica()).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledWith("app_canonical_session_heartbeat", { p_client_instance_id: "t" });
  });

  it.each([
    [{ data: { ok: false, code: "X", session_id: "s", idempotent: 1 }, error: null }, { ok: false, code: "X", sessionId: "s", idempotent: true }],
    [{ data: {}, error: null }, { ok: true, code: "SESSION_CLOSED", sessionId: null, idempotent: false }],
    [{ data: null, error: null }, { ok: true, code: "SESSION_CLOSED", sessionId: null, idempotent: false }],
    [{ data: { ok: null }, error: null }, { ok: true, code: "SESSION_CLOSED", sessionId: null, idempotent: false }],
    [{ data: null, error: { message: "e" } }, { ok: false, code: "SESSION_FORBIDDEN" }],
  ])("encerrar %j", async (resposta, esperado) => {
    sessionStorage.setItem(CHAVE, "t");
    respostas({ app_canonical_session_close: resposta });
    expect(await api.encerrarSessaoCanonica()).toEqual(esperado);
    expect(rpc).toHaveBeenCalledWith("app_canonical_session_close", { p_client_instance_id: "t" });
  });

  it("ehBloqueioManutencao aceita texto, objeto e nada", () => {
    expect(api.ehBloqueioManutencao("MAINTENANCE_LOGIN_LOCKED")).toBe(true);
    expect(api.ehBloqueioManutencao({ code: "MAINTENANCE_LOGIN_LOCKED" })).toBe(true);
    expect(api.ehBloqueioManutencao({ code: "X" })).toBe(false);
    expect(api.ehBloqueioManutencao()).toBe(false);
    expect(api.ehBloqueioManutencao(null)).toBe(false);
  });
});

const ADMITIDO = { data: { ok: true, code: "SESSION_ADMISSION_ALLOWED" }, error: null };

describe("iniciarSessaoAcesso", () => {
  it("recusa mapeada para exceções com código; outras recusas devolvem null", async () => {
    respostas({ app_canonical_session_start: { data: { ok: false, code: "DEVICE_BLOCKED" }, error: null } });
    await expect(api.iniciarSessaoAcesso()).rejects.toMatchObject({ code: "DEVICE_BLOCKED", message: MSG });
    respostas({ app_canonical_session_start: { data: { ok: false, code: "MAINTENANCE_LOGIN_LOCKED" }, error: null } });
    await expect(api.iniciarSessaoAcesso()).rejects.toMatchObject({ code: "MAINTENANCE_LOGIN_LOCKED", message: "Acesso temporariamente indisponível por manutenção." });
    respostas({ app_canonical_session_start: { data: { ok: false, code: "SESSION_FORBIDDEN" }, error: null } });
    expect(await api.iniciarSessaoAcesso()).toBeNull();
    expect(nomes()).not.toContain("app_sessao_iniciar");
  });

  it("envia o aparelho e o IP da API; devolve o id da sessão", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ip: "1.1.1.1", city: "SP", region: "SP", country: "BR" }) }));
    respostas({ app_canonical_session_start: ADMITIDO, app_sessao_iniciar: { data: "sess-1", error: null } });
    expect(await api.iniciarSessaoAcesso({ loginMethod: "otp", tab: "admin" })).toBe("sess-1");
    expect(fetch).toHaveBeenCalledWith("/api/access-event", { method: "GET", cache: "no-store" });
    const args = rpc.mock.calls[1][1];
    expect(Object.keys(args)).toEqual([
      "p_session_token", "p_ip", "p_city", "p_state", "p_country", "p_device_type", "p_device_name", "p_os",
      "p_browser", "p_browser_version", "p_is_pwa", "p_user_agent", "p_login_method", "p_device_id",
    ]);
    expect(args).toMatchObject({ p_session_token: sessionStorage.getItem(CHAVE), p_ip: "1.1.1.1", p_city: "SP", p_state: "SP", p_country: "BR", p_login_method: "otp", p_device_id: "dev-1", p_is_pwa: false });
  });

  it("IP indisponível (falha, resposta ruim ou estado alternativo)", async () => {
    respostas({ app_canonical_session_start: ADMITIDO, app_sessao_iniciar: { data: "s", error: null } });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("rede")));
    await api.iniciarSessaoAcesso();
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_ip: null, p_city: null, p_state: null, p_country: null, p_login_method: "password" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await api.iniciarSessaoAcesso();
    expect(rpc.mock.calls[3][1].p_ip).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ state: "RJ" }) }));
    await api.iniciarSessaoAcesso();
    expect(rpc.mock.calls[5][1].p_state).toBe("RJ");
  });

  it("erro na sessão legada: aparelho bloqueado lança; outro erro avisa e devolve null", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    respostas({ app_canonical_session_start: ADMITIDO, app_sessao_iniciar: { data: null, error: { message: "DEVICE_BLOCKED" } } });
    await expect(api.iniciarSessaoAcesso()).rejects.toMatchObject({ code: "DEVICE_BLOCKED", message: MSG });
    respostas({ app_canonical_session_start: ADMITIDO, app_sessao_iniciar: { data: null, error: { message: "falha" } } });
    expect(await api.iniciarSessaoAcesso()).toBeNull();
    expect(console.warn).toHaveBeenCalledWith("[access-control] iniciar sessão:", "falha");
  });
});

describe("trocarContextoSessaoAcesso", () => {
  it("sem token inicia uma sessão nova pelo contexto da empresa", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    respostas({ app_canonical_session_start: ADMITIDO, app_sessao_iniciar: { data: "novo", error: null } });
    expect(await api.trocarContextoSessaoAcesso("3")).toBe("novo");
    expect(rpc.mock.calls[1][1].p_login_method).toBe("company_context");
  });

  it("sem mudança não troca o token; erro devolve null", async () => {
    sessionStorage.setItem(CHAVE, "t");
    respostas({ app_sessao_trocar_contexto: { data: { changed: false, session_id: "s" }, error: null } });
    expect(await api.trocarContextoSessaoAcesso()).toBe("s");
    expect(rpc).toHaveBeenCalledWith("app_sessao_trocar_contexto", { p_session_token: "t", p_new_session_token: expect.any(String), p_loja_id: null });
    expect(sessionStorage.getItem(CHAVE)).toBe("t");
    respostas({ app_sessao_trocar_contexto: { data: null, error: { message: "x" } } });
    expect(await api.trocarContextoSessaoAcesso(1)).toBeNull();
    respostas({ app_sessao_trocar_contexto: { data: { changed: true }, error: null } });
    expect(await api.trocarContextoSessaoAcesso(1)).toBeNull();
  });
});

describe("heartbeatSessaoAcesso", () => {
  const canonico = (data) => ({ app_canonical_session_heartbeat: { data, error: null } });

  it("sem token", async () => {
    expect(await api.heartbeatSessaoAcesso()).toEqual({ status: "missing", alive: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["MAINTENANCE_LOGIN_LOCKED", { status: "maintenance", alive: false, code: "MAINTENANCE_LOGIN_LOCKED" }],
    ["SESSION_EXPIRED", { status: "expired", alive: false, code: "SESSION_EXPIRED" }],
    ["SESSION_CLOSED", { status: "closed", alive: false, code: "SESSION_CLOSED" }],
    ["SESSION_NOT_FOUND", { status: "missing", alive: false, code: "SESSION_NOT_FOUND" }],
  ])("canônico %s encerra sem olhar a sessão legada", async (code, esperado) => {
    sessionStorage.setItem(CHAVE, "t");
    respostas(canonico({ ok: false, code }));
    expect(await api.heartbeatSessaoAcesso()).toEqual(esperado);
    expect(nomes()).toEqual(["app_canonical_session_heartbeat"]);
  });

  it.each([
    [true, { status: "active", alive: true }],
    [false, { status: "missing", alive: false }],
    ["active", { status: "active", alive: true }],
    ["closed", { status: "closed", alive: false }],
    ["qualquer", { status: "qualquer", alive: false }],
    [null, { status: "error", alive: false }],
    [7, { status: "error", alive: false }],
  ])("legado devolve %j", async (data, esperado) => {
    sessionStorage.setItem(CHAVE, "t");
    respostas({ ...canonico({ ok: true, code: "SESSION_ADMISSION_ALLOWED" }), app_sessao_heartbeat: { data, error: null } });
    expect(await api.heartbeatSessaoAcesso()).toEqual(esperado);
    expect(rpc).toHaveBeenLastCalledWith("app_sessao_heartbeat", { p_session_token: "t" });
  });

  it("erro do legado", async () => {
    sessionStorage.setItem(CHAVE, "t");
    respostas({ ...canonico({}), app_sessao_heartbeat: { data: null, error: { message: "e" } } });
    expect(await api.heartbeatSessaoAcesso()).toEqual({ status: "error", alive: false });
    expect(console.warn).toHaveBeenCalledWith("[access-control] heartbeat:", "e");
  });
});

describe("encerrarSessaoAcesso", () => {
  it("sem token não faz nada", async () => {
    expect(await api.encerrarSessaoAcesso()).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fecha canônica e legada, limpa o token e usa o tipo do evento", async () => {
    sessionStorage.setItem(CHAVE, "t");
    respostas({ app_sessao_encerrar: { data: 1, error: null } });
    expect(await api.encerrarSessaoAcesso({ eventType: "SESSION_TIMEOUT" })).toBe(true);
    expect(nomes()).toEqual(["app_canonical_session_close", "app_sessao_encerrar"]);
    expect(rpc).toHaveBeenLastCalledWith("app_sessao_encerrar", { p_session_token: "t", p_event_type: "SESSION_TIMEOUT" });
    expect(sessionStorage.getItem(CHAVE)).toBeNull();
  });

  it("padrão LOGOUT; falha da canônica é ignorada; erro do legado devolve false e ainda limpa", async () => {
    sessionStorage.setItem(CHAVE, "t");
    rpc.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce({ data: null, error: { message: "e" } });
    expect(await api.encerrarSessaoAcesso()).toBe(false);
    expect(rpc).toHaveBeenLastCalledWith("app_sessao_encerrar", { p_session_token: "t", p_event_type: "LOGOUT" });
    expect(sessionStorage.getItem(CHAVE)).toBeNull();
  });
});

describe("registrarLoginNegado", () => {
  it("posta o evento com o aparelho e nunca lança", async () => {
    const f = vi.fn().mockResolvedValue({});
    vi.stubGlobal("fetch", f);
    await api.registrarLoginNegado({ email: "a@b.c", motivo: "senha" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("/api/access-event");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    const corpo = JSON.parse(init.body);
    expect(Object.keys(corpo)).toEqual(["eventType", "email", "description", "metadata", "userAgent"]);
    expect(corpo).toMatchObject({ eventType: "LOGIN_DENIED", email: "a@b.c", description: "senha" });
    expect(Object.keys(corpo.metadata)).toEqual(["os", "browser", "deviceType"]);
    await api.registrarLoginNegado();
    expect(JSON.parse(f.mock.calls[1][1].body)).toMatchObject({ email: null, description: "Tentativa de login negada" });
    f.mockRejectedValue(new Error("x"));
    await expect(api.registrarLoginNegado()).resolves.toBeUndefined();
  });
});
