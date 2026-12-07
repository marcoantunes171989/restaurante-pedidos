// "Atualizar Produção" — travas que nasceram da falha da 285 no PROD (07/12/2026):
// checagem dos comandos antes de começar e ensaio no PROD (migration 294) antes de aplicar.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIGRATION_SIMULADOR, resolverMigrationsParaAutomacao, simularMigrationsDaRelease } from "./release-core.js";
import { simularMigrationsProd } from "./release-prod-migrate.js";

const SHA = "a".repeat(40);
const PROD_URL = "https://prod-x.supabase.co";
const comRollback = (corpo) => `-- ════\n--  999 — teste\n-- ════\n\n-- Rollback:\n-- drop table if exists public.x;\n\n${corpo}`;

function githubCom(arquivos) {
  return vi.fn(async (url) => {
    const nome = decodeURIComponent(String(url).split("/contents/supabase/migrations/")[1]?.split("?")[0] || "");
    if (!(nome in arquivos)) return { ok: false, status: 404, text: async () => "{}" };
    return { ok: true, status: 200, text: async () => JSON.stringify({ content: Buffer.from(arquivos[nome]).toString("base64") }) };
  });
}

describe("resolverMigrationsParaAutomacao — bloqueia antes de mexer no PROD", () => {
  beforeEach(() => { process.env.GITHUB_READ_TOKEN = "token-teste"; });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.GITHUB_READ_TOKEN; });

  it("begin/commit no meio (caso da 285) não bloqueia mais: o executor tira", async () => {
    vi.stubGlobal("fetch", githubCom({ "285_x.sql": comRollback("begin;\ncreate table public.x (id int);\ncommit;\nnotify pgrst, 'reload schema';\nselect 1;") }));
    const r = await resolverMigrationsParaAutomacao([{ file: "285_x.sql" }], SHA);
    expect(r.ok).toBe(true);
  });

  it("comando que não roda no executor bloqueia com o motivo", async () => {
    vi.stubGlobal("fetch", githubCom({ "900_x.sql": comRollback("create index concurrently i on public.x (id);") }));
    const r = await resolverMigrationsParaAutomacao([{ file: "900_x.sql" }], SHA);
    expect(r).toMatchObject({ ok: false, error: "MIGRATION_INCOMPATIVEL_PROD", file: "900_x.sql" });
    expect(r.detail).toMatch(/CONCURRENTLY/);
  });

  it("rollback com comando proibido também bloqueia", async () => {
    const sql = "-- ════\n--  901 — teste\n-- ════\n\n-- Rollback:\n-- vacuum public.x;\n\ncreate table public.x (id int);";
    vi.stubGlobal("fetch", githubCom({ "901_x.sql": sql }));
    const r = await resolverMigrationsParaAutomacao([{ file: "901_x.sql" }], SHA);
    expect(r).toMatchObject({ ok: false, error: "MIGRATION_INCOMPATIVEL_PROD" });
    expect(r.detail).toMatch(/no rollback/);
  });
});

describe("ensaio no PROD (migration 294)", () => {
  beforeEach(() => {
    process.env.SUPABASE_PROD_URL = PROD_URL;
    process.env.SUPABASE_PROD_ANON_KEY = "anon-chave-teste";
    process.env.RELEASE_PROD_MIGRATE_KEY = "chave-migracao-teste-0123456789abcdef0123456789";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SUPABASE_PROD_URL; delete process.env.SUPABASE_PROD_ANON_KEY; delete process.env.RELEASE_PROD_MIGRATE_KEY;
  });

  const resolvidas = [
    { file: "284_hml.sql", escopo: "hml" },
    { file: "285_a.sql", escopo: "prod", sql: "begin;\ncreate table public.a (id int);\ncommit;\nselect 1;", rollbackSql: "drop table public.a;" },
    { file: "286_b.sql", escopo: "prod", sql: "create table public.b (id int);", rollbackSql: "drop table public.b;" },
  ];

  it("manda só as de PROD, já preparadas, com os rollbacks, para a RPC de ensaio", async () => {
    const fn = vi.fn(async (url, opts) => {
      expect(String(url)).toBe(`${PROD_URL}/rest/v1/rpc/app_release_migration_simular`);
      const body = JSON.parse(opts.body);
      expect(body.p_arquivos).toEqual(["285_a.sql", "286_b.sql"]);
      expect(body.p_sqls[0]).not.toMatch(/begin;|commit;/);
      expect(body.p_rollbacks).toEqual(["drop table public.a;", "drop table public.b;"]);
      return { ok: true, status: 200, json: async () => ({ ok: true, simuladas: 2 }) };
    });
    vi.stubGlobal("fetch", fn);
    expect(await simularMigrationsDaRelease(resolvidas)).toEqual({ ok: true, simuladas: 2 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("erro no ensaio bloqueia e devolve arquivo, fase e motivo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: false, arquivo: "286_b.sql", fase: "rollback", erro: "function x() does not exist" }) })));
    expect(await simularMigrationsDaRelease(resolvidas)).toEqual({ ok: false, error: "SIMULACAO_FALHOU", file: "286_b.sql", fase: "rollback", detail: "function x() does not exist" });
  });

  it("simulador ausente no PROD só é aceito quando a própria 294 está na leva", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ code: "PGRST202" }) })));
    expect(await simularMigrationsDaRelease(resolvidas)).toMatchObject({ ok: false, error: "SIMULACAO_INDISPONIVEL" });
    const comSimulador = [...resolvidas, { file: MIGRATION_SIMULADOR, escopo: "prod", sql: "select 1;", rollbackSql: "select 1;" }];
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await simularMigrationsDaRelease(comSimulador)).toMatchObject({ ok: true, semSimulacao: true });
  });

  it("falha de rede no ensaio bloqueia (nunca assume sucesso)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("rede"); }));
    expect(await simularMigrationsDaRelease(resolvidas)).toMatchObject({ ok: false, error: "PROD_MIGRATE_UNAVAILABLE" });
  });

  it("sem migration de PROD, nem chama o PROD", async () => {
    const fn = vi.fn();
    vi.stubGlobal("fetch", fn);
    expect(await simularMigrationsProd([{ file: "284_hml.sql", escopo: "hml" }])).toEqual({ ok: true, simuladas: 0 });
    expect(fn).not.toHaveBeenCalled();
  });
});
