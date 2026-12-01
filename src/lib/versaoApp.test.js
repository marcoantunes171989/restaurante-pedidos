// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { versaoPublicada, versaoDesatualizada, versaoRodando, forcarAtualizacaoApp } from "./versaoApp.js";

describe("versão do sistema: aba antiga x versão publicada", () => {
  it("lê o APP_VERSION do sw.js sem cache", async () => {
    const fetchFn = vi.fn(async () => ({ text: async () => 'const BUILD_TIME = "1"; const APP_VERSION   = "0e20b7a";' }));
    expect(await versaoPublicada(fetchFn)).toBe("0e20b7a");
    expect(fetchFn).toHaveBeenCalledWith("/sw.js", { cache: "no-store" });
  });
  it("sw.js sem carimbo (placeholder), vazio ou erro de rede: não afirma nada", async () => {
    expect(await versaoPublicada(async () => ({ text: async () => 'const APP_VERSION = "__APP_VERSION__";' }))).toBeNull();
    expect(await versaoPublicada(async () => ({ text: async () => "" }))).toBeNull();
    expect(await versaoPublicada(async () => { throw new Error("offline"); })).toBeNull();
  });
  it("acusa só quando as versões existem e são diferentes; 'local' nunca incomoda", () => {
    expect(versaoDesatualizada("ab5e177", "0e20b7a")).toBe(true);
    expect(versaoDesatualizada("0e20b7a", "0e20b7a")).toBe(false);
    expect(versaoDesatualizada("local", "0e20b7a")).toBe(false);
    expect(versaoDesatualizada("ab5e177", null)).toBe(false);
  });
  it("a versão rodando é um texto (commit no build, 'local' fora dele)", () => { expect(typeof versaoRodando()).toBe("string"); expect(versaoRodando().length).toBeGreaterThan(0); });
});

describe("forçar atualização: SW em espera assume, caches somem, a aba recarrega", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("avisa o SW em espera (SKIP_WAITING), apaga os caches e recarrega a URL atual", async () => {
    const skipWaiting = vi.fn();
    const getRegistration = vi.fn(async () => ({ waiting: { postMessage: skipWaiting } }));
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration } });
    const chavesCache = ["pedido-prime-1"];
    const deleteCache = vi.fn(async () => true);
    const caches = { keys: vi.fn(async () => chavesCache), delete: deleteCache };
    vi.stubGlobal("caches", caches);
    const replace = vi.fn();
    vi.stubGlobal("window", { caches, location: { href: "https://homologacao.pedidoprime.com.br/app/caixa", replace } });

    await forcarAtualizacaoApp();

    expect(skipWaiting).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(deleteCache).toHaveBeenCalledWith("pedido-prime-1");
    expect(replace).toHaveBeenCalledTimes(1);
    const url = replace.mock.calls[0][0];
    expect(url).toContain("https://homologacao.pedidoprime.com.br/app/caixa");
    expect(url).toContain("atualizar=");
  });

  it("sem Service Worker nem Cache API: ainda assim recarrega (nunca trava o operador)", async () => {
    vi.stubGlobal("navigator", {});
    const replace = vi.fn();
    vi.stubGlobal("window", { location: { href: "https://homologacao.pedidoprime.com.br/app/caixa", replace } });

    await forcarAtualizacaoApp();

    expect(replace).toHaveBeenCalledTimes(1);
  });
});
