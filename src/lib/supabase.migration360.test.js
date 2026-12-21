import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const sql = ler("supabase/migrations/360_caixa_controle_financeiro_pdv_operador.sql");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();
const cliente = ler("src/lib/supabase.js");

describe("migration 360 — controle financeiro do caixa, PDV e operador com senha", () => {
  it("é a única migration 360", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^360[_.]/.test(f))).toHaveLength(1);
  });
  it("cria PDV e política por loja, com um só PDV padrão por loja", () => {
    expect(codigo).toContain("create table if not exists public.tab_pdvs");
    expect(codigo).toContain("create table if not exists public.tab_caixa_politica");
    expect(codigo).toMatch(/unique index if not exists uq_tab_pdvs_padrao_por_loja[\s\S]*where padrao/);
    expect(codigo).toContain("unique (loja_id, codigo)");
  });
  it("política Não exige PDV ativo e nenhum caixa aberto; Sim não exige nada", () => {
    expect(codigo).toMatch(/new\.controla is false[\s\S]*pdv_obrigatorio[\s\S]*caixa_aberto/);
  });
  it("o banco exige PDV, operador e senha ao abrir e operador e senha ao fechar", () => {
    const gatilho = codigo.slice(codigo.indexOf("function public.tg_caixa_controle"), codigo.indexOf("create trigger tg_caixa_controle"));
    expect(gatilho).toContain("operador_senha_incorreta");
    expect(gatilho).toContain("pdv_obrigatorio");
    expect(gatilho).toContain("caixa_nao_controlado");
    expect(gatilho).toContain("new.senha_operador := null");
    expect(gatilho).toContain("if v_controla is null then return new");
  });
  it("a senha só existe como hash bcrypt e nunca é legível pelo app", () => {
    expect(codigo).toContain("crypt(new.senha_nova, gen_salt('bf'");
    expect(codigo).toContain("new.senha_nova := null");
    expect(codigo).toContain("revoke select on public.tab_operadores_caixa from authenticated");
    expect(codigo).toMatch(/grant select \(id, loja_id, nome, codigo, ativo, criado_em, tem_senha\)/);
    expect(codigo).not.toMatch(/grant select \([^)]*senha_hash/);
  });
  it("operador novo exige senha; gestão é quem grava", () => {
    expect(codigo).toContain("operador_senha_obrigatoria");
    expect(codigo).toContain("app_caixa_pode_gerir(loja_id)");
  });
  it("não cria função que grave em tabela de negócio (write fence do PDB)", () => {
    const funcoes = codigo.match(/create or replace function[\s\S]*?\$\$;|create or replace function[\s\S]*?end \$\$;/g) || [];
    expect(funcoes.length).toBeGreaterThan(3);
    for (const f of funcoes) expect(f).not.toMatch(/\b(insert\s+into|update\s+public\.|delete\s+from)/);
  });
  it("o app lista colunas explícitas do operador (nunca *)", () => {
    expect(cliente).toMatch(/COLUNAS_OPERADOR_CAIXA = 'id,loja_id,nome,codigo,ativo,criado_em,tem_senha'/);
    expect(cliente).not.toMatch(/from\('tab_operadores_caixa'\)\.select\('\*'\)/);
  });
});
