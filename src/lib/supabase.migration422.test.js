// Migration 422 — isolamento entre empresas.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verificarRollbackMigration } from "../../server/migration-rollback-check.js";

const ARQUIVO = "supabase/migrations/422_isolamento_entre_empresas.sql";
const sql = readFileSync(ARQUIVO, "utf8").replace(/\r\n/g, "\n");
const aplica = sql.slice(0, sql.indexOf("-- Rollback:"));
const funcao = (nome) => {
  const inicio = aplica.indexOf(`create or replace function public.${nome}(`);
  return aplica.slice(inicio, aplica.indexOf("$function$;", inicio));
};

describe("migration 422 — isolamento entre empresas", () => {
  it.each(["app_loja_id", "app_is_super"])("%s decide pelo cadastro, nunca pelo token", (nome) => {
    expect(funcao(nome)).toContain("from public.tab_usuarios u");
    expect(funcao(nome)).toContain("u.ativo is not false");
    expect(funcao(nome)).not.toMatch(/auth\.jwt|request\.jwt|v_claim/);
  });

  it("PIN de convênio confere a empresa e a permissão antes de gravar", () => {
    const corpo = funcao("app_convenio_cliente_definir_pin");
    const gravacao = corpo.indexOf("update public.tab_clientes");
    expect(corpo.indexOf("public.app_loja_id() = v_loja")).toBeGreaterThan(0);
    expect(corpo.indexOf("public.app_loja_id() = v_loja")).toBeLessThan(gravacao);
    expect(corpo.indexOf("raise exception 'forbidden'")).toBeLessThan(gravacao);
    expect(corpo).toContain("where id = p_cliente_id and loja_id = v_loja");
  });

  it("convênio bloqueado só responde para a própria empresa", () => {
    expect(funcao("app_convenio_empresa_bloqueada")).toContain("e.loja_id = public.app_loja_id()");
  });

  it("cupom: trava por empresa e fechado ao visitante anônimo", () => {
    expect(aplica).toContain("p_loja_id <> public.app_loja_id()");
    expect(aplica).toContain("revoke all on function public.cupom_validar(bigint,text,numeric,text) from public, anon;");
  });

  it("imagem só na pasta da própria empresa", () => {
    expect(aplica).toContain("(storage.foldername(name))[1] = (select public.app_loja_id())::text");
  });

  it("notificações: o navegador só grava lido_em", () => {
    expect(aplica).toContain("revoke insert, update, delete on public.tab_notificacoes from anon, authenticated;");
    expect(aplica).toContain("grant update (lido_em) on public.tab_notificacoes to authenticated;");
  });

  it("aplica e desfaz também onde as tabelas de notificações não existem", () => {
    const desfaz = sql.slice(sql.indexOf("-- Rollback:"));
    for (const trecho of [aplica, desfaz]) {
      const trava = trecho.indexOf("if to_regclass('public.tab_notificacoes') is null");
      expect(trava).toBeGreaterThan(0);
      expect(trava).toBeLessThan(trecho.search(/(revoke|grant) insert, update, delete on public\.tab_notificacoes/));
      expect(trava).toBeLessThan(trecho.indexOf("drop trigger if exists trg_push_subs_loja_cadastro"));
    }
    expect(aplica.slice(0, aplica.indexOf("begin;\n\ncreate"))).not.toContain("to_regclass");
  });

  it("tem rollback válido para a tela Atualizar Produção", () => {
    expect(verificarRollbackMigration(sql, ARQUIVO)).toMatchObject({ ok: true, escopo: "prod" });
  });
});
