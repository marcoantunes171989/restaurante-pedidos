// Taxa e prazo por forma de pagamento (migration 398).
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (f) => readFileSync(`supabase/migrations/${f}.sql`, "utf8").replace(/\r\n/g, "\n");
const sql = ler("398_taxa_e_prazo_por_forma");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

describe("migration 398", () => {
  it("é a única 398, confere os requisitos e tem rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^398[_.]/.test(f))).toHaveLength(1);
    expect(codigo).toContain("precheck 398");
    expect(sql).toContain("-- Rollback:");
  });
  it("não toca na venda, no caixa nem nos lançamentos", () => {
    expect(codigo).not.toMatch(/(update|delete from|insert into|alter table)\s+(only\s+)?public\.(tab_pagamentos|tab_caixa|tab_caixa_mov|tab_pedidos|tab_lancamentos|tab_venda)\b/);
  });
  it("a tabela só é alcançada pelas funções, que conferem a permissão", () => {
    expect(codigo).toContain("revoke all on table public.tab_forma_recebimento from public, anon, authenticated");
    expect(codigo.match(/app_pp_financeiro_pode\(p_loja_id\)/g)).toHaveLength(3);
  });
  it("mantém a permissão e os limites dos valores cobrados da 391", () => {
    const corpo = (s) => s.match(/create or replace function public\.app_valores_cobrados[\s\S]*?\$\$;/)[0].replace(/\s+/g, " ");
    const partes = ["if not coalesce(v_u.super_admin, false) and ( p_loja_id is null or v_u.loja_id is distinct from p_loja_id", "&& array['admin', 'cashier'])) then raise exception 'forbidden';",
      "interval '400 days'", "limit 20000", "not exists (select 1 from public.tab_venda_estorno e where e.pagamento_id = g.id)", "l.empresa_convenio_id is not null and l.status <> 'cancelado'"];
    [corpo(ler("391_data_do_pagamento_e_convenio_recebido")), corpo(sql)].forEach((c) => partes.forEach((x) => expect(c).toContain(x)));
  });
});
