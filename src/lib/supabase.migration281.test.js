// Migration 281 corrige o "já aplicada" do executor de migrations do PROD
// (app_release_migration_apply, migration 231): antes olhava só "alguma vez
// existiu um apply bem-sucedido" (nunca expira, mesmo depois de um rollback
// de verdade) — foi o que fez a publicação de 06/12/2026 "passar" sem
// reaplicar 276-279 depois de a 1ª tentativa falhar e reverter tudo.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const sql = ler("supabase/migrations/281_release_migration_apply_pos_rollback.sql");
const semComentarios = sql.replace(/--[^\n]*/g, "");

describe("migration 281 — corrige o 'já aplicada' pós-rollback no executor do PROD", () => {
  it("é a única migration 281, e não mexe em outra tabela além do log/função que já existiam na 231", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^281[_.]/.test(f))).toEqual(["281_release_migration_apply_pos_rollback.sql"]);
    // Só redefine a função (create or replace) — nenhum DDL em tabela, nenhum DML fora dos
    // dois `insert into tab_release_migracao_log` já existentes (o log de apply, idêntico à 231).
    expect(semComentarios).not.toMatch(/\b(delete\s+from|update\s+public\.|truncate|create\s+table|alter\s+table)\b/i);
    expect(sql).toContain("create or replace function public.app_release_migration_apply(p_chave text, p_arquivo text, p_sql text)");
  });

  it("decide 'já aplicada' pela ÚLTIMA linha de log do arquivo (não por 'alguma vez já existiu')", () => {
    // O bug corrigido: `select exists(select 1 from ... where tipo = 'apply' and sucesso = true)`
    // nunca olha se veio um rollback DEPOIS. A correção tem que ordenar por
    // criado_em/id e pegar só a última linha.
    expect(sql).toMatch(/order by l\.criado_em desc, l\.id desc\s*\n\s*limit 1/);
    expect(sql).toContain("v_ja_aplicada := coalesce(v_ultimo_tipo = 'apply' and v_ultimo_sucesso = true, false);");
    // Não pode ter voltado ao padrão antigo (exists sobre qualquer apply bem-sucedido, sem olhar o mais recente).
    expect(semComentarios).not.toMatch(/select\s+exists\(\s*select\s+1\s+from\s+public\.tab_release_migracao_log\s+where\s+arquivo\s*=\s*p_arquivo\s+and\s+tipo\s*=\s*'apply'\s+and\s+sucesso\s*=\s*true\s*\)/i);
  });

  it("mantém o contrato: mesmos parâmetros, mesma checagem de chave, mesmos grants", () => {
    expect(sql).toContain("function public.app_release_migration_apply(p_chave text, p_arquivo text, p_sql text)");
    expect(sql).toContain("encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') <> v_hash then");
    expect(sql).toContain("revoke all on function public.app_release_migration_apply(text, text, text) from public;");
    expect(sql).toContain("grant execute on function public.app_release_migration_apply(text, text, text) to anon, authenticated;");
  });

  it("continua logando apply (sucesso e falha) do mesmo jeito que a 231", () => {
    expect(sql).toContain("values (p_arquivo, 'apply', false, sqlerrm);");
    expect(sql).toContain("values (p_arquivo, 'apply', true);");
  });
});
