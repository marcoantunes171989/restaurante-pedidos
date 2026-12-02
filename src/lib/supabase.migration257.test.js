// Migration 257 — pub_produtos_publico passa a expor dias_disponibilidade
// (cru), pra a IA do WhatsApp saber quando um prato indisponível hoje volta.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/257_pub_produtos_dias_disponibilidade.sql", "utf8").replace(/\r\n/g, "\n");

describe("migration 257 — pub_produtos_publico expõe dias_disponibilidade", () => {
  it("faz DROP antes de CREATE (RETURNS TABLE com coluna nova muda o shape — Postgres exige)", () => {
    expect(sql).toContain("drop function if exists public.pub_produtos_publico(bigint);");
    expect(sql.indexOf("drop function if exists public.pub_produtos_publico")).toBeLessThan(sql.indexOf("create function public.pub_produtos_publico"));
  });

  it("adiciona a coluna no RETURNS TABLE e projeta dias_disponibilidade cru (não o efetivo)", () => {
    const fn = sql.slice(
      sql.indexOf("create function public.pub_produtos_publico"),
      sql.indexOf("grant execute on function public.pub_produtos_publico")
    );
    expect(fn).toContain("dias_disponibilidade jsonb\n)");
    expect(fn).toContain("coalesce(p.dias_disponibilidade, 'null'::jsonb)");
    // disponivel continua o EFETIVO (produto_disponivel_hoje) — contrato da 255 preservado
    expect(fn).toContain("public.produto_disponivel_hoje(p.disponivel, p.dias_disponibilidade, v_tz)");
  });

  it("mantém o mesmo escopo de linhas (loja ativa, produto ativo) e os grants de sempre", () => {
    expect(sql).toContain("where p.loja_id = p_loja_id");
    expect(sql).toContain("and p.ativo = true");
    expect(sql).toContain("revoke all on function public.pub_produtos_publico(bigint) from public;");
    expect(sql).toContain("grant execute on function public.pub_produtos_publico(bigint) to anon, authenticated;");
  });
});
