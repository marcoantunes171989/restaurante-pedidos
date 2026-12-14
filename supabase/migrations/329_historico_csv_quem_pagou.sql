-- Migration 329 — Exportação (CSV) do histórico de vendas traz quem pagou.
--
--  app_vendas_historico (a mesma da 226) passa a devolver "pagamentos" nas vendas em que alguém foi
--  identificado. Só consulta: não altera dados. Precisa da 226; a 324 é opcional. Pode rodar de novo.
--  O rollback volta a consulta para a versão da 226.

-- Rollback:
-- create or replace function public.app_vendas_historico(
--   p_loja_id bigint, p_de timestamptz default null, p_ate timestamptz default null, p_busca text default null,
--   p_forma text default null, p_pagina integer default 1, p_por_pagina integer default 50
-- ) returns jsonb language plpgsql stable security definer set search_path = public as $$
-- declare
--   v_lim   integer := least(greatest(coalesce(p_por_pagina, 50), 1), 500);
--   v_pag   integer := greatest(coalesce(p_pagina, 1), 1);
--   v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
--   v_res   jsonb;
-- begin
--   if p_loja_id is null or not public.app_pp_gestor_da_loja(p_loja_id) then raise exception 'forbidden'; end if;
--   if v_busca is not null then
--     v_busca := '%' || replace(replace(replace(left(v_busca, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
--   end if;
--   with filtradas as (
--     select v.*, e.criado_em as estornada_em, e.motivo as estorno_motivo, e.usuario_nome as estornada_por
--       from public.tab_venda v
--       left join public.tab_venda_estorno e on e.venda_id = v.id and e.loja_id = p_loja_id
--      where v.loja_id = p_loja_id
--        and (p_de is null or v.vendido_em >= p_de) and (p_ate is null or v.vendido_em <= p_ate)
--        and (p_forma is null or exists (select 1 from jsonb_array_elements(v.formas) f where f ->> 'forma' = p_forma))
--        and (v_busca is null or v.cliente_nome ilike v_busca or v.cliente_telefone ilike v_busca or v.mesa ilike v_busca
--             or v.cupom_codigo ilike v_busca or v.operador_nome ilike v_busca or array_to_string(v.pedidos_ids, ' ') ilike v_busca
--             or exists (select 1 from public.tab_venda_item i where i.loja_id = p_loja_id and i.venda_id = v.id and i.produto_nome ilike v_busca))
--   ), pagina as (
--     select * from filtradas order by vendido_em desc, id desc limit v_lim offset (v_pag - 1) * v_lim
--   )
--   select jsonb_build_object(
--     'total', (select count(*) from filtradas),
--     'resumo', (select jsonb_build_object(
--         'vendas', count(*) filter (where estornada_em is null),
--         'valor', coalesce(sum(total) filter (where estornada_em is null), 0),
--         'taxa', coalesce(sum(taxa_servico) filter (where estornada_em is null), 0),
--         'acrescimos', coalesce(sum(acrescimo) filter (where estornada_em is null), 0),
--         'descontos', coalesce(sum(desconto_manual + desconto_cupom) filter (where estornada_em is null), 0),
--         'custo', sum(custo_total) filter (where estornada_em is null),
--         'valorComCusto', sum(total - taxa_servico) filter (where custo_total is not null and estornada_em is null),
--         'semCusto', count(*) filter (where custo_total is null and estornada_em is null),
--         'estornadas', count(*) filter (where estornada_em is not null),
--         'valorEstornado', coalesce(sum(total) filter (where estornada_em is not null), 0)) from filtradas),
--     'formas', coalesce((select jsonb_agg(distinct f ->> 'forma') from public.tab_venda v, jsonb_array_elements(v.formas) f
--                          where v.loja_id = p_loja_id and (p_de is null or v.vendido_em >= p_de) and (p_ate is null or v.vendido_em <= p_ate)), '[]'::jsonb),
--     'linhas', coalesce((select jsonb_agg(jsonb_build_object(
--         'id', v.id, 'quando', v.vendido_em, 'origem', v.origem, 'pedidos', v.pedidos_ids, 'mesa', v.mesa, 'canal', v.canal,
--         'cliente', v.cliente_nome, 'telefone', v.cliente_telefone, 'operador', v.operador_nome, 'formas', v.formas,
--         'subtotal', v.subtotal, 'taxa', v.taxa_servico, 'acrescimo', v.acrescimo, 'descontoManual', v.desconto_manual,
--         'descontoCupom', v.desconto_cupom, 'cupom', v.cupom_codigo, 'total', v.total, 'itens', v.qtd_itens, 'custo', v.custo_total,
--         'estorno', case when v.estornada_em is not null then jsonb_build_object('quando', v.estornada_em, 'motivo', v.estorno_motivo, 'por', v.estornada_por) end,
--         'notas', public.app_pp_notas_dos_pedidos(p_loja_id, v.pedidos_ids)
--       ) order by v.vendido_em desc, v.id desc) from pagina v), '[]'::jsonb))
--     into v_res;
--   return v_res;
-- end;
-- $$;
-- drop function if exists public.app_pp_quem_pagou(bigint, bigint);

-- Parcelas da venda com o nome de quem pagou; null quando ninguém foi identificado.
create or replace function public.app_pp_quem_pagou(p_loja_id bigint, p_pagamento_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_pags jsonb := '[]'::jsonb;
  v_parc jsonb := '[]'::jsonb;
begin
  select coalesce(case when jsonb_typeof(g.detalhes) = 'array' then g.detalhes end, '[]'::jsonb) into v_pags
    from public.tab_pagamentos g where g.id = p_pagamento_id and g.loja_id = p_loja_id;
  -- Os parciais (324) são as primeiras parcelas do pagamento, na ordem do id, e é neles que está o nome.
  if to_regclass('public.tab_conta_parciais') is not null then
    select coalesce(jsonb_agg(jsonb_build_object('forma', c.forma, 'valor', c.valor, 'pagador', c.pagador) order by c.id), '[]'::jsonb)
      into v_parc
      from public.tab_conta_parciais c
     where c.loja_id = p_loja_id and c.pagamento_id = p_pagamento_id and c.estornado_em is null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('forma', t.e ->> 'forma', 'valor', t.e -> 'valor', 'pagador', t.e ->> 'pagador') order by t.n), '[]'::jsonb)
    into v_pags
    from (select x.e, x.n + 1000000 as n from jsonb_array_elements(coalesce(v_pags, '[]'::jsonb)) with ordinality x(e, n)
           where x.n > jsonb_array_length(v_parc)
          union all
          select y.e, y.n from jsonb_array_elements(v_parc) with ordinality y(e, n)) t;
  if not exists (select 1 from jsonb_array_elements(v_pags) a where nullif(a ->> 'pagador', '') is not null) then
    return null;
  end if;
  return v_pags;
end;
$$;
revoke all on function public.app_pp_quem_pagou(bigint, bigint) from public, anon, authenticated;

create or replace function public.app_vendas_historico(
  p_loja_id bigint, p_de timestamptz default null, p_ate timestamptz default null, p_busca text default null,
  p_forma text default null, p_pagina integer default 1, p_por_pagina integer default 50
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_lim   integer := least(greatest(coalesce(p_por_pagina, 50), 1), 500);
  v_pag   integer := greatest(coalesce(p_pagina, 1), 1);
  v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
  v_res   jsonb;
begin
  if p_loja_id is null or not public.app_pp_gestor_da_loja(p_loja_id) then raise exception 'forbidden'; end if;
  if v_busca is not null then
    v_busca := '%' || replace(replace(replace(left(v_busca, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  with filtradas as (
    select v.*, e.criado_em as estornada_em, e.motivo as estorno_motivo, e.usuario_nome as estornada_por
      from public.tab_venda v
      left join public.tab_venda_estorno e on e.venda_id = v.id and e.loja_id = p_loja_id
     where v.loja_id = p_loja_id
       and (p_de is null or v.vendido_em >= p_de) and (p_ate is null or v.vendido_em <= p_ate)
       and (p_forma is null or exists (select 1 from jsonb_array_elements(v.formas) f where f ->> 'forma' = p_forma))
       and (v_busca is null or v.cliente_nome ilike v_busca or v.cliente_telefone ilike v_busca or v.mesa ilike v_busca
            or v.cupom_codigo ilike v_busca or v.operador_nome ilike v_busca or array_to_string(v.pedidos_ids, ' ') ilike v_busca
            or exists (select 1 from public.tab_venda_item i where i.loja_id = p_loja_id and i.venda_id = v.id and i.produto_nome ilike v_busca))
  ), pagina as (
    select * from filtradas order by vendido_em desc, id desc limit v_lim offset (v_pag - 1) * v_lim
  )
  select jsonb_build_object(
    'total', (select count(*) from filtradas),
    -- Os valores somam só as vendas que continuam valendo.
    'resumo', (select jsonb_build_object(
        'vendas', count(*) filter (where estornada_em is null),
        'valor', coalesce(sum(total) filter (where estornada_em is null), 0),
        'taxa', coalesce(sum(taxa_servico) filter (where estornada_em is null), 0),
        'acrescimos', coalesce(sum(acrescimo) filter (where estornada_em is null), 0),
        'descontos', coalesce(sum(desconto_manual + desconto_cupom) filter (where estornada_em is null), 0),
        'custo', sum(custo_total) filter (where estornada_em is null),
        'valorComCusto', sum(total - taxa_servico) filter (where custo_total is not null and estornada_em is null),
        'semCusto', count(*) filter (where custo_total is null and estornada_em is null),
        'estornadas', count(*) filter (where estornada_em is not null),
        'valorEstornado', coalesce(sum(total) filter (where estornada_em is not null), 0)) from filtradas),
    'formas', coalesce((select jsonb_agg(distinct f ->> 'forma') from public.tab_venda v, jsonb_array_elements(v.formas) f
                         where v.loja_id = p_loja_id and (p_de is null or v.vendido_em >= p_de) and (p_ate is null or v.vendido_em <= p_ate)), '[]'::jsonb),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v.id, 'quando', v.vendido_em, 'origem', v.origem, 'pedidos', v.pedidos_ids, 'mesa', v.mesa, 'canal', v.canal,
        'cliente', v.cliente_nome, 'telefone', v.cliente_telefone, 'operador', v.operador_nome, 'formas', v.formas,
        'subtotal', v.subtotal, 'taxa', v.taxa_servico, 'acrescimo', v.acrescimo, 'descontoManual', v.desconto_manual,
        'descontoCupom', v.desconto_cupom, 'cupom', v.cupom_codigo, 'total', v.total, 'itens', v.qtd_itens, 'custo', v.custo_total,
        'estorno', case when v.estornada_em is not null then jsonb_build_object('quando', v.estornada_em, 'motivo', v.estorno_motivo, 'por', v.estornada_por) end,
        'notas', public.app_pp_notas_dos_pedidos(p_loja_id, v.pedidos_ids),
        'pagamentos', public.app_pp_quem_pagou(p_loja_id, v.pagamento_id)
      ) order by v.vendido_em desc, v.id desc) from pagina v), '[]'::jsonb))
    into v_res;
  return v_res;
end;
$$;
