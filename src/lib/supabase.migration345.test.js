import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ARQUIVOS = [
  "349_usuario_inativo_sem_acesso.sql",
  "343_login_limite_tentativas.sql",
  "344_convenio_boleto_nota_por_loja.sql",
  "345_clientes_sem_hash_do_pin.sql",
];
const ler = (f) => readFileSync(`supabase/migrations/${f}`, "utf8").replace(/\r\n/g, "\n");

describe("migrations 343 a 345 e 349 (segurança)", () => {
  it.each(ARQUIVOS)("%s: número único, rollback, precheck, sem begin/commit", (f) => {
    const n = f.slice(0, 3);
    expect(readdirSync("supabase/migrations").filter((x) => x.startsWith(`${n}_`))).toEqual([f]);
    const sql = ler(f);
    expect(sql).toMatch(/\n-- Rollback:\n/);
    expect(sql).toContain(`precheck ${n}`);
    expect(sql.replace(/--[^\n]*/g, "")).not.toMatch(/^\s*(begin|commit);/im);
    expect(sql).not.toMatch(/drop column/i);
  });

  it("349 olha 'ativo' nos três helpers", () => {
    const sql = ler(ARQUIVOS[0]).split("-- Rollback:")[0];
    expect(sql.match(/v_ativo is false then/g)).toHaveLength(2);
    expect(sql).toContain("and u.ativo is not false");
  });

  it("343 fecha as funções ao navegador", () => {
    const sql = ler(ARQUIVOS[1]);
    for (const fn of ["app_login_tentativa", "app_login_acertou", "app_validar_login"]) {
      expect(sql).toContain(`revoke all on function public.${fn}(text, text) from public, anon, authenticated;`);
    }
  });

  it("344 confere a loja nas duas funções", () => {
    const sql = ler(ARQUIVOS[2]);
    expect(sql.match(/public\.app_pode_receber_pagamento\(v_loja\)/g)).toHaveLength(2);
    expect(sql.match(/raise exception 'forbidden'/g)).toHaveLength(2);
  });

  it("345 devolve os clientes sem o hash do PIN", () => {
    expect(ler(ARQUIVOS[3])).toContain("to_jsonb(c) - 'pin_convenio_hash'");
  });
});
