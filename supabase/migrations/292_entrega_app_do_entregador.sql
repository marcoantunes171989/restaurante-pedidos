-- ════════════════════════════════════════════════════════════
--  292 — Entrega: acesso do entregador no aplicativo (Operação Mobile)
--
--  Requer a 289. Roda no HOMOLOGAÇÃO e na PRODUÇÃO; rode primeiro no
--  HOMOLOGAÇÃO.
--
--  O entregador passa a ter um usuário do sistema, ligado ao cadastro dele,
--  e usa o módulo "Entregas" da Operação Mobile para ver os pedidos que
--  levou e confirmar cada entrega com o código de 4 dígitos que o cliente
--  informa. Isso grava a hora da entrega, para o tempo médio de entrega.
--
--  1) tab_entregadores.usuario_id — o usuário do aplicativo (um por
--     entregador; o mesmo usuário não pode estar em dois cadastros).
--  2) tab_pedidos.entregue_cliente_em e codigo_tentativas.
--  3) app_entregador_vincular_usuario(entregador, usuário) — gestor da loja;
--     o usuário precisa ser ativo e da mesma loja. Nulo desfaz o vínculo.
--  4) app_minhas_entregas() — os pedidos despachados para o entregador de
--     quem chama, das últimas 24 horas (nunca o código).
--  5) app_entrega_confirmar(pedido, código) — só o entregador do pedido;
--     no máximo 5 tentativas erradas por pedido. Código certo grava
--     entregue_cliente_em. NÃO muda status nem pagamento: o "Entregue" do
--     pedido continua com o caixa, no acerto com o entregador.
--  6) app_listar_entregadores devolve também usuarioId, e
--     pub_acompanhar_pedidos devolve entregue_cliente_em (o resto do corpo
--     das duas é o da 289).
--
--  As funções que gravam (app_entregador_vincular_usuario e
--  app_entrega_confirmar) ficam fora do escopo do write fence PDB-I2D1,
--  como as da 289 — classificadas em excludedWriters pela migration 293.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- revoke execute on function public.app_entrega_confirmar(text, text) from authenticated;
-- drop function if exists public.app_entrega_confirmar(text, text);
-- revoke execute on function public.app_minhas_entregas() from authenticated;
-- drop function if exists public.app_minhas_entregas();
-- revoke execute on function public.app_entregador_vincular_usuario(bigint, bigint) from authenticated;
-- drop function if exists public.app_entregador_vincular_usuario(bigint, bigint);
-- create or replace function public.app_listar_entregadores(p_loja_id bigint default null)
-- returns setof jsonb
-- language plpgsql
-- stable
-- security definer
-- set search_path = public
-- as $$
-- declare
--   v_email  text := public.app_caller_email();
--   v_caller public.tab_usuarios%rowtype;
-- begin
--   if v_email is null or trim(v_email) = '' then
--     return;
--   end if;
--   select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
--   if not found or coalesce(v_caller.ativo, false) is not true then
--     return;
--   end if;
--
--   return query
--     select jsonb_build_object('id', e.id, 'lojaId', e.loja_id, 'nome', e.nome, 'telefone', e.telefone, 'ativo', e.ativo)
--       from public.tab_entregadores e
--      where case when coalesce(v_caller.super_admin, false)
--                 then (p_loja_id is null or e.loja_id = p_loja_id)
--                 else e.loja_id = v_caller.loja_id end
--      order by e.ativo desc, e.nome;
-- end;
-- $$;
-- create or replace function public.pub_acompanhar_pedidos(
--   p_loja_id bigint, p_telefone text default null, p_comanda text default null
-- ) returns jsonb
-- language plpgsql volatile security definer set search_path = public as $$
-- -- [protecao 216] sem nome do cliente; telefone só volta para quem consultou por ele
-- -- [entrega 289] entregador e hora de saída; o código de entrega só para quem consultou pelo telefone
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
--                  'taxa_entrega', coalesce(to_jsonb(p)->'taxa_entrega', '0'::jsonb)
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
-- alter table public.tab_pedidos drop column if exists codigo_tentativas, drop column if exists entregue_cliente_em;
-- drop index if exists public.uq_entregadores_usuario;
-- alter table public.tab_entregadores drop column if exists usuario_id;
-- notify pgrst, 'reload schema';

begin;

do $pre$
begin
  if to_regclass('public.tab_entregadores') is null
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.pub_acompanhar_pedidos(bigint, text, text)') and position('[entrega 289]' in p.prosrc) > 0) then
    raise exception 'precheck 292: falta a migration 289 (entregadores e despacho); nada foi alterado';
  end if;
end;
$pre$;

-- ── 1) Usuário do aplicativo ──
alter table public.tab_entregadores add column if not exists usuario_id bigint references public.tab_usuarios(id) on delete set null;
create unique index if not exists uq_entregadores_usuario on public.tab_entregadores(usuario_id) where usuario_id is not null;

-- ── 2) Confirmação da entrega ──
alter table public.tab_pedidos
  add column if not exists entregue_cliente_em timestamptz,
  add column if not exists codigo_tentativas   smallint not null default 0;
comment on column public.tab_pedidos.entregue_cliente_em is
  'Hora em que o entregador confirmou a entrega com o código do cliente (migration 292). Não é o status "entregue" do pedido, que continua com o caixa.';

-- ── 3) Vínculo (painel) ──
create or replace function public.app_entregador_vincular_usuario(p_entregador_id bigint, p_usuario_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email      text := public.app_caller_email();
  v_caller     public.tab_usuarios%rowtype;
  v_entregador public.tab_entregadores%rowtype;
  v_usuario    public.tab_usuarios%rowtype;
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found then
    raise exception 'not_authenticated';
  end if;
  if coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;
  if not (coalesce(v_caller.super_admin, false)
          or lower(coalesce(v_caller.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
          or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]))) then
    raise exception 'forbidden';
  end if;

  select * into v_entregador from public.tab_entregadores where id = p_entregador_id for update;
  if not found then
    raise exception 'nao_encontrado';
  end if;
  if not coalesce(v_caller.super_admin, false) and v_entregador.loja_id is distinct from v_caller.loja_id then
    raise exception 'forbidden';
  end if;

  if p_usuario_id is not null then
    select * into v_usuario from public.tab_usuarios where id = p_usuario_id;
    if not found or coalesce(v_usuario.ativo, false) is not true or v_usuario.loja_id is distinct from v_entregador.loja_id then
      raise exception 'usuario_invalido';
    end if;
    if exists (select 1 from public.tab_entregadores e where e.usuario_id = p_usuario_id and e.id <> p_entregador_id) then
      raise exception 'usuario_ja_vinculado';
    end if;
  end if;

  update public.tab_entregadores set usuario_id = p_usuario_id, atualizado_em = now() where id = p_entregador_id;
  return jsonb_build_object('ok', true, 'entregadorId', p_entregador_id, 'usuarioId', p_usuario_id);
end;
$$;
revoke all on function public.app_entregador_vincular_usuario(bigint, bigint) from public, anon, authenticated;
grant execute on function public.app_entregador_vincular_usuario(bigint, bigint) to authenticated;

-- ── 4) Minhas entregas (aplicativo do entregador) ──
create or replace function public.app_minhas_entregas()
returns setof jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email      text := public.app_caller_email();
  v_caller     public.tab_usuarios%rowtype;
  v_entregador public.tab_entregadores%rowtype;
begin
  if v_email is null or trim(v_email) = '' then
    return;
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then
    return;
  end if;
  select * into v_entregador from public.tab_entregadores e where e.usuario_id = v_caller.id and e.ativo limit 1;
  if not found then
    return;
  end if;

  return query
    select jsonb_build_object(
             'id', p.id, 'numero', to_jsonb(p)->'numero', 'cliente', p.cliente, 'clienteTelefone', p.cliente_telefone,
             'itens', p.itens, 'status', p.status, 'statusPagamento', p.status_pagamento,
             'pagamentoForma', to_jsonb(p)->'pagamento_forma', 'pagamentoTrocoPara', to_jsonb(p)->'pagamento_troco_para',
             'taxaEntrega', coalesce(to_jsonb(p)->'taxa_entrega', '0'::jsonb),
             'endereco', (select en.endereco from public.tab_pedido_endereco en where en.pedido_id = p.id),
             'criadoEm', p.criado_em, 'saiuEntregaEm', p.saiu_entrega_em, 'entregueClienteEm', p.entregue_cliente_em,
             'tentativasRestantes', greatest(0, 5 - coalesce(p.codigo_tentativas, 0)),
             'entregadorNome', v_entregador.nome)
      from public.tab_pedidos p
     where p.entregador_id = v_entregador.id
       and p.loja_id = v_entregador.loja_id
       and p.status <> 'cancelado'
       and p.saiu_entrega_em > now() - interval '24 hours'
     order by (p.entregue_cliente_em is not null), p.saiu_entrega_em desc;
end;
$$;
revoke all on function public.app_minhas_entregas() from public, anon, authenticated;
grant execute on function public.app_minhas_entregas() to authenticated;

-- ── 5) Confirmar a entrega com o código ──
create or replace function public.app_entrega_confirmar(p_pedido_id text, p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email      text := public.app_caller_email();
  v_caller     public.tab_usuarios%rowtype;
  v_entregador public.tab_entregadores%rowtype;
  v_pedido     public.tab_pedidos%rowtype;
  v_codigo     text := regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g');
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;
  select * into v_entregador from public.tab_entregadores e where e.usuario_id = v_caller.id and e.ativo limit 1;
  if not found then
    raise exception 'sem_cadastro_de_entregador';
  end if;

  select * into v_pedido from public.tab_pedidos where id = p_pedido_id for update;
  if not found or v_pedido.entregador_id is distinct from v_entregador.id then
    raise exception 'pedido_nao_encontrado';
  end if;
  if v_pedido.entregue_cliente_em is not null then
    return jsonb_build_object('ok', true, 'codigo', 'ja_confirmado', 'entregueEm', v_pedido.entregue_cliente_em);
  end if;
  if v_pedido.status = 'cancelado' then
    return jsonb_build_object('ok', false, 'codigo', 'cancelado');
  end if;
  if coalesce(v_pedido.codigo_tentativas, 0) >= 5 then
    return jsonb_build_object('ok', false, 'codigo', 'bloqueado', 'tentativasRestantes', 0);
  end if;

  if v_pedido.codigo_entrega is null or v_codigo <> v_pedido.codigo_entrega then
    update public.tab_pedidos set codigo_tentativas = coalesce(codigo_tentativas, 0) + 1 where id = v_pedido.id;
    return jsonb_build_object('ok', false, 'codigo', 'codigo_incorreto',
      'tentativasRestantes', greatest(0, 4 - coalesce(v_pedido.codigo_tentativas, 0)));
  end if;

  update public.tab_pedidos set entregue_cliente_em = now() where id = v_pedido.id;
  return jsonb_build_object('ok', true, 'codigo', 'confirmado', 'entregueEm', now());
end;
$$;
revoke all on function public.app_entrega_confirmar(text, text) from public, anon, authenticated;
grant execute on function public.app_entrega_confirmar(text, text) to authenticated;
comment on function public.app_entrega_confirmar(text, text) is
  'Entregador confirma a entrega com o código do cliente (migration 292): grava entregue_cliente_em; 5 tentativas por pedido. Não muda status nem pagamento.';

-- ── 6) Listagem do painel e acompanhamento do cliente ──
create or replace function public.app_listar_entregadores(p_loja_id bigint default null)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
begin
  if v_email is null or trim(v_email) = '' then
    return;
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then
    return;
  end if;

  return query
    select jsonb_build_object('id', e.id, 'lojaId', e.loja_id, 'nome', e.nome, 'telefone', e.telefone, 'ativo', e.ativo, 'usuarioId', e.usuario_id)
      from public.tab_entregadores e
     where case when coalesce(v_caller.super_admin, false)
                then (p_loja_id is null or e.loja_id = p_loja_id)
                else e.loja_id = v_caller.loja_id end
     order by e.ativo desc, e.nome;
end;
$$;
revoke all on function public.app_listar_entregadores(bigint) from public, anon, authenticated;
grant execute on function public.app_listar_entregadores(bigint) to authenticated;

create or replace function public.pub_acompanhar_pedidos(
  p_loja_id bigint, p_telefone text default null, p_comanda text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
-- [protecao 216] sem nome do cliente; telefone só volta para quem consultou por ele.
-- [entrega 289] entregador e hora de saída; o código de entrega só para quem consultou pelo telefone.
-- [entrega 292] hora em que o entregador confirmou a entrega com o código.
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
                 'id', p.id, 'mesa', p.mesa, 'comanda', p.comanda, 'cliente', null,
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

-- Conferência (não altera nada). Esperado: true | true | true | false | false
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_entregadores' and column_name = 'usuario_id') as entregador_tem_usuario,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_pedidos' and column_name = 'entregue_cliente_em') as pedido_tem_entrega_confirmada,
  position('[entrega 292]' in (select p.prosrc from pg_proc p where p.oid = 'public.pub_acompanhar_pedidos(bigint, text, text)'::regprocedure)) > 0 as acompanhamento_mostra_entrega,
  has_function_privilege('anon', 'public.app_entrega_confirmar(text, text)', 'execute') as anonimo_pode_confirmar,
  has_function_privilege('anon', 'public.app_minhas_entregas()', 'execute') as anonimo_ve_entregas;
