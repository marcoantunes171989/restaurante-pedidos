// Fornecedor obrigatório na despesa (migration 414).
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRollbackSql } from "../../server/release-prod-migrate.js";
import { motivoDaRecusa } from "./financeiro.js";

const sql = readFileSync("supabase/migrations/414_fornecedor_obrigatorio.sql", "utf8").replace(/\r\n/g, "\n");
const codigo = sql.replace(/--[^\n]*/g, "");

describe("migration 414", () => {
  it("é a única 414, nasce em Sim e não altera conta nem empresa ao aplicar", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^414[_.]/.test(f))).toHaveLength(1);
    expect(codigo).toContain("add column if not exists exigir_fornecedor boolean not null default true");
    expect(codigo).not.toMatch(/\bdelete\s+from|\btruncate\b/);
    expect(codigo.replace(/\$\$[\s\S]*?\$\$/g, "")).not.toMatch(/\bupdate\s+public\./);
  });
  it("toda função fica fechada ao visitante, as internas também ao usuário, e o desfazer tira todas", () => {
    const funcoes = [...new Set([...codigo.matchAll(/create or replace function public\.(app_[a-z_]+)/g)].map((m) => m[1]))];
    expect(funcoes).toHaveLength(5);
    const desfazer = parseRollbackSql(sql);
    funcoes.forEach((f) => {
      expect(codigo, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon${f.startsWith("app_pp_") ? ", authenticated" : ""};`));
      expect(desfazer, f).toContain(`drop function if exists public.${f}(`);
    });
    [...codigo.matchAll(/create trigger (\w+)/g)].forEach(([, t]) => expect(desfazer).toContain(`drop trigger if exists ${t} `));
  });
  it("toda recusa tem texto na tela", () => {
    [...codigo.matchAll(/raise exception '([a-z_]+)'/g)].forEach(([, c]) => expect(motivoDaRecusa({ message: c }, "SEM TEXTO"), c).not.toBe("SEM TEXTO"));
  });
});
