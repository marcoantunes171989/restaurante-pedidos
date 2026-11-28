/* global process */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buscarMetricasDoProprioBanco } from "./db-metrics.js";

const HML_URL = "https://zzixvyspwszewhxzusot.supabase.co";
const PROD_URL = "https://rwnzggjxhxnfrhstbxkm.supabase.co";

describe("db-metrics — buscarMetricasDoProprioBanco", () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-service-teste";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SUPABASE_URL;
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it("detecta o ambiente HML pelo project-ref do SUPABASE_URL e normaliza o retorno", async () => {
    process.env.SUPABASE_URL = HML_URL;
    const fn = vi.fn(async (url, opts) => {
      expect(String(url)).toBe(`${HML_URL}/rest/v1/rpc/app_db_metricas`);
      expect(opts.headers.apikey).toBe("chave-service-teste");
      return {
        ok: true,
        json: async () => ({ ok: true, tamanhoBytes: 1000, conexoesAtivas: 2, conexoesMax: 100, tabelas: 40, uptimeSegundos: 60, usuariosOnline: 1, medidoEm: "2026-01-01T00:00:00.000Z" }),
      };
    });
    vi.stubGlobal("fetch", fn);
    const r = await buscarMetricasDoProprioBanco();
    expect(r).toEqual({ ok: true, ambiente: "homologacao", tamanhoBytes: 1000, conexoesAtivas: 2, conexoesMax: 100, tabelas: 40, uptimeSegundos: 60, usuariosOnline: 1, medidoEm: "2026-01-01T00:00:00.000Z" });
  });

  it("detecta o ambiente PROD pelo project-ref do SUPABASE_URL", async () => {
    process.env.SUPABASE_URL = PROD_URL;
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, tamanhoBytes: 2000, conexoesAtivas: 5, conexoesMax: 200, tabelas: 60, uptimeSegundos: 7200, usuariosOnline: 0, medidoEm: "2026-01-01T00:00:00.000Z" }),
    })));
    const r = await buscarMetricasDoProprioBanco();
    expect(r).toMatchObject({ ok: true, ambiente: "producao", tamanhoBytes: 2000, usuariosOnline: 0 });
  });

  it("fail-closed sem URL reconhecida ou sem service role — nunca chama fetch", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.VITE_SUPABASE_URL;
    const fn = vi.fn();
    vi.stubGlobal("fetch", fn);
    expect(await buscarMetricasDoProprioBanco()).toEqual({ ok: false, error: "METRICS_NOT_CONFIGURED" });
    expect(fn).not.toHaveBeenCalled();

    process.env.SUPABASE_URL = "https://outro-projeto-qualquer.supabase.co";
    expect(await buscarMetricasDoProprioBanco()).toEqual({ ok: false, error: "METRICS_NOT_CONFIGURED" });
    expect(fn).not.toHaveBeenCalled();

    process.env.SUPABASE_URL = HML_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(await buscarMetricasDoProprioBanco()).toEqual({ ok: false, error: "METRICS_NOT_CONFIGURED" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("resposta ok:false, erro http ou erro de rede vira METRICAS_INDISPONIVEIS, nunca lança", async () => {
    process.env.SUPABASE_URL = HML_URL;
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    expect(await buscarMetricasDoProprioBanco()).toEqual({ ok: false, error: "METRICAS_INDISPONIVEIS" });

    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ ok: false }) })));
    expect(await buscarMetricasDoProprioBanco()).toEqual({ ok: false, error: "METRICAS_INDISPONIVEIS" });

    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network"); }));
    expect(await buscarMetricasDoProprioBanco()).toEqual({ ok: false, error: "METRICAS_INDISPONIVEIS" });
  });
});
