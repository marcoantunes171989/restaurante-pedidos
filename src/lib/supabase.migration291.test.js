// Migration 291 — taxa de entrega cobrada no total do pedido (cardápio externo).
// Confere, no SQL real, que a taxa é guardada no pedido por gatilho (sem tocar
// na pub_criar_pedido_v2), que o fechamento soma a taxa depois do cupom e fora
// dos pontos, e que os corpos copiados mudam SÓ nas linhas da taxa.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verificarRollbackMigration } from "../../server/migration-rollback-check.js";

const ler = (f) => readFileSync(`supabase/migrations/${f}`, "utf8").replace(/\r\n/g, "\n");
const sql = ler("291_taxa_de_entrega_no_pedido.sql");
const semComentarios = sql.replace(/--[^\n]*/g, "");

/** Bloco "create or replace function public.<nome>(" … "$$;" (primeira ocorrência). */
function funcao(texto, nome) {
  const ini = texto.indexOf(`create or replace function public.${nome}(`);
  if (ini < 0) return null;
  const corpo = texto.indexOf("$$", texto.indexOf(" as $$", ini) + 3);
  return texto.slice(ini, texto.indexOf("$$;", corpo) + 3);
}

/** Linhas que só existem em `b` (e não em `a`), sem espaços nas pontas. */
function linhasNovas(a, b) {
  const base = a.split("\n").map((l) => l.trim());
  return b.split("\n").map((l) => l.trim()).filter((l) => l && !base.includes(l));
}

describe("migration 291 — escopo e segurança", () => {
  it("não toca pub_criar_pedido_v2 nem pub_criar_pedido_entrega", () => {
    expect(semComentarios).not.toMatch(/create or replace function public\.pub_criar_pedido/);
    expect(semComentarios).not.toMatch(/pub_criar_pedido_v2/);
  });

  it("não tem begin/commit explícitos (executor de PROD roda via EXECUTE)", () => {
    expect(semComentarios).not.toMatch(/^\s*(begin|commit)\s*;/im);
  });

  it("nada destrutivo fora do rollback", () => {
    expect(semComentarios).not.toMatch(/\b(delete\s+from|drop\s+table|drop\s+column|truncate)\b/i);
    expect(semComentarios).not.toMatch(/\bupdate\s+public\.tab_pedidos\b/i);
  });

  it("colunas aditivas com padrão 0", () => {
    expect(sql).toContain("alter table public.tab_pedidos add column if not exists taxa_entrega numeric(10,2) not null default 0;");
    expect(sql).toContain("alter table public.tab_venda  add column if not exists taxa_entrega numeric(14,2) not null default 0;");
    expect(sql).toContain("check (taxa_entrega >= 0)");
  });

  it("tem rollback válido para o Atualizar Produção", () => {
    const r = verificarRollbackMigration(sql, "291_taxa_de_entrega_no_pedido.sql");
    expect(r.ok, r.motivo).toBe(true);
    expect(r.rollback).toContain("drop trigger if exists trg_pp_pedido_taxa_entrega on public.tab_pedidos;");
  });
});

describe("migration 291 — gatilho guarda a taxa no pedido", () => {
  const gatilho = funcao(sql, "app_pp_pedido_taxa_entrega");

  it("é função de gatilho sem INSERT/UPDATE/DELETE (fora do write fence)", () => {
    expect(gatilho).toMatch(/returns trigger/);
    expect(gatilho.replace(/--[^\n]*/g, "")).not.toMatch(/\b(insert\s+into|update\s+\S+\s+set|delete\s+from)\b/i);
  });

  it("só pedido 'Externo · Entrega' recebe a taxa da loja; o resto fica 0", () => {
    expect(gatilho).toContain("~* '^\\s*Externo · Entrega\\y'");
    expect(gatilho).toContain("new.taxa_entrega := public.app_pp_taxa_entrega_da_loja(new.loja_id);");
    expect(gatilho).toContain("new.taxa_entrega := 0;");
  });

  it("valor guardado não muda depois (UPDATE mantém o antigo)", () => {
    expect(gatilho).toMatch(/if tg_op = 'UPDATE' then\s*\n\s*new\.taxa_entrega := old\.taxa_entrega;/);
    expect(sql).toMatch(/create trigger trg_pp_pedido_taxa_entrega\s*\n\s*before insert or update of taxa_entrega on public\.tab_pedidos\s*\n\s*for each row/);
  });

  it("troco precisa cobrir itens + taxa, com erro PPV2 mostrado ao cliente", () => {
    expect(gatilho).toContain("new.pagamento_troco_para < round(v_itens, 2) + new.taxa_entrega");
    expect(gatilho).toContain("raise exception 'PPV2: O valor deve ser de pelo menos %");
  });

  it("ajudante lê a taxa em reais ('5,99', '7', número) e recusa valor inválido", () => {
    const ajudante = funcao(sql, "app_pp_taxa_entrega_da_loja");
    expect(ajudante).toContain("jsonb_typeof(v_cfg -> 'taxaEntrega') = 'number'");
    expect(ajudante).toContain("replace(replace(v_s, '.', ''), ',', '.')");
    expect(ajudante).toContain("if v_val is null or v_val < 0 or v_val > 99999999 then return 0; end if;");
  });

  it("ajudante e gatilho fechados para anon/authenticated", () => {
    expect(sql).toContain("revoke all on function public.app_pp_taxa_entrega_da_loja(bigint) from public, anon, authenticated;");
    expect(sql).toContain("revoke all on function public.app_pp_pedido_taxa_entrega() from public, anon, authenticated;");
  });
});

describe("migration 291 — app_fechar_conta = corpo da 260 + taxa de entrega", () => {
  const antes = funcao(ler("260_convenio_nota_individual.sql"), "app_fechar_conta");
  const depois = funcao(sql, "app_fechar_conta");

  it("só as linhas da taxa mudaram", () => {
    expect(linhasNovas(antes, depois)).toEqual([
      "v_entrega   bigint := 0;  -- 291: taxa de entrega gravada nos pedidos (centavos)",
      "round(coalesce(sum(i.valor) filter (where coalesce(p.mesa, '') !~* '^\\s*Externo · (Retirada|Entrega)\\y'), 0) * 100),",
      "round(coalesce(sum(coalesce(p.taxa_entrega, 0)), 0) * 100)",
      "into v_qtd, v_lojas, v_loja, v_mesa, v_comandas, v_telefone, v_tel_conta, v_compra, v_base_taxa, v_entrega",
      "-- 291: a taxa de entrega entra depois do cupom (o cupom não abate a entrega).",
      "v_total := v_antes - v_cupom + v_entrega;",
      "'subtotal', v_compra / 100.0, 'taxaServico', v_taxa / 100.0, 'taxaEntrega', v_entrega / 100.0, 'acrescimo', v_acr / 100.0, 'descontoManual', v_desc / 100.0,",
      "select *, case when n < qtd then case when soma > 0 then round((v_total - v_entrega) * peso / soma) else 0 end end as parte from somados",
      "select *, coalesce(parte, (v_total - v_entrega) - coalesce(sum(parte) over (), 0)) as centavos from partes",
    ]);
  });

  it("cupom é calculado antes da taxa; limites de desconto continuam sobre os itens", () => {
    expect(depois.indexOf("cupom_validar(v_loja, v_codigo, v_antes / 100.0")).toBeLessThan(depois.indexOf("v_total := v_antes - v_cupom + v_entrega;"));
    expect(depois).toContain("v_max := public.app_pp_limite_centavos(v_cfg -> 'desconto', v_compra);");
  });

  it("mesmas permissões da 260", () => {
    expect(sql).toContain("revoke all on function public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean) from public, anon;");
    expect(sql).toContain("grant execute on function public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean) to authenticated;");
  });
});

describe("migration 291 — histórico de vendas e relatórios", () => {
  it("app_pp_registrar_venda = corpo da 225 + taxa_entrega", () => {
    const antes = funcao(ler("225_historico_de_vendas_e_de_estoque.sql"), "app_pp_registrar_venda");
    const depois = funcao(sql, "app_pp_registrar_venda");
    expect(linhasNovas(antes, depois)).toEqual([
      "cliente_id, cliente_nome, cliente_telefone, operador_id, operador_nome, formas, subtotal, taxa_servico, taxa_entrega, acrescimo,",
      "coalesce(public.app_pp_numero(c -> 'taxaEntrega'), 0),",
    ]);
  });

  it("app_valores_cobrados devolve taxaEntrega (0 em pagamento antigo)", () => {
    expect(funcao(sql, "app_valores_cobrados")).toContain("'taxaEntrega', coalesce(g.composicao -> 'taxaEntrega', '0'::jsonb)");
  });
});
