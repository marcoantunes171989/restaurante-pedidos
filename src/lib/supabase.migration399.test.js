// Contas parceladas e recorrentes (migration 399).
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { motivoDaRecusa } from "./financeiro.js";

const sql = readFileSync("supabase/migrations/399_contas_parceladas_e_recorrentes.sql", "utf8").replace(/\r\n/g, "\n");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

describe("migration 399", () => {
  it("é a única 399, confere os requisitos e tem rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^399[_.]/.test(f))).toHaveLength(1);
    expect(codigo).toContain("precheck 399");
    expect(sql).toContain("-- Rollback:");
  });
  it("não apaga nada, e nenhum lançamento muda ao aplicar", () => {
    expect(codigo).not.toMatch(/\bdelete\s+from|\btruncate\b/);
    const fora = codigo.replace(/\$\$[\s\S]*?\$\$/g, ""); // fora das funções
    expect(fora).not.toMatch(/\bupdate\s+public\./);
  });
  it("toda função fica fechada ao visitante, e as internas também ao usuário", () => {
    const funcoes = [...codigo.matchAll(/create or replace function public\.(app_[a-z_]+)/g)].map((m) => m[1]);
    expect(funcoes).toHaveLength(8);
    funcoes.forEach((f) => expect(codigo, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon${f.startsWith("app_pp_") ? ", authenticated" : ""};`)));
  });
  it("toda recusa tem texto na tela", () => {
    const recusas = [...new Set([...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]))];
    expect(recusas.length).toBeGreaterThan(8);
    recusas.forEach((c) => expect(motivoDaRecusa({ message: c }, "SEM TEXTO"), c).not.toBe("SEM TEXTO"));
  });
});
