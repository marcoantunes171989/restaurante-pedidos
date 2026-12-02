// Migration 258 — Controle de Convênio (venda a prazo p/ empresa conveniada).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/258_convenio_titulos_a_receber.sql", "utf8").replace(/\r\n/g, "\n");

describe("migration 258 — schema do convênio é aditivo e idempotente", () => {
  it("cria tab_empresas_convenio e tab_fechamento_convenio com create table if not exists", () => {
    expect(sql).toContain("create table if not exists public.tab_empresas_convenio");
    expect(sql).toContain("create table if not exists public.tab_fechamento_convenio");
  });

  it("só adiciona colunas em tab_clientes e tab_lancamentos (add column if not exists)", () => {
    expect(sql).toMatch(/alter table public\.tab_clientes\s*\n\s*add column if not exists empresa_convenio_id/);
    expect(sql).toMatch(/alter table public\.tab_clientes[\s\S]*?add column if not exists documento/);
    expect(sql).toContain("add column if not exists cliente_id bigint references public.tab_clientes(id)");
    expect(sql).toContain("add column if not exists fechamento_convenio_id bigint");
  });

  it("a FK de fechamento_convenio_id é adicionada de forma condicional (sem IF NOT EXISTS, que o Postgres não aceita em ADD CONSTRAINT)", () => {
    expect(sql).toContain("select 1 from pg_constraint where conname = 'tab_lancamentos_fechamento_convenio_fk'");
    expect(sql).not.toMatch(/add constraint if not exists/i);
  });

  it("condicao_vencimento é restrita a dia_fixo/prazo_dias (check constraint)", () => {
    expect(sql).toContain("condicao_vencimento in ('dia_fixo', 'prazo_dias')");
  });
});

describe("migration 258 — app_fechar_conta gera título de convênio sem mudar o contrato existente", () => {
  const fn = sql.slice(sql.indexOf("-- Mesmo corpo da 227"), sql.indexOf("revoke all on function public.app_fechar_conta"));

  it("mantém a mesma assinatura (11 parâmetros) da migration 227", () => {
    expect(fn).toContain(
      "create or replace function public.app_fechar_conta(\n  p_pedido_ids     text[],\n  p_parcelas       jsonb,"
    );
    expect(fn).toContain("p_pontos_no_servidor boolean default false");
  });

  it("detecta parcela de convênio pela forma marcada tipo='convenio' em tab_formas_pagamento (não por id)", () => {
    expect(fn).toContain("f.nome = e ->> 'forma' and f.tipo = 'convenio'");
  });

  it("exige cliente identificado e vinculado a uma empresa antes de gerar o título", () => {
    expect(fn).toContain("raise exception 'convenio_sem_cliente'");
    expect(fn).toContain("raise exception 'convenio_sem_empresa'");
  });

  it("insere o título em tab_lancamentos como receita pendente, vinculado ao pagamento (v_pag) já gravado", () => {
    const insertConvenio = fn.slice(fn.indexOf("-- Convênio (258): gera o título"));
    expect(insertConvenio).toContain("insert into public.tab_lancamentos (loja_id, data, vencimento, descricao, tipo, categoria, valor, status, forma_pagamento, cliente_id, empresa_convenio_id, pagamento_id)");
    expect(insertConvenio).toContain("'receita', 'Convênio'");
    expect(insertConvenio).toContain("'pendente'");
    // Vem depois do insert em tab_pagamentos (onde v_pag é resolvido) e antes do movimento de caixa.
    expect(fn.indexOf("returning id into v_pag;")).toBeLessThan(fn.indexOf("-- Convênio (258): gera o título"));
    expect(fn.indexOf("-- Convênio (258): gera o título")).toBeLessThan(fn.indexOf("if p_caixa_id is not null then"));
  });

  it("não altera a lógica de troco/pontos/cupom já existente (strings-chave da 227 presentes e intactas)", () => {
    expect(fn).toContain("v_troco := v_recebido - v_total;");
    expect(fn).toContain("raise exception 'troco_acima_do_permitido'");
    expect(fn).toContain("v_por_ponto := round(v_regra.valor_por_ponto * 100);");
  });
});

describe("migration 258 — fechamento e baixa em lote", () => {
  it("app_convenio_gerar_fechamento só aceita títulos pendentes, da mesma empresa e ainda sem fechamento", () => {
    const fn = sql.slice(sql.indexOf("create or replace function public.app_convenio_gerar_fechamento"), sql.indexOf("create or replace function public.app_convenio_dar_baixa"));
    expect(fn).toContain("l.empresa_convenio_id is distinct from p_empresa_id or l.status <> 'pendente' or l.fechamento_convenio_id is not null");
    expect(fn).toContain("raise exception 'titulo_invalido_para_fechamento'");
  });

  it("app_convenio_dar_baixa propaga o pagamento do fechamento para todos os títulos vinculados", () => {
    const fn = sql.slice(sql.indexOf("create or replace function public.app_convenio_dar_baixa"), sql.indexOf("revoke all on function public.app_convenio_gerar_fechamento"));
    expect(fn).toContain("set status = 'pago', pago_em = now()");
    expect(fn).toContain("where fechamento_convenio_id = p_fechamento_id");
  });

  it("tem bloco de rollback documentado", () => {
    expect(sql).toContain("-- Rollback:");
    expect(sql).toContain("drop table if exists public.tab_fechamento_convenio;");
    expect(sql).toContain("drop table if exists public.tab_empresas_convenio;");
  });
});
