/* global process */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aplicarMigrationProd,
  escopoDaMigration,
  parseRollbackSql,
  prepararSqlParaAutomacao,
  prodMigrateConfigurado,
  reverterMigrationProd,
} from "./release-prod-migrate.js";

describe("parseRollbackSql — extrai o bloco -- Rollback: do cabeçalho", () => {
  it("lê rollback de uma linha só", () => {
    const sql = "create table public.x (id int);\n-- Rollback: drop table if exists public.x;\n";
    expect(parseRollbackSql(sql)).toBe("drop table if exists public.x;");
  });

  it("lê rollback em várias linhas de comentário", () => {
    const sql = [
      "create table public.x (id int);",
      "-- Rollback:",
      "--   drop function if exists public.f(text);",
      "--   drop table if exists public.x;",
      "",
      "create table public.y (id int);",
    ].join("\n");
    expect(parseRollbackSql(sql)).toBe("drop function if exists public.f(text);\ndrop table if exists public.x;");
  });

  it("devolve null quando não há bloco Rollback", () => {
    expect(parseRollbackSql("create table public.x (id int);")).toBeNull();
    expect(parseRollbackSql("")).toBeNull();
    expect(parseRollbackSql(null)).toBeNull();
  });

  it("não engole a linha de borda do cabeçalho (bug real encontrado em teste de ponta a ponta)", () => {
    const sql = [
      "-- ════════════════════════════════════",
      "--  230 — título qualquer",
      "--",
      "--  Idempotente.",
      "-- Rollback: alter table public.x drop column y;",
      "-- ════════════════════════════════════",
      "",
      "alter table public.x add column y int;",
    ].join("\n");
    expect(parseRollbackSql(sql)).toBe("alter table public.x drop column y;");
  });

  it("não reconhece 'Idempotente. Rollback:' na mesma linha — precisa estar em linha própria", () => {
    const sql = "create table public.x (id int);\n-- Idempotente. Rollback: drop table public.x;\n";
    expect(parseRollbackSql(sql)).toBeNull();
  });
});

describe("escopoDaMigration — algumas migrations não fazem sentido no PROD", () => {
  it("reconhece a marca 'Escopo-release: hml'", () => {
    const sql = "-- 230 — título\n--\n-- Escopo-release: hml\n--\n-- Rollback: drop table x;\n\nalter table x add column y int;";
    expect(escopoDaMigration(sql)).toBe("hml");
  });

  it("é 'prod' por padrão (sem marca) — comportamento de sempre do projeto", () => {
    expect(escopoDaMigration("create table public.x (id int);")).toBe("prod");
    expect(escopoDaMigration("")).toBe("prod");
    expect(escopoDaMigration(null)).toBe("prod");
  });

  it("qualquer valor diferente de 'hml' também é tratado como prod", () => {
    expect(escopoDaMigration("-- Escopo-release: producao\ncreate table x();")).toBe("prod");
  });
});

describe("prepararSqlParaAutomacao — tira begin;/commit; do contorno", () => {
  it("remove begin/commit do início e do fim", () => {
    const sql = "begin;\n\ncreate table public.x (id int);\n\ncommit;\n";
    expect(prepararSqlParaAutomacao(sql)).toBe("create table public.x (id int);");
  });

  it("não mexe em begin/end dentro de blocos do $$", () => {
    const sql = "do $$\nbegin\n  raise notice 'ok';\nend\n$$;";
    expect(prepararSqlParaAutomacao(sql)).toBe(sql);
  });

  it("é no-op quando não há begin;/commit; soltos", () => {
    const sql = "alter table public.x add column y int;";
    expect(prepararSqlParaAutomacao(sql)).toBe(sql);
  });
});

describe("aplicarMigrationProd / reverterMigrationProd — RPC no PROD", () => {
  const PROD_URL = "https://prod-x.supabase.co";

  beforeEach(() => {
    process.env.SUPABASE_PROD_URL = PROD_URL;
    process.env.SUPABASE_PROD_ANON_KEY = "anon-chave-teste";
    process.env.RELEASE_PROD_MIGRATE_KEY = "chave-migracao-teste-0123456789abcdef0123456789";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SUPABASE_PROD_URL;
    delete process.env.SUPABASE_PROD_ANON_KEY;
    delete process.env.RELEASE_PROD_MIGRATE_KEY;
  });

  it("prodMigrateConfigurado exige anon key e chave com 32+ caracteres", () => {
    expect(prodMigrateConfigurado()).toBe(true);
    delete process.env.RELEASE_PROD_MIGRATE_KEY;
    expect(prodMigrateConfigurado()).toBe(false);
  });

  it("aplicarMigrationProd chama a RPC certa e devolve ok:true", async () => {
    const fn = vi.fn(async (url, opts) => {
      expect(String(url)).toBe(`${PROD_URL}/rest/v1/rpc/app_release_migration_apply`);
      const body = JSON.parse(opts.body);
      expect(body.p_arquivo).toBe("230_teste.sql");
      expect(body.p_sql).toBe("create table public.x (id int);");
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal("fetch", fn);
    const r = await aplicarMigrationProd({ file: "230_teste.sql", sql: "begin;\ncreate table public.x (id int);\ncommit;" });
    expect(r).toEqual({ ok: true });
  });

  it("aplicarMigrationProd devolve ok:false quando a função recusa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, erro: "arquivo_invalido" }) })));
    const r = await aplicarMigrationProd({ file: "230_teste.sql", sql: "select 1;" });
    expect(r).toEqual({ ok: false, error: "PROD_MIGRATE_FAILED", detail: "arquivo_invalido" });
  });

  it("'ja_aplicada' é tratado como sucesso (retomada segura após interrupção) — não bloqueia a release", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, erro: "ja_aplicada" }) })));
    const r = await aplicarMigrationProd({ file: "230_teste.sql", sql: "select 1;" });
    expect(r).toEqual({ ok: true, jaAplicada: true });
  });

  it("fail-closed sem configuração — nunca chama fetch", async () => {
    delete process.env.RELEASE_PROD_MIGRATE_KEY;
    const fn = vi.fn();
    vi.stubGlobal("fetch", fn);
    const r = await aplicarMigrationProd({ file: "230_teste.sql", sql: "select 1;" });
    expect(r).toEqual({ ok: false, error: "PROD_MIGRATE_NOT_CONFIGURED" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("reverterMigrationProd chama a RPC de rollback", async () => {
    const fn = vi.fn(async (url) => {
      expect(String(url)).toBe(`${PROD_URL}/rest/v1/rpc/app_release_migration_rollback`);
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal("fetch", fn);
    const r = await reverterMigrationProd({ file: "230_teste.sql", rollbackSql: "drop table public.x;" });
    expect(r).toEqual({ ok: true });
  });

  it("erro de rede vira PROD_MIGRATE_UNAVAILABLE", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network"); }));
    const r = await aplicarMigrationProd({ file: "230_teste.sql", sql: "select 1;" });
    expect(r).toEqual({ ok: false, error: "PROD_MIGRATE_UNAVAILABLE" });
  });
});
