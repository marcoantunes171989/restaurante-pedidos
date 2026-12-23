/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Contexto (22/12/2026): sessões "ativas" para sempre porque o app só avisava a saída no botão Sair.
// O aviso sai no pagehide, com `keepalive`, e o servidor dá 5 minutos de graça (F5 volta e cancela).
const authDoCliente = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  cancelar: vi.fn(),
}));
vi.mock("../supabase.js", () => ({ supabase: { auth: authDoCliente } }));

const { enviarAvisoDeSaida, instalarAvisoDeSaida, iniciarAvisoDeSaidaDaSessao, ROTA_AVISO_DE_SAIDA } = await import("./avisoSaida.js");

const CONTEXTO = { url: "https://x.supabase.co/", chaveAnonima: "anon-key", accessToken: "jwt-da-aba", sessionToken: "11111111-2222-3333-4444-555555555555" };

describe("enviarAvisoDeSaida", () => {
  it("chama a RPC com keepalive, token da sessão da aba e o JWT guardado", () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response("true")));
    expect(enviarAvisoDeSaida({ ...CONTEXTO, fetchFn })).toBe(true);
    const [url, opcoes] = fetchFn.mock.calls[0];
    expect(url).toBe(`https://x.supabase.co${ROTA_AVISO_DE_SAIDA}`);
    expect(opcoes.method).toBe("POST");
    expect(opcoes.keepalive).toBe(true);
    expect(opcoes.headers.Authorization).toBe("Bearer jwt-da-aba");
    expect(opcoes.headers.apikey).toBe("anon-key");
    expect(JSON.parse(opcoes.body)).toEqual({ p_session_token: CONTEXTO.sessionToken });
  });

  it.each(["url", "chaveAnonima", "accessToken", "sessionToken"])("sem %s não envia nada", (campo) => {
    const fetchFn = vi.fn();
    expect(enviarAvisoDeSaida({ ...CONTEXTO, [campo]: null, fetchFn })).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("nunca lança: erro de rede ou fetch que quebra viram falso/ignorado", async () => {
    expect(() => enviarAvisoDeSaida({ ...CONTEXTO, fetchFn: () => Promise.reject(new TypeError("Failed to fetch")) })).not.toThrow();
    expect(enviarAvisoDeSaida({ ...CONTEXTO, fetchFn: () => { throw new Error("boom"); } })).toBe(false);
    await Promise.resolve();
  });
});

describe("instalarAvisoDeSaida", () => {
  it("avisa no pagehide e para de avisar depois de desligado", () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response("true")));
    const desligar = instalarAvisoDeSaida({ janela: window, obterContexto: () => CONTEXTO, fetchFn });
    window.dispatchEvent(new Event("pagehide"));
    expect(fetchFn).toHaveBeenCalledTimes(1);
    desligar();
    window.dispatchEvent(new Event("pagehide"));
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("página indo para o cache de voltar/avançar (persisted) não avisa", () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response("true")));
    const desligar = instalarAvisoDeSaida({ janela: window, obterContexto: () => CONTEXTO, fetchFn });
    const evento = new Event("pagehide");
    evento.persisted = true;
    window.dispatchEvent(evento);
    expect(fetchFn).not.toHaveBeenCalled();
    desligar();
  });

  it("sem contexto (sem token ou sem login) não avisa; trocar de aba (visibilitychange) também não", () => {
    const fetchFn = vi.fn();
    const desligar = instalarAvisoDeSaida({ janela: window, obterContexto: () => null, fetchFn });
    window.dispatchEvent(new Event("pagehide"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchFn).not.toHaveBeenCalled();
    desligar();
  });
});

describe("iniciarAvisoDeSaidaDaSessao", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");
    sessionStorage.setItem("pp_access_session_token", CONTEXTO.sessionToken);
    authDoCliente.getSession.mockResolvedValue({ data: { session: { access_token: "jwt-inicial" } } });
    authDoCliente.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: authDoCliente.cancelar } } });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("true"))));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); sessionStorage.clear(); });

  it("usa o JWT mais recente (renovado) e o token da sessão desta aba ao sair", async () => {
    const desligar = iniciarAvisoDeSaidaDaSessao();
    await Promise.resolve(); await Promise.resolve();
    const aoMudarAuth = authDoCliente.onAuthStateChange.mock.calls[0][0];
    aoMudarAuth("TOKEN_REFRESHED", { access_token: "jwt-renovado" });
    window.dispatchEvent(new Event("pagehide"));
    const [, opcoes] = globalThis.fetch.mock.calls[0];
    expect(opcoes.headers.Authorization).toBe("Bearer jwt-renovado");
    expect(JSON.parse(opcoes.body).p_session_token).toBe(CONTEXTO.sessionToken);
    desligar();
  });

  it("depois de desligar, cancela a assinatura do Auth e não avisa mais", async () => {
    const desligar = iniciarAvisoDeSaidaDaSessao();
    await Promise.resolve(); await Promise.resolve();
    desligar();
    expect(authDoCliente.cancelar).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("pagehide"));
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("sem sessão do Auth (deslogado) não manda aviso", async () => {
    authDoCliente.getSession.mockResolvedValue({ data: { session: null } });
    const desligar = iniciarAvisoDeSaidaDaSessao();
    await Promise.resolve(); await Promise.resolve();
    const aoMudarAuth = authDoCliente.onAuthStateChange.mock.calls[0][0];
    aoMudarAuth("SIGNED_OUT", null);
    window.dispatchEvent(new Event("pagehide"));
    expect(globalThis.fetch).not.toHaveBeenCalled();
    desligar();
  });
});
