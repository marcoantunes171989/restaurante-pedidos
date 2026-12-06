// Migration 283 — Convênio: vínculo de cliente mais completo (tela "Financeiro ›
// Convênios › Clientes vinculados" redesenhada).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/283_convenio_cliente_vinculo_avancado.sql", "utf8").replace(/\r\n/g, "\n");

describe("migration 283 — novas colunas de tab_clientes são aditivas e idempotentes", () => {
  it("só adiciona colunas (add column if not exists), nenhum DROP/DELETE/UPDATE em massa", () => {
    const semComentarios = sql.replace(/--[^\n]*/g, "");
    expect(semComentarios).not.toMatch(/\b(delete\s+from|drop\s+table|drop\s+column|truncate)\b/i);
    expect(sql).toMatch(/alter table public\.tab_clientes\s*\n(\s*add column if not exists [^\n]+\n?)+/);
  });

  it("todas as colunas novas têm add column if not exists", () => {
    for (const coluna of [
      "matricula_convenio", "limite_ciclo_convenio", "validade_vinculo_convenio",
      "pin_convenio_hash", "setor_convenio", "autorizou_desconto_folha",
      "pode_comprar_dependentes", "bloqueado_convenio", "motivo_bloqueio_convenio",
    ]) {
      expect(sql).toContain(`add column if not exists ${coluna}`);
    }
  });
});

describe("migration 283 — PIN do cliente nunca é devolvido/comparado fora do banco", () => {
  it("usa a mesma técnica de hash (bcrypt/pgcrypto) das migrations 272/276", () => {
    expect(sql).toContain("crypt(p_pin, gen_salt('bf', 10))");
    expect(sql).toContain("set search_path = public, extensions");
  });

  it("valida o formato do PIN (4 a 8 dígitos) antes de gravar", () => {
    expect(sql).toContain("p_pin !~ '^[0-9]{4,8}$'");
  });

  it("PIN nulo/vazio não altera o PIN atual (chamada opcional, como na 276)", () => {
    expect(sql).toMatch(/if p_pin is null or trim\(p_pin\) = ''\s*then\s*\n\s*return;/);
  });

  it("função é security definer, revogada de anon/public e liberada só para authenticated", () => {
    expect(sql).toContain("create or replace function public.app_convenio_cliente_definir_pin(p_cliente_id bigint, p_pin text)");
    expect(sql).toContain("security definer");
    expect(sql).toContain("revoke all on function public.app_convenio_cliente_definir_pin(bigint, text) from public, anon;");
    expect(sql).toContain("grant execute on function public.app_convenio_cliente_definir_pin(bigint, text) to authenticated;");
  });

  it("só grava o PIN de cliente que já pertence a uma empresa conveniada", () => {
    expect(sql).toContain("c.empresa_convenio_id is not null");
  });
});
