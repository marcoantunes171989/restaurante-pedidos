/* global process */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  desligarManutencaoProd,
  ligarManutencaoProd,
  prodManutencaoConfigurado,
} from "./release-prod-manutencao.js";

describe("release-prod-manutencao — liga/desliga manutenção no PROD (RELEASE-AUTO-08)", () => {
  const PROD_URL = "https://prod-x.supabase.co";

  beforeEach(() => {
    process.env.SUPABASE_PROD_URL = PROD_URL;
    process.env.SUPABASE_PROD_ANON_KEY = "anon-chave-teste";
    process.env.RELEASE_PROD_MANUTENCAO_KEY = "chave-manutencao-teste-0123456789abcdef0123456789";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SUPABASE_PROD_URL;
    delete process.env.SUPABASE_PROD_ANON_KEY;
    delete process.env.RELEASE_PROD_MANUTENCAO_KEY;
  });

  it("prodManutencaoConfigurado exige anon key e chave com 32+ caracteres", () => {
    expect(prodManutencaoConfigurado()).toBe(true);
    delete process.env.RELEASE_PROD_MANUTENCAO_KEY;
    expect(prodManutencaoConfigurado()).toBe(false);
  });

  it("ligarManutencaoProd chama a RPC certa com mensagem calorosa e minutos", async () => {
    const fn = vi.fn(async (url, opts) => {
      expect(String(url)).toBe(`${PROD_URL}/rest/v1/rpc/app_release_manutencao_ligar`);
      const body = JSON.parse(opts.body);
      expect(body.p_minutos).toBe(5);
      expect(body.p_mensagem).toMatch(/volta sozinho/);
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal("fetch", fn);
    const r = await ligarManutencaoProd();
    expect(r).toEqual({ ok: true });
  });

  it("desligarManutencaoProd chama a RPC de desligar", async () => {
    const fn = vi.fn(async (url) => {
      expect(String(url)).toBe(`${PROD_URL}/rest/v1/rpc/app_release_manutencao_desligar`);
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal("fetch", fn);
    const r = await desligarManutencaoProd();
    expect(r).toEqual({ ok: true });
  });

  it("fail-soft: sem configuração, nunca chama fetch e devolve ok:false", async () => {
    delete process.env.RELEASE_PROD_MANUTENCAO_KEY;
    const fn = vi.fn();
    vi.stubGlobal("fetch", fn);
    const r = await ligarManutencaoProd();
    expect(r).toEqual({ ok: false, error: "PROD_MANUTENCAO_NOT_CONFIGURED" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("erro de rede vira PROD_MANUTENCAO_UNAVAILABLE, nunca lança", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network"); }));
    const r = await desligarManutencaoProd();
    expect(r).toEqual({ ok: false, error: "PROD_MANUTENCAO_UNAVAILABLE" });
  });
});
