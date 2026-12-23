import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/367_meta_faturamento.sql", "utf8").replace(/\r\n/g, "\n");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

describe("migration 367 — meta de faturamento", () => {
  it("é a única migration 367 e tem rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^367[_.]/.test(f))).toHaveLength(1);
    expect(sql).toContain("-- Rollback:");
  });
  it("tabela separada por empresa, sem acesso direto", () => {
    expect(codigo).toContain("primary key (loja_id, mes)");
    expect(codigo).toContain("enable row level security");
    expect(codigo).not.toContain("create policy");
    expect(codigo).toContain("revoke all on table public.tab_metas_faturamento from public, anon, authenticated");
  });
  it("as duas funções conferem a empresa de quem chama e não são públicas", () => {
    expect(codigo.match(/public\.app_pp_quem_chama\(\);/g)).toHaveLength(2);
    expect(codigo.match(/v_u\.loja_id is distinct from p_loja_id/g)).toHaveLength(2);
    expect(codigo).toContain("revoke all on function public.app_metas_faturamento(bigint) from public, anon");
    expect(codigo).toContain("revoke all on function public.app_salvar_metas_faturamento(bigint, jsonb) from public, anon");
  });
  it("só administrador ou gestor grava", () => {
    expect(codigo).toContain("'gestor', 'gerente'");
    expect(codigo).toContain("raise exception 'forbidden'");
  });
});
