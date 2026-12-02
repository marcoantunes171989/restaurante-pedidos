// Migration 255: disponibilidade de produto por dia da semana.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/255_produto_disponibilidade_dias_semana.sql", "utf8").replace(/\r\n/g, "\n");

describe("Migration 255 — disponibilidade por dia da semana", () => {
  it("adiciona a coluna aditiva em tab_produtos", () => {
    expect(sql).toContain("add column if not exists dias_disponibilidade jsonb;");
  });

  it("calcula na timezone da LOJA, nunca do dispositivo/servidor, com fallback seguro", () => {
    expect(sql).toContain("create or replace function public.produto_disponivel_hoje(");
    expect(sql).toContain("extract(dow from (now() at time zone v_tz))::int;");
    expect(sql).toContain("v_tz := 'America/Sao_Paulo';");
    // array vazio/null de dias = todos os dias (não quebra produto existente)
    expect(sql).toContain("jsonb_array_length(p_dias) = 0 then\n    return true;");
    // toggle manual sempre vence primeiro
    expect(sql).toContain("if coalesce(p_disponivel, true) is false then\n    return false;");
  });

  it("pub_produtos_publico (cardápio + IA WhatsApp) sobrescreve disponivel com o valor EFETIVO, mesmo contrato de saída", () => {
    const fn = sql.slice(
      sql.indexOf("create or replace function public.pub_produtos_publico"),
      sql.indexOf("grant execute on function public.pub_produtos_publico")
    );
    expect(fn).toContain("public.produto_disponivel_hoje(p.disponivel, p.dias_disponibilidade, v_tz)");
    expect(fn).toContain("l.funcionamento->>'timezone'");
    // contrato (returns table) continua com disponivel boolean, nenhuma coluna nova
    expect(fn).toContain("disponivel     boolean,");
    expect(fn).not.toContain("'disponivel_hoje'");
  });

  it("app_listar_produtos mantém disponivel CRU e adiciona disponivel_hoje/dias_disponibilidade nos 3 ramos (super admin, admin, operacional)", () => {
    const fn = sql.slice(
      sql.indexOf("create or replace function public.app_listar_produtos()"),
      sql.indexOf("revoke all on function public.app_listar_produtos()")
    );
    const ocorrencias = fn.match(/'disponivel', p\.disponivel,/g) || [];
    expect(ocorrencias.length).toBe(3); // disponivel cru preservado nos 3 ramos
    const efetivas = fn.match(/'disponivel_hoje', public\.produto_disponivel_hoje\(/g) || [];
    expect(efetivas.length).toBe(3);
    const crusDeDias = fn.match(/'dias_disponibilidade', coalesce\(p\.dias_disponibilidade, 'null'::jsonb\)/g) || [];
    expect(crusDeDias.length).toBe(3);
  });

  it("não toca em app_criar_produto/app_atualizar_produto (write fence do PDB congelado)", () => {
    // Decisão arquitetural: esta migration NÃO altera o corpo dessas duas
    // RPCs — elas são rastreadas por fingerprint md5 no write fence do PDB
    // (server/db-release-write-fence-manifest.js, família MIG146_PRODUTOS,
    // origin "146"), um pipeline intencionalmente congelado (CLAUDE.md:
    // "PDB permanece congelado em 72.5%, salvo retomada explícita"). Mudar
    // o corpo dessas funções exigiria destravar esse inventário — fora do
    // escopo desta feature. Por isso a gravação de dias_disponibilidade usa
    // uma RPC NOVA e dedicada (app_atualizar_disponibilidade_dias), que não
    // está nessa lista.
    expect(sql).not.toContain("create or replace function public.app_criar_produto");
    expect(sql).not.toContain("create or replace function public.app_atualizar_produto(p_produto_id");
  });

  it("app_atualizar_disponibilidade_dias — RPC dedicada, valida dias (0-6), mesma trava de admin/posse da loja", () => {
    const fn = sql.slice(sql.indexOf("create or replace function public.app_atualizar_disponibilidade_dias"));
    expect(fn).toContain("if v_caller.loja_id is null or v_atual.loja_id is distinct from v_caller.loja_id then");
    expect(fn).toContain("where d.value ~ '^[0-6]$';");
    expect(fn).toContain("update public.tab_produtos set dias_disponibilidade = v_dias_validados");
    // PROD ainda não tem app_assert_business_write_allowed (PDB-I2D1 nunca chegou lá) —
    // a RPC chama o guard só onde ele existe, pra funcionar idêntica em HML e PROD.
    expect(fn).toContain("to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then");
    expect(fn).toContain("perform public.app_assert_business_write_allowed(null, null);");
    expect(sql).toContain("revoke all on function public.app_atualizar_disponibilidade_dias(bigint, jsonb) from public;");
    expect(sql).toContain("grant execute on function public.app_atualizar_disponibilidade_dias(bigint, jsonb) to authenticated;");
  });
});
