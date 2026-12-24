import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/369_convenio_titulo_somente_consulta.sql", "utf8").replace(/\r\n/g, "\n");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

describe("migration 369 — título de convênio somente consulta", () => {
  it("é a única migration 369 e tem rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^369[_.]/.test(f))).toHaveLength(1);
    expect(sql).toContain("-- Rollback:");
  });
  it("barra só o acesso direto do app a título de convênio", () => {
    expect(codigo).toContain("security invoker");
    expect(codigo).not.toContain("security definer");
    expect(codigo).toContain("current_user in ('anon', 'authenticated')");
    expect(codigo).toContain("before update or delete on public.tab_lancamentos");
    expect(codigo).toContain("when (old.empresa_convenio_id is not null)");
  });
});
