-- ════════════════════════════════════════════════════════════
--  308 — Entrega: trajeto de uma entrega e comprovante do ponto da confirmação
--
--  Requer a 306 (GPS do entregador). Roda primeiro no HOMOLOGAÇÃO.
--  Só cria uma função de LEITURA (não grava nada): não muda o write fence.
--
--  app_entrega_trajeto(pedido) — gestor da loja do pedido (super admin: qualquer loja):
--    • o caminho que o entregador fez da saída do pedido até a confirmação com
--      o código (ou até agora, se ainda está na rua);
--    • o COMPROVANTE: o último ponto de GPS até 3 minutos antes da confirmação
--      (o celular manda um ponto na hora em que o entregador digita o código);
--    • o endereço do cliente, para a tela calcular a distância.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- begin;
-- drop function if exists public.app_entrega_trajeto(text);
-- notify pgrst, 'reload schema';
-- commit;

begin;

do $pre$
begin
  if to_regclass('public.tab_entregador_localizacao') is null then
    raise exception 'precheck 308: falta a migration 306 (GPS do entregador); nada foi alterado';
  end if;
end;
$pre$;

create or replace function public.app_entrega_trajeto(p_pedido_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_pedido public.tab_pedidos%rowtype;
  v_fim    timestamptz;
  v_comp   record;
  v_comprovante jsonb;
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

  select * into v_pedido from public.tab_pedidos p where p.id = p_pedido_id;
  if not found or (not coalesce(v_caller.super_admin, false) and v_pedido.loja_id is distinct from v_caller.loja_id) then
    raise exception 'pedido_nao_encontrado';
  end if;
  if v_pedido.saiu_entrega_em is null or v_pedido.entregador_id is null then
    return jsonb_build_object('ok', false, 'codigo', 'nao_despachado');
  end if;

  v_fim := coalesce(v_pedido.entregue_cliente_em, least(now(), v_pedido.saiu_entrega_em + interval '6 hours'));

  if v_pedido.entregue_cliente_em is not null then
    select l.lat, l.lng, l.precisao_m, l.registrado_em into v_comp
      from public.tab_entregador_localizacao l
     where l.entregador_id = v_pedido.entregador_id
       and l.registrado_em <= v_pedido.entregue_cliente_em + interval '5 seconds'
       and l.registrado_em >= v_pedido.entregue_cliente_em - interval '3 minutes'
     order by l.registrado_em desc limit 1;
    -- Só lê v_comp quando o select achou um ponto (record sem linha não pode ser lido).
    if found then
      v_comprovante := jsonb_build_object('lat', v_comp.lat, 'lng', v_comp.lng, 'precisao', v_comp.precisao_m, 'em', v_comp.registrado_em,
                                          'segundosAntes', round(extract(epoch from (v_pedido.entregue_cliente_em - v_comp.registrado_em))));
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'pedidoId', v_pedido.id,
    'numero', to_jsonb(v_pedido)->'numero',
    'cliente', v_pedido.cliente,
    'entregadorNome', v_pedido.entregador_nome,
    'endereco', (select en.endereco from public.tab_pedido_endereco en where en.pedido_id = v_pedido.id),
    'saiuEm', v_pedido.saiu_entrega_em,
    'entregueEm', v_pedido.entregue_cliente_em,
    'pontos', coalesce((select jsonb_agg(jsonb_build_array(r.lat, r.lng, r.registrado_em) order by r.registrado_em)
                          from (select l.lat, l.lng, l.registrado_em
                                  from public.tab_entregador_localizacao l
                                 where l.entregador_id = v_pedido.entregador_id
                                   and l.registrado_em >= v_pedido.saiu_entrega_em
                                   and l.registrado_em <= v_fim + interval '5 seconds'
                                 order by l.registrado_em
                                 limit 1500) r), '[]'::jsonb),
    'comprovante', v_comprovante);
end;
$$;
revoke all on function public.app_entrega_trajeto(text) from public, anon, authenticated;
grant execute on function public.app_entrega_trajeto(text) to authenticated;
comment on function public.app_entrega_trajeto(text) is
  'Trajeto de uma entrega (saída até o código) e o ponto de GPS da confirmação (migration 308). Só leitura.';

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | false
select
  has_function_privilege('authenticated', 'public.app_entrega_trajeto(text)', 'execute') as gestor_ve_trajeto,
  has_function_privilege('anon', 'public.app_entrega_trajeto(text)', 'execute') as anonimo_ve_trajeto;
