import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const sql = ler("supabase/migrations/361_pedido_grava_pdv.sql");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

describe("migration 361 — o pedido guarda o PDV da venda", () => {
  it("é a única 361 e traz bloco de rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^361[_.]/.test(f))).toHaveLength(1);
    expect(sql).toMatch(/^-- Rollback:/m);
  });
  it("adiciona pdv_id em tab_pedidos e decide o PDV por trigger BEFORE INSERT", () => {
    expect(codigo).toContain("add column if not exists pdv_id bigint references public.tab_pdvs(id)");
    expect(codigo).toMatch(/create trigger tg_pedido_grava_pdv before insert on public\.tab_pedidos/);
  });
  it("Não → PDV padrão; Sim → PDV do caixa aberto; sem política → nulo; valor já informado é mantido", () => {
    const corpo = codigo.slice(codigo.indexOf("function public.tg_pedido_grava_pdv"), codigo.indexOf("drop trigger if exists tg_pedido_grava_pdv"));
    expect(corpo).toContain("if new.pdv_id is not null or new.loja_id is null then return new");
    expect(corpo).toMatch(/v_controla is false[\s\S]*order by p\.padrao desc/);
    expect(corpo).toMatch(/v_controla is true[\s\S]*c\.status = 'aberto'/);
  });
  it("não altera RPC nem grava em tabela de negócio por função (write fence do PDB)", () => {
    const corpo = codigo.slice(codigo.indexOf("function public.tg_pedido_grava_pdv"), codigo.indexOf("drop trigger if exists tg_pedido_grava_pdv"));
    expect(corpo).not.toMatch(/\b(insert\s+into|update\s+public\.|delete\s+from)/);
    expect(codigo).not.toContain("app_criar_pedido");
  });
});
