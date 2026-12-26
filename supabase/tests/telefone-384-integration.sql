-- Teste da 384 em Postgres local descartável (nunca em HML/PROD).
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/telefone-384-integration.sql
-- (executar a partir da raiz do repositório)
\set ON_ERROR_STOP on
set client_min_messages = warning;

do $$ begin
  if to_regclass('public.tab_pedidos') is not null then raise exception 'Só para banco local vazio. Nada foi feito.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;

create table public.tab_lojas (id bigint primary key, ativo boolean);
create table public.tab_clientes (id bigint primary key, loja_id bigint, nome text, telefone text);
create table public.tab_whatsapp_conversa (id bigint primary key, loja_id bigint);
create table public.tab_pedidos (id text primary key, numero int, numero_dia date, loja_id bigint, mesa text, comanda text, cliente text, cliente_telefone text, status text default 'recebido',
  status_pagamento text default 'aberto', itens jsonb default '[]', criado_em timestamptz default clock_timestamp(), codigo_entrega text);
create function public.app_limite_publico(text, bigint, text, integer, integer) returns boolean language sql as $$ select true $$;
create function public.pub_acompanhar_pedidos(p_loja_id bigint, p_telefone text default null, p_comanda text default null) returns jsonb language plpgsql as $$
begin /* [entrega 292] */ return null; end $$;
\i supabase/migrations/245_whatsapp_atendimento_humanizado.sql
\i supabase/migrations/316_pedido_numero_no_acompanhamento.sql

insert into public.tab_lojas values (1, true), (2, true);
insert into public.tab_clientes values (1, 1, 'Ana', '31996992216');
insert into public.tab_pedidos (id, loja_id, cliente_telefone, comanda) values
  ('ANA', 1, '31996992216', 'EXT-992216'), ('ANA-SEM9', 1, '3196992216', 'EXT-992216'),
  ('ANA-LOJA2', 2, '31996992216', 'EXT-992216'), ('OUTRO-DDD', 1, '11996992216', 'EXT-992216'),
  ('FIXO', 1, '1134567890', 'EXT-567890'), ('CELULAR-3', 1, '11934567890', 'EXT-567890');

create function pg_temp.confere(nome text, obtido text, esperado text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  raise notice 'ok %', nome;
end $$;
create function pg_temp.ids(p_loja bigint, p_tel text) returns text language sql as $$
  select string_agg(e ->> 'id', ',' order by e ->> 'id') from jsonb_array_elements(public.pub_acompanhar_pedidos(p_loja, p_tel)) e $$;
set client_min_messages = notice;

select pg_temp.confere('antes: sem o 9 não achava o pedido com o 9', pg_temp.ids(1, '3196992216'), 'ANA-SEM9');
select pg_temp.confere('antes: contexto do robô sem nome', public.whatsapp_cliente_contexto(1, '553196992216') ->> 'nome', null);
create temp table antes as select p.oid, p.proacl::text, p.prosecdef, p.proconfig::text, p.proowner, p.provolatile from pg_proc p where p.proname in ('pub_acompanhar_pedidos', 'whatsapp_cliente_contexto');

\i supabase/migrations/384_pedido_do_celular_com_e_sem_o_9.sql
create temp table corpo as select oid, md5(prosrc) as h from pg_proc where pronamespace = 'public'::regnamespace;
\i supabase/migrations/384_pedido_do_celular_com_e_sem_o_9.sql
select pg_temp.confere('rodar de novo não muda nada', (select count(*)::text from corpo c join pg_proc p using (oid) where md5(p.prosrc) <> c.h), '0');
select pg_temp.confere('permissões, dono, definer e search_path preservados',
  (select count(*)::text from antes a join pg_proc p using (oid) where (p.proacl::text, p.prosecdef, p.proconfig::text, p.proowner, p.provolatile) is distinct from (a.proacl, a.prosecdef, a.proconfig, a.proowner, a.provolatile)), '0');

select pg_temp.confere('sem o 9 acha os dois', pg_temp.ids(1, '3196992216'), 'ANA,ANA-SEM9');
select pg_temp.confere('com o 9 acha os dois', pg_temp.ids(1, '(31) 99699-2216'), 'ANA,ANA-SEM9');
select pg_temp.confere('outra loja não se mistura', pg_temp.ids(2, '3196992216'), 'ANA-LOJA2');
select pg_temp.confere('fixo não acha o celular de outra pessoa', pg_temp.ids(1, '1134567890'), 'FIXO');
select pg_temp.confere('celular 9 3xxx não acha o fixo de outra pessoa', pg_temp.ids(1, '11934567890'), 'CELULAR-3');
select pg_temp.confere('por comanda continua exato', (select count(*)::text from jsonb_array_elements(public.pub_acompanhar_pedidos(1, null, 'EXT-567890'))), '2');
select pg_temp.confere('contexto do robô: nome', public.whatsapp_cliente_contexto(1, '553196992216') ->> 'nome', 'Ana');
select pg_temp.confere('contexto do robô: pedidos da loja', public.whatsapp_cliente_contexto(1, '553196992216') ->> 'pedidos_total', '2');
select pg_temp.confere('visitante não chama o ajudante nem o contexto',
  (has_function_privilege('anon', 'public.app_pp_formas_do_celular(text)', 'execute') or has_function_privilege('anon', 'public.whatsapp_cliente_contexto(bigint, text)', 'execute'))::text, 'false');
set role anon;
select pg_temp.confere('visitante consulta o próprio pedido', pg_temp.ids(1, '3196992216'), 'ANA,ANA-SEM9');
reset role;
select 'todos os testes da 384 passaram' as resultado;
