// Dia do pagamento e parte da venda em convênio (migration 391).
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { motivoDaRecusa } from "./financeiro.js";

const ler = (f) => readFileSync(`supabase/migrations/${f}.sql`, "utf8").replace(/\r\n/g, "\n");
const sql = ler("391_data_do_pagamento_e_convenio_recebido");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

describe("migration 391", () => {
  it("é a única 391, confere os requisitos e tem rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^391[_.]/.test(f))).toHaveLength(1);
    expect(codigo).toContain("precheck 391");
    expect(sql).toContain("-- Rollback:");
  });
  it("não altera nenhum lançamento já gravado", () => {
    expect(codigo).not.toMatch(/\bupdate\s+public\.|\bdelete\s+from/);
  });
  it("mantém todas as recusas da 390 e toda recusa tem texto na tela", () => {
    const recusas = (s) => [...s.matchAll(/raise exception '(lancamento_[a-z_]+)'/g)].map((m) => m[1]);
    const novas = recusas(sql);
    recusas(ler("390_lancamentos_protegidos")).forEach((r) => expect(novas).toContain(r));
    novas.forEach((c) => expect(motivoDaRecusa({ message: c }, "SEM TEXTO"), c).not.toBe("SEM TEXTO"));
  });
  it("valores cobrados continuam fechados ao visitante e por empresa", () => {
    expect(codigo).toContain("revoke all on function public.app_valores_cobrados(bigint) from public, anon");
    expect(codigo).toContain("raise exception 'forbidden'");
  });
});

describe("baixa pela tela", () => {
  it("envia só a situação e o dia", () => {
    const js = readFileSync("src/lib/supabase.js", "utf8");
    const fn = js.slice(js.indexOf("export async function darBaixaNoLancamento"), js.indexOf("export async function cancelarLancamento"));
    expect(fn).toContain("update({ status: 'pago', data_pagamento: dataPagamento })");
  });
});
