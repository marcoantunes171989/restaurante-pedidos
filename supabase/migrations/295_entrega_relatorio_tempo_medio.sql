-- ════════════════════════════════════════════════════════════
--  295 — Entrega: relatório de tempo médio de entrega
--
--  Requer a 292. Roda no HOMOLOGAÇÃO e na PRODUÇÃO; rode primeiro no
--  HOMOLOGAÇÃO. Só cria uma função de LEITURA (não grava nada), por isso
--  não muda o write fence PDB-I2D1.
--
--  app_relatorio_entregas(loja, dias) — gestor da loja (super admin escolhe
--  a loja). Considera os pedidos despachados nos últimos N dias (1 a 90) e
--  devolve, no geral e por entregador:
--    • entregas (despachadas) e confirmadas (com o código do cliente);
--    • média do pedido até a saída (preparo + espera), em minutos;
--    • média da saída até a entrega (rota), em minutos;
--    • média do pedido até a entrega (total), em minutos.
--  As médias de rota e total usam só as entregas confirmadas.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- revoke execute on function public.app_relatorio_entregas(bigint, integer) from authenticated;
-- drop function if exists public.app_relatorio_entregas(bigint, integer);
-- notify pgrst, 'reload schema';

begin;

do $pre$
begin
  if to_regprocedure('public.app_entrega_confirmar(text, text)') is null then
    raise exception 'precheck 295: falta a migration 292 (aplicativo do entregador); nada foi alterado';
  end if;
end;
$pre$;

create or replace function public.app_relatorio_entregas(p_loja_id bigint default null, p_dias integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_loja   bigint;
  v_dias   integer := least(greatest(coalesce(p_dias, 7), 1), 90);
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;
  if not (coalesce(v_caller.super_admin, false)
          or lower(coalesce(v_caller.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
          or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]))) then
    raise exception 'forbidden';
  end if;
  v_loja := case when coalesce(v_caller.super_admin, false) then p_loja_id else v_caller.loja_id end;
  if v_loja is null then
    raise exception 'loja_obrigatoria';
  end if;

  return (
    with base as (
      select p.entregador_id,
             coalesce(e.nome, p.entregador_nome, 'Sem nome') as nome,
             extract(epoch from (p.saiu_entrega_em - p.criado_em)) / 60.0          as min_saida,
             extract(epoch from (p.entregue_cliente_em - p.saiu_entrega_em)) / 60.0 as min_rota,
             extract(epoch from (p.entregue_cliente_em - p.criado_em)) / 60.0       as min_total,
             (p.entregue_cliente_em is not null) as confirmada
        from public.tab_pedidos p
        left join public.tab_entregadores e on e.id = p.entregador_id
       where p.loja_id = v_loja
         and p.saiu_entrega_em is not null
         and p.saiu_entrega_em > now() - make_interval(days => v_dias)
         and p.status <> 'cancelado'
    )
    select jsonb_build_object(
      'dias', v_dias,
      'resumo', (select jsonb_build_object(
                   'entregas', count(*),
                   'confirmadas', count(*) filter (where confirmada),
                   'mediaSaidaMin', round(avg(min_saida)::numeric, 1),
                   'mediaRotaMin', round((avg(min_rota) filter (where confirmada))::numeric, 1),
                   'mediaTotalMin', round((avg(min_total) filter (where confirmada))::numeric, 1))
                   from base),
      'porEntregador', coalesce((select jsonb_agg(x order by (x->>'entregas')::int desc, x->>'nome')
                   from (select jsonb_build_object(
                           'entregadorId', entregador_id, 'nome', min(nome),
                           'entregas', count(*),
                           'confirmadas', count(*) filter (where confirmada),
                           'mediaRotaMin', round((avg(min_rota) filter (where confirmada))::numeric, 1),
                           'mediaTotalMin', round((avg(min_total) filter (where confirmada))::numeric, 1)) as x
                           from base group by entregador_id) g), '[]'::jsonb)
    )
  );
end;
$$;
revoke all on function public.app_relatorio_entregas(bigint, integer) from public, anon, authenticated;
grant execute on function public.app_relatorio_entregas(bigint, integer) to authenticated;
comment on function public.app_relatorio_entregas(bigint, integer) is
  'Tempo médio de entrega da loja nos últimos N dias, no geral e por entregador (migration 295). Só leitura.';

notify pgrst, 'reload schema';

commit;
