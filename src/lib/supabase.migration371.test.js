import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/371_convenio_bloqueio_por_atraso.sql", "utf8");
const funcao = sql.slice(sql.indexOf("create or replace function"), sql.indexOf("revoke all"));

describe("migration 371 — convênio: bloqueio por atraso", () => {
  it("bloqueia lote faturado e vencido, com ou sem boleto, respeitando a carência", () => {
    expect(funcao).toContain("f.status = 'faturado'");
    expect(funcao).toContain("bloquear_apos_dias_vencido");
    expect(funcao).not.toContain("boleto_status");
    expect(funcao).toContain("America/Sao_Paulo");
  });

  it("não abre a função a visitante e tem rollback", () => {
    expect(sql).toMatch(/revoke all on function .* from public, anon;/);
    expect(sql).toContain("-- Rollback:");
  });
});
