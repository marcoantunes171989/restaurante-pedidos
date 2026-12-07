-- ════════════════════════════════════════════════════════════
--  289 — Entrega: entregadores, despacho do pedido e código de entrega
--
--  Requer a 216 (pub_acompanhar_pedidos protegida) e a 276 (molde de
--  cadastro por loja). Roda no HOMOLOGAÇÃO e na PRODUÇÃO; rode primeiro no
--  HOMOLOGAÇÃO.
--
--  Fase C da etapa 9d do cardápio externo. O pedido vai de "Pronto" para
--  "Entregue" só depois de pago (regra do caixa), então não existia um
--  momento "saiu da loja". Esta migration cria o DESPACHO, sem mexer nos
--  status nem na regra de pagamento:
--
--  1) tab_entregadores — cadastro por loja (nome, telefone, ativo). Tabela
--     fechada; leitura e escrita só pelas funções abaixo.
--  2) tab_pedidos ganha entregador_id, entregador_nome (o nome no momento
--     do despacho), saiu_entrega_em e codigo_entrega (4 dígitos).
--  3) app_listar_entregadores / app_entregador_salvar — painel (gestor da
--     loja). Não há exclusão: desativar mantém o histórico dos pedidos.
--  4) app_pedido_despachar(pedido, entregador) — caixa ou cozinha da loja;
--     só pedido de ENTREGA, "Pronto" (finalizado) e não cancelado. Grava o
--     entregador e a hora de saída e gera o código (mantém o código se o
--     pedido for despachado de novo, ex.: troca de entregador).
--  5) pub_acompanhar_pedidos passa a devolver entregador_nome,
--     taxa_entrega (0 enquanto a coluna não existir — ela vem com a migration
--     da taxa de entrega, sem ordem obrigatória entre as duas) e
--     saiu_entrega_em; o codigo_entrega só para quem consulta pelo próprio
--     telefone (nunca pela comanda). Todo o resto do corpo é o da 216.
--
--  As funções que gravam (app_entregador_salvar e app_pedido_despachar)
--  ficam fora do escopo do write fence PDB-I2D1, como pub_criar_pedido_entrega
--  (207) — classificadas em excludedWriters pela migration 290.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- revoke execute on function public.app_pedido_despachar(text, bigint) from authenticated;
-- drop function if exists public.app_pedido_despachar(text, bigint);
-- revoke execute on function public.app_entregador_salvar(text, text, bigint, bigint, boolean) from authenticated;
-- drop function if exists public.app_entregador_salvar(text, text, bigint, bigint, boolean);
-- revoke execute on function public.app_listar_entregadores(bigint) from authenticated;
-- drop function if exists public.app_listar_entregadores(bigint);
-- create or replace function public.pub_acompanhar_pedidos(
--   p_loja_id bigint, p_telefone text default null, p_comanda text default null
-- ) returns jsonb
-- language plpgsql volatile security definer set search_path = public as $$
-- -- [protecao 216] sem nome do cliente; telefone só volta para quem consultou por ele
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
--                  'pagamento_troco_para', to_jsonb(p)->'pagamento_troco_para'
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
-- alter table public.tab_pedidos drop column if exists codigo_entrega, drop column if exists saiu_entrega_em, drop column if exists entregador_nome, drop column if exists entregador_id;
-- drop table if exists public.tab_entregadores;
-- notify pgrst, 'reload schema';

begin;

do $pre$
begin
  if to_regprocedure('public.app_caller_email()') is null
     or to_regprocedure('public.app_limite_publico(text, bigint, text, integer, integer)') is null then
    raise exception 'precheck 289: falta app_caller_email ou app_limite_publico (216); nada foi alterado';
  end if;
  if not exists (
    select 1 from pg_proc p
     where p.oid = to_regprocedure('public.pub_acompanhar_pedidos(bigint, text, text)')
       and position('[protecao 216]' in p.prosrc) > 0
  ) then
    raise exception 'precheck 289: pub_acompanhar_pedidos não é a versão protegida da 216 — fail-closed';
  end if;
end;
$pre$;

-- ── 1) Entregadores ──
create table if not exists public.tab_entregadores (
  id            bigserial primary key,
  loja_id       bigint not null references public.tab_lojas(id),
  nome          text not null,
  telefone      text,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists idx_entregadores_loja on public.tab_entregadores(loja_id);
comment on table public.tab_entregadores is
  'Entregadores da loja (migration 289). Tabela fechada: leitura e escrita só por app_listar_entregadores / app_entregador_salvar.';
alter table public.tab_entregadores enable row level security;
revoke all on table public.tab_entregadores from public, anon, authenticated;

-- ── 2) Despacho no pedido ──
alter table public.tab_pedidos
  add column if not exists entregador_id   bigint references public.tab_entregadores(id) on delete set null,
  add column if not exists entregador_nome text,
  add column if not exists saiu_entrega_em timestamptz,
  add column if not exists codigo_entrega  text;
comment on column public.tab_pedidos.codigo_entrega is
  'Código de 4 dígitos gerado no despacho (migration 289). O cliente vê no acompanhamento e informa ao entregador; não é conferido pelo sistema.';

-- ── 3) Cadastro (painel) ──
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
    select jsonb_build_object('id', e.id, 'lojaId', e.loja_id, 'nome', e.nome, 'telefone', e.telefone, 'ativo', e.ativo)
      from public.tab_entregadores e
     where case when coalesce(v_caller.super_admin, false)
                then (p_loja_id is null or e.loja_id = p_loja_id)
                else e.loja_id = v_caller.loja_id end
     order by e.ativo desc, e.nome;
end;
$$;
revoke all on function public.app_listar_entregadores(bigint) from public, anon, authenticated;
grant execute on function public.app_listar_entregadores(bigint) to authenticated;

create or replace function public.app_entregador_salvar(
  p_nome     text,
  p_telefone text default null,
  p_id       bigint default null,
  p_loja_id  bigint default null,
  p_ativo    boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_atual  public.tab_entregadores%rowtype;
  v_loja   bigint;
  v_nome   text := btrim(coalesce(p_nome, ''));
  v_tel    text := nullif(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '');
  e public.tab_entregadores%rowtype;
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

  if p_id is not null then
    select * into v_atual from public.tab_entregadores where id = p_id;
    if not found then
      raise exception 'nao_encontrado';
    end if;
    if not coalesce(v_caller.super_admin, false) and v_atual.loja_id is distinct from v_caller.loja_id then
      raise exception 'forbidden';
    end if;
    v_loja := v_atual.loja_id;
  elsif coalesce(v_caller.super_admin, false) then
    if p_loja_id is null or not exists (select 1 from public.tab_lojas l where l.id = p_loja_id) then
      raise exception 'loja_invalida';
    end if;
    v_loja := p_loja_id;
  else
    if v_caller.loja_id is null then
      raise exception 'forbidden';
    end if;
    v_loja := v_caller.loja_id;
  end if;

  if length(v_nome) < 2 or length(v_nome) > 80 then
    raise exception 'nome_invalido';
  end if;
  if v_tel is not null and length(v_tel) not between 10 and 13 then
    raise exception 'telefone_invalido';
  end if;

  if p_id is not null then
    update public.tab_entregadores
       set nome = v_nome, telefone = v_tel, ativo = coalesce(p_ativo, true), atualizado_em = now()
     where id = p_id
     returning * into e;
  else
    insert into public.tab_entregadores (loja_id, nome, telefone, ativo)
    values (v_loja, v_nome, v_tel, coalesce(p_ativo, true))
    returning * into e;
  end if;

  return jsonb_build_object('id', e.id, 'lojaId', e.loja_id, 'nome', e.nome, 'telefone', e.telefone, 'ativo', e.ativo);
end;
$$;
revoke all on function public.app_entregador_salvar(text, text, bigint, bigint, boolean) from public, anon, authenticated;
grant execute on function public.app_entregador_salvar(text, text, bigint, bigint, boolean) to authenticated;

-- ── 4) Despacho (caixa ou cozinha) ──
create or replace function public.app_pedido_despachar(p_pedido_id text, p_entregador_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email      text := public.app_caller_email();
  v_caller     public.tab_usuarios%rowtype;
  v_pedido     public.tab_pedidos%rowtype;
  v_entregador public.tab_entregadores%rowtype;
  v_codigo     text;
  v_ids        text[];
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
  if not coalesce(v_caller.super_admin, false) then
    v_ids := coalesce(v_caller.ids_acesso, '{}'::text[]);
    if not ('cashier' = any(v_ids) or 'kitchen' = any(v_ids) or 'admin' = any(v_ids)) then
      raise exception 'forbidden';
    end if;
  end if;

  select * into v_pedido from public.tab_pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'pedido_nao_encontrado';
  end if;
  if not coalesce(v_caller.super_admin, false) and v_pedido.loja_id is distinct from v_caller.loja_id then
    raise exception 'forbidden';
  end if;
  if coalesce(v_pedido.mesa, '') !~* '^\s*Externo · Entrega' then
    raise exception 'pedido_nao_e_entrega';
  end if;
  if v_pedido.status <> 'finalizado' then
    raise exception 'pedido_nao_esta_pronto';
  end if;

  select * into v_entregador from public.tab_entregadores where id = p_entregador_id;
  if not found or v_entregador.loja_id is distinct from v_pedido.loja_id then
    raise exception 'entregador_invalido';
  end if;
  if not v_entregador.ativo then
    raise exception 'entregador_inativo';
  end if;

  v_codigo := coalesce(v_pedido.codigo_entrega, lpad((floor(random() * 10000))::int::text, 4, '0'));

  update public.tab_pedidos
     set entregador_id   = v_entregador.id,
         entregador_nome = v_entregador.nome,
         saiu_entrega_em = coalesce(saiu_entrega_em, now()),
         codigo_entrega  = v_codigo
   where id = v_pedido.id;

  return jsonb_build_object('ok', true, 'entregadorNome', v_entregador.nome, 'codigo', v_codigo);
end;
$$;
revoke all on function public.app_pedido_despachar(text, bigint) from public, anon, authenticated;
grant execute on function public.app_pedido_despachar(text, bigint) to authenticated;
comment on function public.app_pedido_despachar(text, bigint) is
  'Despacha um pedido de ENTREGA pronto (migration 289): grava entregador, hora de saída e código de 4 dígitos. Não muda status nem pagamento.';

-- ── 5) Acompanhamento do cliente ──
create or replace function public.pub_acompanhar_pedidos(
  p_loja_id bigint, p_telefone text default null, p_comanda text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
-- [protecao 216] sem nome do cliente; telefone só volta para quem consultou por ele.
-- [entrega 289] entregador e hora de saída; o código de entrega só para quem consultou pelo telefone.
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
                 'taxa_entrega', coalesce(to_jsonb(p)->'taxa_entrega', '0'::jsonb)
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
  to_regclass('public.tab_entregadores') is not null as tem_entregadores,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_pedidos' and column_name = 'codigo_entrega') as pedido_tem_despacho,
  position('[entrega 289]' in (select p.prosrc from pg_proc p where p.oid = 'public.pub_acompanhar_pedidos(bigint, text, text)'::regprocedure)) > 0 as acompanhamento_mostra_entregador,
  has_function_privilege('anon', 'public.app_pedido_despachar(text, bigint)', 'execute') as anonimo_pode_despachar,
  has_table_privilege('anon', 'public.tab_entregadores', 'select') as anonimo_le_entregadores;
