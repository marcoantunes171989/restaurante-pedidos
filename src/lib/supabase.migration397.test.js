// Custo do dia da venda (migration 397): só leitura, fechada ao visitante.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/397_custo_do_dia_da_venda.sql", "utf8").replace(/\r\n/g, "\n");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

describe("migration 397", () => {
  it("é a única 397, confere os requisitos e tem rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^397[_.]/.test(f))).toHaveLength(1);
    expect(codigo).toContain("precheck 397");
    expect(sql).toContain("-- Rollback:");
  });
  it("não altera dado, tabela nem regra", () => {
    expect(codigo).not.toMatch(/\bupdate\s+public\.|\bdelete\s+from|\binsert\s+into|\balter\s+table|\bcreate\s+policy/);
  });
  it("visitante não executa e a permissão é conferida dentro da função", () => {
    expect(codigo).toContain("revoke all on function public.app_custos_das_vendas(bigint) from public, anon");
    expect(codigo).toContain("app_pp_financeiro_pode(p_loja_id)");
  });
});
