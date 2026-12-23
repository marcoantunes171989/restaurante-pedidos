import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const sql = ler("supabase/migrations/366_pdv_numero.sql");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

describe("migration 366 — número do PDV", () => {
  it("é a única migration 366 e tem rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^366[_.]/.test(f))).toHaveLength(1);
    expect(sql).toContain("-- Rollback:");
  });
  it("numera os PDVs existentes antes de tornar o número obrigatório", () => {
    expect(codigo.indexOf("row_number()")).toBeGreaterThan(-1);
    expect(codigo.indexOf("row_number()")).toBeLessThan(codigo.indexOf("set not null"));
  });
  it("não repete o número na mesma empresa e limita a faixa", () => {
    expect(codigo).toContain("tab_pdvs_numero_unico on public.tab_pdvs (loja_id, numero)");
    expect(codigo).toContain("numero between 1 and 9999");
  });
  it("sem número informado o banco usa o próximo (app antigo continua cadastrando)", () => {
    expect(codigo).toContain("coalesce(max(p.numero), 0) + 1");
  });
});
