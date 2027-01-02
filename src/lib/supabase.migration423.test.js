// Migration 423 — notas que pedem atenção, de qualquer data.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { verificarRollbackMigration } from "../../server/migration-rollback-check.js";

const ARQUIVO = "supabase/migrations/423_fiscal_notas_pendentes.sql";
const sql = readFileSync(ARQUIVO, "utf8").replace(/\r\n/g, "\n");

it("só lê, exige permissão na loja e fica fechada ao visitante anônimo", () => {
  const aplica = sql.slice(0, sql.indexOf("-- Rollback:"));
  expect(aplica).toContain("if not coalesce(public.app_pode_gerir_loja(p_loja_id), false)");
  expect(aplica).toContain("revoke all on function public.app_fiscal_notas_pendentes(bigint) from public, anon;");
  expect(aplica).not.toMatch(/\b(insert into|update public|delete from)\b/i);
});
it("tem rollback válido", () => {
  expect(verificarRollbackMigration(sql, ARQUIVO)).toMatchObject({ ok: true, escopo: "prod" });
});
