import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/303_listar_produtos_venda_por_peso_para_caixa.sql", "utf8").replace(/\r\n/g, "\n");
const semComentarios = sql.replace(/--[^\n]*/g, "");
const ANTIGO = "$t$'operacao', '{}'::jsonb,$t$";
const CERTO = "$t$'operacao', case when p.operacao ? 'vendaPorPeso' then jsonb_build_object('vendaPorPeso', p.operacao->'vendaPorPeso') else '{}'::jsonb end,$t$";

describe("migration 303 — caixa (não-admin) enxerga 'Vendido por peso'", () => {
  it("é a única 303, tem rollback e não mexe em dados", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^303[_.]/.test(f))).toEqual(["303_listar_produtos_venda_por_peso_para_caixa.sql"]);
    expect(sql).toMatch(/\n-- Rollback:\n-- do \$rb\$/);
    expect(semComentarios).not.toMatch(/\b(delete\s+from|update\s+public\.|insert\s+into|truncate|drop\s+function)\b/i);
    expect(semComentarios).not.toMatch(/^\s*(begin|commit);/im);
  });

  it("troca só a linha do ramo não-admin e devolve SÓ a chave vendaPorPeso", () => {
    expect(semComentarios).toContain(`antigo constant text := ${ANTIGO};`);
    expect(semComentarios).toContain(`certo  constant text := ${CERTO};`);
    expect(semComentarios).toContain("execute replace(d, antigo, certo);");
    // Idempotente e segura: já aplicada → nada; linha ausente/duplicada → erro sem alterar.
    expect(semComentarios).toMatch(/if position\(certo in d\) > 0 then[\s\S]*return;/);
    expect(semComentarios).toMatch(/if n <> 1 then\s*\n\s*raise exception/);
  });
});
