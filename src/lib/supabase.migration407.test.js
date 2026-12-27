// Fornecedores e data da compra (migration 407).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRollbackSql } from "../../server/release-prod-migrate.js";
import { motivoDaRecusa } from "./financeiro.js";

const ler = (nome) => readFileSync(`supabase/migrations/${nome}`, "utf8").replace(/\r\n/g, "\n");
const sql = ler("407_fornecedores.sql");
const codigo = sql.replace(/--[^\n]*/g, "");
// A mesma conta do precheck: sem comentário, e com todo espaço igual.
const digital = (texto, nome) => {
  const de = texto.indexOf(`create or replace function public.${nome}(`);
  return createHash("md5").update(texto.slice(de).split("$$")[1].replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim()).digest("hex");
};
const RECRIADAS = { app_pp_serie_gerar: "399_contas_parceladas_e_recorrentes.sql", app_lancamento_serie_criar: "399_contas_parceladas_e_recorrentes.sql",
  app_lancamento_serie_alterar: "399_contas_parceladas_e_recorrentes.sql", app_pp_lancamento_auditar: "390_lancamentos_protegidos.sql" };

describe("migration 407", () => {
  it("é a única 407 e não apaga nem altera conta ao aplicar", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^407[_.]/.test(f))).toHaveLength(1);
    expect(codigo).not.toMatch(/\bdelete\s+from|\btruncate\b/);
    expect(codigo.replace(/\$\$[\s\S]*?\$\$/g, "")).not.toMatch(/\bupdate\s+public\./);
  });
  it.each(Object.entries(RECRIADAS))("o precheck conhece o corpo antigo e o novo de %s, e o desfazer devolve o antigo", (nome, arquivo) => {
    const [, antes, nesta] = sql.match(new RegExp(`\\('${nome}', '([0-9a-f]{32})', '([0-9a-f]{32})'\\)`));
    expect([digital(ler(arquivo), nome), digital(sql, nome), digital(parseRollbackSql(sql), nome)]).toEqual([antes, nesta, antes]);
  });
  it("toda função fica fechada ao visitante, e as internas também ao usuário", () => {
    const funcoes = [...new Set([...codigo.matchAll(/create or replace function public\.(app_[a-z_]+)/g)].map((m) => m[1]))];
    expect(funcoes).toHaveLength(17);
    funcoes.forEach((f) => expect(codigo, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon${f.startsWith("app_pp_") ? ", authenticated" : ""};`)));
    expect(codigo).toContain("revoke all on table public.tab_fornecedores from public, anon, authenticated");
  });
  it("toda recusa tem texto na tela", () => {
    const recusas = [...new Set([...codigo.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]))];
    expect(recusas.length).toBeGreaterThan(15);
    recusas.forEach((c) => expect(motivoDaRecusa({ message: c }, "SEM TEXTO"), c).not.toBe("SEM TEXTO"));
    expect(motivoDaRecusa({ message: "fornecedor_inativo", details: "Ambev $&" }, "")).toBe('"Ambev $&" está inativo. Reative em Fornecedores ou escolha outro.');
    expect(motivoDaRecusa({ message: 'insert or update on table "tab_lancamentos" violates foreign key constraint "fk_lancamento_fornecedor"' }, "")).toContain("Fornecedor não encontrado");
    expect(motivoDaRecusa({ message: "serie_motivo_da_data" }, "")).toBe("Escreva o motivo para trocar a data da compra (pelo menos 5 letras).");
  });
});
