// Migration 282 — Convênio: regras avançadas por empresa (tela "Financeiro ›
// Convênios › Empresas" redesenhada).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/282_convenio_regras_avancadas.sql", "utf8").replace(/\r\n/g, "\n");

describe("migration 282 — novas colunas de tab_empresas_convenio são aditivas e idempotentes", () => {
  it("só adiciona colunas (add column if not exists), nenhum DROP/DELETE/UPDATE em massa", () => {
    const semComentarios = sql.replace(/--[^\n]*/g, "");
    expect(semComentarios).not.toMatch(/\b(delete\s+from|drop\s+table|drop\s+column|truncate)\b/i);
    expect(sql).toMatch(/alter table public\.tab_empresas_convenio\s*\n(\s*add column if not exists [^\n]+\n?)+/);
  });

  it("todas as colunas novas têm add column if not exists e default seguro (não quebra linha já cadastrada)", () => {
    for (const coluna of [
      "email_nfe", "natureza_cfop_padrao", "limite_cliente_padrao", "forma_cobranca",
      "desconto_percentual", "bloquear_apos_dias_vencido", "identificacao_pdv",
      "imprimir_comprovante", "enviar_extrato_mensal", "aceitar_taxa_servico",
    ]) {
      expect(sql).toContain(`add column if not exists ${coluna}`);
    }
    // Colunas boolean/enum/numéricas novas são NOT NULL com DEFAULT — nunca ficam
    // null numa empresa já existente (migração aditiva de verdade).
    expect(sql).toContain("forma_cobranca              text not null default 'boleto'");
    expect(sql).toContain("bloquear_apos_dias_vencido  int not null default 0");
    expect(sql).toContain("imprimir_comprovante        boolean not null default true");
  });

  it("forma_cobranca e identificacao_pdv são restritas por check constraint", () => {
    expect(sql).toContain("check (forma_cobranca in ('boleto', 'pix', 'manual'))");
    expect(sql).toContain("check (identificacao_pdv in ('telefone', 'cpf_pin'))");
  });
});

describe("migration 282 — bloqueio de inadimplência passa a respeitar a carência por empresa", () => {
  it("app_convenio_empresa_bloqueada agora soma bloquear_apos_dias_vencido ao vencimento antes de comparar com hoje", () => {
    expect(sql).toContain("f.vencimento + coalesce(e.bloquear_apos_dias_vencido, 0) < current_date");
    // Não pode ter voltado ao padrão fixo da 259 (vencimento < hoje, sem carência).
    const semComentarios = sql.replace(/--[^\n]*/g, "");
    expect(semComentarios).not.toMatch(/f\.vencimento\s*<\s*current_date(?!\s*\)\s*;?\s*$)/m);
  });

  it("mantém o mesmo contrato público (assinatura, grants) da 259", () => {
    expect(sql).toContain("create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)");
    expect(sql).toContain("revoke all on function public.app_convenio_empresa_bloqueada(bigint) from public, anon;");
    expect(sql).toContain("grant execute on function public.app_convenio_empresa_bloqueada(bigint) to authenticated;");
  });

  it("junta com tab_empresas_convenio para ler a carência configurada", () => {
    expect(sql).toContain("join public.tab_empresas_convenio e on e.id = f.empresa_convenio_id");
  });
});
