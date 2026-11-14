import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { listMigrations, readMigration, topLevelStatements } from "./helpers/migration-sql.js";

const FILE = "170_acl_baseline_hibrida.sql";
const sql = readMigration(FILE);
const literal = sql.match(/\$acl\$([\s\S]*?)\$acl\$::jsonb/);
const target = literal ? JSON.parse(literal[1]) : null;

describe("migration 170 — baseline de ACL híbrida (anon/authenticated = migrations, service_role = PROD)", () => {
  it("existe exatamente uma migration 170_* e o cabeçalho é PROPOSTA, NÃO EXECUTADA", () => {
    expect(listMigrations().filter((name) => name.startsWith("170_"))).toEqual([FILE]);
    expect(sql).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql).toMatch(/referência HÍBRIDA/);
  });

  it("literal jsonb válido, 321 objetos únicos e sha256 canônico igual ao do cabeçalho", () => {
    expect(target).toBeTruthy();
    expect(target).toHaveLength(321);
    expect(new Set(target.map((o) => o.i)).size).toBe(321);
    const sha = crypto.createHash("sha256").update(literal[1], "utf8").digest("hex");
    expect(sql).toContain(`sha256(baseline canônica) = ${sha}`);
    expect(sql).toMatch(/jsonb_array_length\(v_base\) <> 321/);
  });

  it("nenhuma tabela concede INSERT/UPDATE/DELETE a anon nem privilégio residual (MAINTAIN/REFERENCES/TRIGGER/TRUNCATE) a anon/authenticated", () => {
    const tables = target.filter((o) => o.t === "TABLE");
    for (const o of tables) {
      for (const g of o.a) {
        if (g.r === "anon") expect(["INSERT", "UPDATE", "DELETE"], o.i).not.toContain(g.p);
        if (g.r === "anon" || g.r === "authenticated") expect(["MAINTAIN", "REFERENCES", "TRIGGER", "TRUNCATE"], o.i).not.toContain(g.p);
      }
    }
  });

  it("hardening da 136 preservado no alvo (authenticated em tab_caixas = SELECT/INSERT/UPDATE)", () => {
    const caixas = target.find((o) => o.i === "public.tab_caixas");
    const auth = caixas.a.filter((g) => g.r === "authenticated").map((g) => g.p).sort();
    expect(auth).toEqual(["INSERT", "SELECT", "UPDATE"]);
    expect(caixas.a.some((g) => g.r === "service_role" && g.p === "DELETE")).toBe(true);
  });

  it("três passes: owner fail-closed antes de mudar; aplica só onde diverge; pós-checagem de 100%", () => {
    expect(sql).toMatch(/for pass in 1\.\.3 loop/);
    expect(sql).toMatch(/owner de % é % \(esperado postgres\)/);
    expect(sql).toMatch(/if v_cur = v_want then\s+n_equal := n_equal \+ 1;\s+continue;/);
    expect(sql).toMatch(/raise exception 'postcheck 170: ACL de % diverge/);
    expect(sql).toMatch(/collate "C"/);
  });

  it("nível superior contém só begin/DO/commit (nenhum DDL fora do bloco)", () => {
    const stmts = topLevelStatements(sql).map((s) => s.split(/\s+/)[0].toLowerCase());
    expect(stmts).toEqual(["begin", "do", "commit"]);
  });
});
