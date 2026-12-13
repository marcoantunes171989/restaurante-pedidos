-- ════════════════════════════════════════════════════════════
--  316 — Número curto do pedido também para o CLIENTE (cardápio externo,
--        tablet, "Meus pedidos", aviso de pedido pronto).
--
--  Problema: pub_acompanhar_pedidos não devolvia o número curto (247); o
--  cardápio inventava "#" + 4 últimos dígitos do id (PED-020792925 → #2925)
--  enquanto o caixa/cozinha mostravam #1. Agora a função devolve numero e
--  numero_dia e o cardápio mostra o MESMO número das outras telas.
--
--  Só acrescenta duas chaves ao JSON; o resto do corpo é o da 292
--  (proteção 216, entrega 289/292). Requer a 247 e a 292. Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- create or replace function public.pub_acompanhar_pedidos(
--   p_loja_id bigint, p_telefone text default null, p_comanda text default null
-- ) returns jsonb
-- language plpgsql volatile security definer set search_path = public as $$
-- declare
--   v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
--   v_com text := nullif(btrim(coalesce(p_comanda, '')), '');
--   v_por_telefone boolean;
-- begin
--   if p_loja_id is null or not exists (select 1 from public.tab_lojas l where l.id = p_loja_id and l.ativo is not false) then
--     return '[]'::jsonb;
--   end if;
--   v_por_telefone := length(v_tel) >= 10;
--   if not v_por_telefone and v_com is null then return '[]'::jsonb; end if;
--
--   if not public.app_limite_publico(
--        case when v_por_telefone then 'acompanhar_telefone' else 'acompanhar_comanda' end,
--        p_loja_id,
--        case when v_por_telefone then v_tel else v_com end,
--        case when v_por_telefone then 60 else 150 end,
--        10) then
--     raise exception 'Muitas tentativas. Aguarde alguns minutos.' using errcode = 'PT429';
--   end if;
--
--   return coalesce((
--     select jsonb_agg(t.x order by t.quando)
--       from (
--         select p.criado_em as quando,
--                jsonb_build_object(
--                  'id', p.id, 'mesa', p.mesa, 'comanda', p.comanda, 'cliente', null,
--                  'status', p.status, 'status_pagamento', p.status_pagamento,
--                  'criado_em', p.criado_em, 'atualizado_em', to_jsonb(p)->'atualizado_em',
--                  'preparo_em', to_jsonb(p)->'preparo_em', 'pronto_em', to_jsonb(p)->'pronto_em',
--                  'itens', p.itens, 'motivo_cancelamento', to_jsonb(p)->'motivo_cancelamento',
--                  'loja_id', p.loja_id,
--                  'cliente_telefone', case when v_por_telefone then p.cliente_telefone end,
--                  'setor_status', coalesce(to_jsonb(p)->'setor_status', '{}'::jsonb),
--                  'pagamento_forma', to_jsonb(p)->'pagamento_forma', 'pagamento_momento', to_jsonb(p)->'pagamento_momento',
--                  'pagamento_troco_para', to_jsonb(p)->'pagamento_troco_para',
--                  'entregador_nome', to_jsonb(p)->'entregador_nome',
--                  'saiu_entrega_em', to_jsonb(p)->'saiu_entrega_em',
--                  'codigo_entrega', case when v_por_telefone then to_jsonb(p)->'codigo_entrega' end,
--                  'taxa_entrega', coalesce(to_jsonb(p)->'taxa_entrega', '0'::jsonb),
--                  'entregue_cliente_em', to_jsonb(p)->'entregue_cliente_em'
--                ) as x
--           from public.tab_pedidos p
--          where p.loja_id = p_loja_id
--            and ((v_por_telefone and p.cliente_telefone = v_tel)
--              or (not v_por_telefone and p.comanda = v_com))
--            and (p.criado_em > now() - interval '24 hours' or coalesce(p.status_pagamento, '') <> 'pago')
--          order by p.criado_em desc
--          limit 50
--       ) t), '[]'::jsonb);
-- end;
-- $$;
-- notify pgrst, 'reload schema';


begin;

do $pre$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_pedidos' and column_name = 'numero_dia') then
    raise exception 'precheck 316: falta a migration 247 (número curto); nada foi alterado';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.pub_acompanhar_pedidos(bigint, text, text)') and (position('[entrega 292]' in p.prosrc) > 0 or position('[numero 316]' in p.prosrc) > 0)) then
    raise exception 'precheck 316: pub_acompanhar_pedidos não é a versão da migration 292; nada foi alterado';
  end if;
end;
$pre$;

create or replace function public.pub_acompanhar_pedidos(
  p_loja_id bigint, p_telefone text default null, p_comanda text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
-- [protecao 216] sem nome do cliente; telefone só volta para quem consultou por ele.
-- [entrega 289] entregador e hora de saída; o código de entrega só para quem consultou pelo telefone.
-- [entrega 292] hora em que o entregador confirmou a entrega com o código.
-- [numero 316] número curto do pedido (e o dia dele), o mesmo mostrado em todas as telas.
declare
  v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_com text := nullif(btrim(coalesce(p_comanda, '')), '');
  v_por_telefone boolean;
begin
  if p_loja_id is null or not exists (select 1 from public.tab_lojas l where l.id = p_loja_id and l.ativo is not false) then
    return '[]'::jsonb;
  end if;
  v_por_telefone := length(v_tel) >= 10;
  if not v_por_telefone and v_com is null then return '[]'::jsonb; end if;

  if not public.app_limite_publico(
       case when v_por_telefone then 'acompanhar_telefone' else 'acompanhar_comanda' end,
       p_loja_id,
       case when v_por_telefone then v_tel else v_com end,
       case when v_por_telefone then 60 else 150 end,
       10) then
    raise exception 'Muitas tentativas. Aguarde alguns minutos.' using errcode = 'PT429';
  end if;

  return coalesce((
    select jsonb_agg(t.x order by t.quando)
      from (
        select p.criado_em as quando,
               jsonb_build_object(
                 'id', p.id, 'numero', to_jsonb(p)->'numero', 'numero_dia', to_jsonb(p)->'numero_dia', 'mesa', p.mesa, 'comanda', p.comanda, 'cliente', null,
                 'status', p.status, 'status_pagamento', p.status_pagamento,
                 'criado_em', p.criado_em, 'atualizado_em', to_jsonb(p)->'atualizado_em',
                 'preparo_em', to_jsonb(p)->'preparo_em', 'pronto_em', to_jsonb(p)->'pronto_em',
                 'itens', p.itens, 'motivo_cancelamento', to_jsonb(p)->'motivo_cancelamento',
                 'loja_id', p.loja_id,
                 'cliente_telefone', case when v_por_telefone then p.cliente_telefone end,
                 'setor_status', coalesce(to_jsonb(p)->'setor_status', '{}'::jsonb),
                 'pagamento_forma', to_jsonb(p)->'pagamento_forma', 'pagamento_momento', to_jsonb(p)->'pagamento_momento',
                 'pagamento_troco_para', to_jsonb(p)->'pagamento_troco_para',
                 'entregador_nome', to_jsonb(p)->'entregador_nome',
                 'saiu_entrega_em', to_jsonb(p)->'saiu_entrega_em',
                 'codigo_entrega', case when v_por_telefone then to_jsonb(p)->'codigo_entrega' end,
                 'taxa_entrega', coalesce(to_jsonb(p)->'taxa_entrega', '0'::jsonb),
                 'entregue_cliente_em', to_jsonb(p)->'entregue_cliente_em'
               ) as x
          from public.tab_pedidos p
         where p.loja_id = p_loja_id
           and ((v_por_telefone and p.cliente_telefone = v_tel)
             or (not v_por_telefone and p.comanda = v_com))
           and (p.criado_em > now() - interval '24 hours' or coalesce(p.status_pagamento, '') <> 'pago')
         order by p.criado_em desc
         limit 50
      ) t), '[]'::jsonb);
end;
$$;
commit;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select
  position('[numero 316]' in (select p.prosrc from pg_proc p where p.oid = 'public.pub_acompanhar_pedidos(bigint, text, text)'::regprocedure)) > 0 as acompanhamento_devolve_numero,
  has_function_privilege('anon', 'public.pub_acompanhar_pedidos(bigint, text, text)', 'execute') as cliente_ainda_consulta;
