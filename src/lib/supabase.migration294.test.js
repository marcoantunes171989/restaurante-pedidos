// Migration 294 — ensaio dos scripts de banco no PROD antes de aplicar (incidente da 285).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verificarRollbackMigration } from "../../server/migration-rollback-check.js";
import { problemasParaExecutorProd } from "../../server/migration-sql-prod.js";
import { prepararSqlParaAutomacao } from "../../server/release-prod-migrate.js";
import { MIGRATION_SIMULADOR } from "../../server/release-core.js";

const ARQ = "294_release_migration_simular.sql";
const sql = readFileSync(`supabase/migrations/${ARQ}`, "utf8").replace(/\r\n/g, "\n");
const corpo = sql.slice(sql.indexOf("as $$"), sql.lastIndexOf("$$;"));

describe("migration 294 — simulador do executor do PROD", () => {
  it("é o arquivo que o release-core espera", () => {
    expect(MIGRATION_SIMULADOR).toBe(ARQ);
  });

  it("passa no próprio executor (sem begin/commit, com rollback válido)", () => {
    expect(problemasParaExecutorProd(prepararSqlParaAutomacao(sql))).toEqual([]);
    expect(verificarRollbackMigration(sql, ARQ).ok).toBe(true);
  });

  it("confere a mesma chave por hash do executor (231/281)", () => {
    expect(corpo).toContain("encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') <> v_hash");
    expect(corpo).toContain("raise exception 'forbidden' using errcode = '42501'");
  });

  it("sempre desfaz o ensaio (erro de propósito capturado no mesmo bloco)", () => {
    expect(corpo).toContain("raise exception using errcode = 'PPSIM', message = 'ensaio_desfeito';");
    expect(corpo).toContain("when sqlstate 'PPSIM' then");
  });

  it("ensaia apply na ordem e rollback na ordem inversa, pulando o já aplicado", () => {
    expect(corpo).toMatch(/for v_i in 1 \.\. v_n loop[\s\S]*execute p_sqls\[v_i\];/);
    expect(corpo).toMatch(/for v_i in reverse v_n \.\. 1 loop[\s\S]*execute p_rollbacks\[v_i\];/);
    expect(corpo).toContain("coalesce(v_ultimo_tipo = 'apply' and v_ultimo_ok = true, false)");
  });

  it("não escreve em tabela nenhuma (fora do write fence e do log)", () => {
    const semComentario = corpo.replace(/--[^\n]*/g, "");
    expect(semComentario).not.toMatch(/\b(insert|update|delete|truncate)\b/i);
  });

  it("mesmas permissões do executor: chave obrigatória, chamada pela chave anon do HML", () => {
    expect(sql).toContain("revoke all on function public.app_release_migration_simular(text, text[], text[], text[]) from public;");
    expect(sql).toContain("grant execute on function public.app_release_migration_simular(text, text[], text[], text[]) to anon, authenticated;");
  });
});
