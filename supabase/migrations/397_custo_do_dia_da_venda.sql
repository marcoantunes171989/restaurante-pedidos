-- ════════════════════════════════════════════════════════════
--  397 — Relatórios: margem com o custo do dia da venda
--
--  Escopo-release: prod
--
--  Antes: o custo de cada item já era gravado no fechamento (225), mas Dashboard e Relatórios
--  usavam o custo do cadastro de hoje. Reajustar um custo mudava o lucro das vendas antigas, e
--  produto renomeado perdia a margem.
--
--  Agora: app_custos_das_vendas entrega o custo gravado dos itens em que ele é diferente do
--  cadastro atual. Nos outros o cadastro já dá o valor certo, e a resposta fica pequena.
--   * mesmos limites de app_valores_cobrados (391): 400 dias e 20 mil vendas;
--   * item sem custo no dia da venda vem com custo nulo e fica fora do lucro, mesmo que o produto
--     ganhe custo depois (decisão do Marco, 26/12/2026). Vale também para a venda reconstruída
--     pela 225, que nunca teve custo;
--   * só quem tem o painel administrativo lê (390).
--
--  Só leitura: nenhum dado, tabela ou regra é alterado. Ordem: antes ou depois do app; sem esta
--  migration, o app novo segue com o custo do cadastro.
--  Requer 225 e 390; idempotente.
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regclass('public.tab_venda') is null or to_regclass('public.tab_venda_item') is null
     or to_regprocedure('public.app_pp_financeiro_pode(bigint)') is null
     or to_regprocedure('public.app_is_super()') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'tab_venda_item' and column_name = 'custo_unitario') then
    raise exception 'precheck 397: aplique antes as migrations 225 e 390. Nada foi alterado.';
  end if;
end;
$pre$;

create or replace function public.app_custos_das_vendas(p_loja_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (case when p_loja_id is null then coalesce(public.app_is_super(), false)
               else coalesce(public.app_pp_financeiro_pode(p_loja_id), false) end) then
    raise exception 'forbidden';
  end if;
  return coalesce((
    with vendas as (
      select v.id, v.loja_id from public.tab_venda v
       where (p_loja_id is null or v.loja_id = p_loja_id)
         and v.vendido_em > now() - interval '400 days'
       order by v.id desc limit 20000
    ), cadastro as (  -- o app acha o custo pelo nome; com nome repetido e custos diferentes, o gravado vai sempre
      select pr.loja_id, pr.nome, min(coalesce(pr.custo, 0)) as menor, max(coalesce(pr.custo, 0)) as maior
        from public.tab_produtos pr
       where p_loja_id is null or pr.loja_id = p_loja_id
       group by pr.loja_id, pr.nome
    ), gravados as (  -- mesmo nome e custos diferentes no pedido: média pela quantidade; algum sem custo: não se sabe (null)
      select i.loja_id, i.pedido_id, i.produto_nome,
             case when bool_and(coalesce(i.custo_unitario, 0) > 0)
                  then round(coalesce(sum(i.custo_unitario * i.quantidade) / nullif(sum(i.quantidade), 0), max(i.custo_unitario)), 4) end as custo
        from vendas v
        join public.tab_venda_item i on i.loja_id = v.loja_id and i.venda_id = v.id
       where i.pedido_id is not null
       group by i.loja_id, i.pedido_id, i.produto_nome
    ), diferentes as (
      select g.* from gravados g
        left join cadastro c on c.loja_id = g.loja_id and c.nome = g.produto_nome
       where coalesce(c.menor, 0) <> coalesce(g.custo, 0) or coalesce(c.maior, 0) <> coalesce(g.custo, 0)
    )
    select jsonb_agg(jsonb_build_object('pedido', g.pedido_id, 'produto', g.produto_nome, 'custo', g.custo)) from diferentes g
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.app_custos_das_vendas(bigint) from public, anon;
grant execute on function public.app_custos_das_vendas(bigint) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | true | false
select to_regprocedure('public.app_custos_das_vendas(bigint)') is not null                         as funcao_criada,
       has_function_privilege('authenticated', 'public.app_custos_das_vendas(bigint)', 'execute') as equipe_executa,
       has_function_privilege('anon', 'public.app_custos_das_vendas(bigint)', 'execute')          as visitante_executa;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop function if exists public.app_custos_das_vendas(bigint);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
