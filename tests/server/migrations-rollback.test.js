// Toda migration nova precisa de um "-- Rollback:" que o "Atualizar Produção"
// consiga ler e executar — senão a publicação em PROD é bloqueada
// (MIGRATION_SEM_ROLLBACK) ou, pior, o rollback quebra no meio de uma falha.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  verificarRollbackMigration, numeroDaMigration, PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO,
} from "../../server/migration-rollback-check.js";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const arquivos = fs.readdirSync(DIR).filter((f) => f.endsWith(".sql"))
  .filter((f) => (numeroDaMigration(f) ?? 0) >= PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO);

describe("migrations: bloco -- Rollback: válido (exigido pelo Atualizar Produção)", () => {
  it("há migrations novas para conferir", () => {
    expect(arquivos.length).toBeGreaterThan(0);
  });
  for (const f of arquivos) {
    it(f, () => {
      const r = verificarRollbackMigration(fs.readFileSync(path.join(DIR, f), "utf8"), f);
      expect(r.ok ? "ok" : `${f}: ${r.motivo}`).toBe("ok");
    });
  }
});

describe("verificarRollbackMigration", () => {
  const cab = "-- ════════════\n--  999 — teste\n-- ════════════\n\n";
  it("sem bloco: recusa", () => {
    expect(verificarRollbackMigration(`${cab}alter table x add column y int;`, "999_x.sql").ok).toBe(false);
  });
  it("escopo hml dispensa o rollback", () => {
    expect(verificarRollbackMigration(`-- Escopo-release: hml\n${cab}select 1;`, "999_x.sql").ok).toBe(true);
  });
  it("bloco correto: aceita", () => {
    const r = verificarRollbackMigration(`${cab}-- Rollback:\n-- alter table x drop column if exists y;\n\nalter table x add column y int;`, "999_x.sql");
    expect(r.ok).toBe(true);
    expect(r.rollback).toBe("alter table x drop column if exists y;");
  });
  it("texto de comentário vazando para o rollback (caso da 245): recusa", () => {
    const sql = `--  Rollback:\n--    drop function if exists f();\n--\n--  Rode primeiro no HOMOLOGAÇÃO; depois no PRODUÇÃO.\n-- ════════════\nselect 1;`;
    const r = verificarRollbackMigration(sql, "999_x.sql");
    expect(r.ok).toBe(false);
    expect(r.motivo).toContain("não é SQL");
  });
  it("rollback sem ; no fim: recusa", () => {
    expect(verificarRollbackMigration(`${cab}-- Rollback:\n-- drop table x\n\nselect 1;`, "999_x.sql").ok).toBe(false);
  });
});
