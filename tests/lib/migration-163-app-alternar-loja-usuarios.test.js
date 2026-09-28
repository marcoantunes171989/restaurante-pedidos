import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { finalDefinition, parseFunctionDefs } from "../server/helpers/migration-sql.js";

// ════════════════════════════════════════════════════════════
// R23-B6M1N-M3 — supabase/migrations/163_app_alternar_loja_usuarios.sql
// AINDA NÃO EXECUTADA em nenhum ambiente. Estes testes NÃO acessam o
// Postgres e NÃO provam o comportamento em runtime da function (isso só
// é validado depois de aplicar a migration em DEV local — ver
// docs/dev/plano-aplicacao-dev-app_alternar_loja_usuarios.md, seção 5-6).
// São testes ESTÁTICOS/de contrato: garantem, por leitura de texto, que
// as invariantes de segurança exigidas pelo contrato (docs/dev/
// contrato-app-alternar-loja-usuarios.md) continuam presentes no SQL —
// servem para pegar uma edição futura que remova uma checagem por
// engano, não para atestar que a lógica está livre de bugs.
// ════════════════════════════════════════════════════════════

const SQL = readFileSync(
  new URL("../../supabase/migrations/163_app_alternar_loja_usuarios.sql", import.meta.url),
  "utf8",
);

describe("migration 163 — contrato estático de app_alternar_loja_usuarios", () => {
  it("define a function como security definer", () => {
    expect(SQL).toMatch(/create or replace function public\.app_alternar_loja_usuarios/i);
    expect(SQL).toMatch(/security definer/i);
  });

  it("resolve identidade via app_caller_email (nunca confia em id/role do cliente)", () => {
    expect(SQL).toMatch(/app_caller_email\(\)/);
    expect(SQL).not.toMatch(/p_email|p_operador_id|p_role/i);
  });

  it("exige operador ativo (ativo = true) antes de autorizar", () => {
    expect(SQL).toMatch(/coalesce\(v_caller\.ativo, false\) is not true/i);
  });

  it("exige admin (super_admin OU perfil administrativo OU ids_acesso admin)", () => {
    expect(SQL).toMatch(/v_caller\.super_admin/);
    expect(SQL).toMatch(/ids_acesso/);
  });

  it("isola por empresa: não-super só alterna a própria loja_id", () => {
    expect(SQL).toMatch(/v_caller\.loja_id <> p_loja_id/);
  });

  it("confirma que a loja existe antes de tocar em tab_usuarios", () => {
    expect(SQL).toMatch(/loja_nao_encontrada/);
  });

  it("aceita apenas p_ativo (boolean) — sem objeto de campos arbitrário", () => {
    const assinatura = SQL.match(/app_alternar_loja_usuarios\(p_loja_id bigint, p_ativo boolean\)/);
    expect(assinatura).not.toBeNull();
    expect(SQL).not.toMatch(/p_campos|p_patch/);
  });

  it("nunca toca usuário super_admin (proteção de usuário privilegiado)", () => {
    expect(SQL).toMatch(/coalesce\(super_admin, false\) is not true/);
  });

  it("faz as duas escritas (tab_lojas + tab_usuarios) na mesma function (transação implícita)", () => {
    expect(SQL).toMatch(/update public\.tab_lojas set ativo = p_ativo/i);
    expect(SQL).toMatch(/update public\.tab_usuarios/i);
  });

  it("valida parâmetros de entrada (loja_id e ativo não nulos)", () => {
    expect(SQL).toMatch(/p_loja_id is null/);
    expect(SQL).toMatch(/p_ativo is null/);
    expect(SQL).toMatch(/invalid_input/);
  });

  it("revoga tudo e concede EXECUTE só para authenticated (nunca anon)", () => {
    expect(SQL).toMatch(/revoke all on function public\.app_alternar_loja_usuarios\(bigint, boolean\) from public, anon, authenticated/i);
    expect(SQL).toMatch(/grant execute on function public\.app_alternar_loja_usuarios\(bigint, boolean\) to authenticated/i);
    expect(SQL).not.toMatch(/grant execute on function public\.app_alternar_loja_usuarios[^;]*to anon/i);
  });

  it("está marcada como proposta/não executada no cabeçalho", () => {
    expect(SQL).toMatch(/PROPOSTA, NÃO EXECUTADA/);
  });

  it("define set search_path = public na própria definição da RPC (não em ocorrência arbitrária do arquivo)", () => {
    const defs = parseFunctionDefs(["163_app_alternar_loja_usuarios.sql"]);
    const def = finalDefinition(defs, "app_alternar_loja_usuarios", 2);
    expect(def).not.toBeNull();
    expect(def.header).toMatch(/set\s+search_path\s*=\s*public/i);
  });
});
