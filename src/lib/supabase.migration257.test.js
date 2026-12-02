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

  it("não tem mais escopo HML (pronta pra PROD) e o bloco -- Rollback: existe, sem linha de prosa, restaurando o shape da 255 (20 colunas, sem dias_disponibilidade)", () => {
    expect(sql).not.toContain("Escopo-release: hml");
    const rollback = sql.slice(sql.indexOf("-- Rollback:"));
    expect(rollback).toContain("-- drop function if exists public.pub_produtos_publico(bigint);");
    expect(rollback).toContain("-- create function public.pub_produtos_publico(p_loja_id bigint)");
    // sem a coluna nova no RETURNS TABLE nem a projeção extra no SELECT final
    // (ainda referencia p.dias_disponibilidade internamente, dentro de
    // produto_disponivel_hoje — isso é da 255, não muda no rollback da 257)
    expect(rollback).not.toContain("dias_disponibilidade jsonb");
    expect(rollback).not.toContain("coalesce(p.dias_disponibilidade, 'null'::jsonb)");
    expect(rollback).toContain("--   setor_id       bigint\n-- )");
    // nenhuma linha de prosa (terminando em "." ou ":") misturada no bloco
    const linhasRollback = rollback.split("\n").filter((l) => l.startsWith("-- ") && !/^-- [═─]/.test(l) && !/^--\s*Rollback:\s*$/i.test(l));
    for (const linha of linhasRollback) {
      expect(linha.trim().endsWith(".") || linha.trim().endsWith(":")).toBe(false);
    }
  });
});
