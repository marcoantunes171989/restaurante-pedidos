-- Teste da 378 em Postgres local descartável (nunca em HML/PROD).
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/pin-378-integration.sql
-- (executar a partir da raiz do repositório)
\set ON_ERROR_STOP on
set client_min_messages = warning;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create function public.app_caller_email() returns text language sql as $$ select current_setting('t.email', true) $$;
create function public.app_loja_id() returns bigint language sql as $$ select nullif(current_setting('t.loja', true), '')::bigint $$;
create function public.app_is_super() returns boolean language sql as $$ select false $$;
create function public.app_pode_receber_pagamento(p bigint) returns boolean language sql as $$ select public.app_loja_id() = p $$;
create function public.fn_loja_tem_supervisor_pin(p bigint) returns boolean language sql as $$ select true $$;

create table public.tab_lojas (id bigint primary key, exigir_pin_supervisor boolean);
create table public.tab_usuarios (id bigint primary key, nome text, email text, loja_id bigint, ativo boolean,
  super_admin boolean, ids_acesso text[], pin_supervisor_hash text);
create table public.tab_autorizadores_caixa (id bigint primary key, loja_id bigint, nome text, cargo text,
  ativo boolean, pin_hash text, cartao_hash text);
create table public.tab_pedidos (id text primary key, loja_id bigint, status text, status_pagamento text, motivo_cancelamento text);
create table public.tab_caixas (id bigint primary key, loja_id bigint, status text);
create table public.tab_caixa_mov (id bigint generated always as identity, loja_id bigint, caixa_id bigint, tipo text, valor numeric, descricao text, usuario_id bigint);
create table public.tab_conta_parciais (id bigint primary key, loja_id bigint, caixa_id bigint, caixa_mov_id bigint, valor numeric,
  forma text, estornado_em timestamptz, fechado_em timestamptz);

insert into public.tab_lojas values (1, true), (2, true);
insert into public.tab_usuarios values
  (10, 'Sup', 'sup@t', 1, true, false, '{admin}', extensions.crypt('4321', extensions.gen_salt('bf', 4))),
  (11, 'Op',  'op@t',  1, true, false, '{cashier}', null);
insert into public.tab_autorizadores_caixa values (20, 1, 'Fiscal', 'fiscal_caixa', true, extensions.crypt('9876', extensions.gen_salt('bf', 4)), null);
insert into public.tab_pedidos values ('p1', 1, 'recebido', null, null);

-- Funções como estão antes da 378 (cancelar e estornar, só o trecho que importa).
create function public.app_caixa_cancelar_conta(p_pedido_ids text[], p_motivo text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_aut jsonb;
begin
  v_aut := public.app_caixa_conferir_supervisor(1, p_pin);
  if not coalesce((v_aut ->> 'ok')::boolean, false) then
    if v_aut ->> 'code' = 'FORBIDDEN' then raise exception 'forbidden'; end if;
    raise exception 'pin_supervisor_invalido';
  end if;
  update public.tab_pedidos set status = 'cancelado' where id = any(p_pedido_ids);
  return jsonb_build_object('ok', true);
end; $$;
create function public.app_conta_estornar_parcial(p_id bigint, p_pin text, p_caixa_id bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_aut jsonb;
begin
  v_aut := public.app_caixa_conferir_supervisor(1, p_pin);
  if not coalesce((v_aut ->> 'ok')::boolean, false) then raise exception 'pin_invalido'; end if;
  return jsonb_build_object('ok', true);
end; $$;
create function public.app_caixa_conferir_supervisor(p_loja_id bigint, p_pin text) returns jsonb language sql as $$ select null::jsonb $$;
create function public.app_pdv_verificar_pin_supervisor(p_loja_id bigint, p_pin text) returns jsonb language sql as $$ select null::jsonb $$;
create function public.app_pdv_verificar_autorizador_caixa(p_loja_id bigint, p_credencial text, p_tipo text default 'pin') returns jsonb language sql as $$ select null::jsonb $$;
grant execute on function public.app_pdv_verificar_pin_supervisor(bigint, text), public.app_pdv_verificar_autorizador_caixa(bigint, text, text) to anon, authenticated;

\i supabase/migrations/378_pin_supervisor_exige_login_e_limita.sql
-- Segunda execução: tem de ser repetível.
\i supabase/migrations/378_pin_supervisor_exige_login_e_limita.sql
set client_min_messages = notice;

create function pg_temp.confere(nome text, obtido text, esperado text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  raise notice 'ok %', nome;
end $$;
create function pg_temp.peso() returns text language sql as $$ select coalesce(sum(peso), 0)::text from public.tab_pin_tentativas $$;
create function pg_temp.login(u int, loja text) returns void language sql as $$
  select set_config('t.uid', case when u = 0 then '' else '00000000-0000-0000-0000-' || lpad(u::text, 12, '0') end, false),
         set_config('t.loja', loja, false), set_config('t.email', 'op@t', false); $$;

select pg_temp.login(0, '');
select pg_temp.confere('sem login', public.app_pdv_verificar_pin_supervisor(1, '4321') ->> 'code', 'FORBIDDEN');
select pg_temp.confere('sem login fiscal', public.app_pdv_verificar_autorizador_caixa(1, '9876') ->> 'code', 'FORBIDDEN');
select pg_temp.confere('anon sem permissão', has_function_privilege('anon', 'public.app_pdv_verificar_pin_supervisor(bigint,text)', 'execute')::text, 'false');
select pg_temp.login(1, '2');
select pg_temp.confere('outra loja', public.app_pdv_verificar_pin_supervisor(1, '4321') ->> 'code', 'FORBIDDEN');

select pg_temp.login(1, '1');
select pg_temp.confere('supervisor certo', public.app_pdv_verificar_pin_supervisor(1, '4321') ->> 'ok', 'true');
select pg_temp.confere('fiscal na 1a função', public.app_pdv_verificar_pin_supervisor(1, '9876') ->> 'code', 'INVALID_PIN');
select pg_temp.confere('fiscal na 2a função', public.app_pdv_verificar_autorizador_caixa(1, '9876') ->> 'ok', 'true');
select pg_temp.confere('PIN certo não conta', pg_temp.peso(), '0');

-- Fluxo do app: cada PIN errado passa pelas duas funções. 5 erros e bloqueia.
select public.app_pdv_verificar_pin_supervisor(1, '0000'), public.app_pdv_verificar_autorizador_caixa(1, '0000') from generate_series(1, 4);
select pg_temp.confere('4 erros ainda libera', public.app_pdv_verificar_pin_supervisor(1, '4321') ->> 'ok', 'true');
select public.app_pdv_verificar_pin_supervisor(1, '0000');
select public.app_pdv_verificar_autorizador_caixa(1, '0000');
select pg_temp.confere('bloqueado mesmo com PIN certo', public.app_pdv_verificar_pin_supervisor(1, '4321') ->> 'code', 'TOO_MANY_ATTEMPTS');
select pg_temp.confere('bloqueado na outra', public.app_pdv_verificar_autorizador_caixa(1, '9876') ->> 'code', 'TOO_MANY_ATTEMPTS');
select pg_temp.confere('bloqueado não soma', pg_temp.peso(), '10');
select pg_temp.confere('cancelar bloqueado', public.app_caixa_cancelar_conta('{p1}', 'm', '4321') ->> 'message', 'pin_supervisor_invalido pin_bloqueado');
select pg_temp.confere('pedido intacto', (select status from public.tab_pedidos where id = 'p1'), 'recebido');

select pg_temp.login(2, '1');
select pg_temp.confere('outro login não é afetado', public.app_pdv_verificar_pin_supervisor(1, '4321') ->> 'ok', 'true');

-- Cancelamento e estorno: o erro fica gravado (não há rollback) e conta uma vez só.
delete from public.tab_pin_tentativas;
select pg_temp.confere('cancelar PIN errado', public.app_caixa_cancelar_conta('{p1}', 'm', '0000') ->> 'message', 'pin_supervisor_invalido');
select pg_temp.confere('cancelar gravou o erro', pg_temp.peso(), '2');
select pg_temp.confere('estorno PIN errado', public.app_conta_estornar_parcial(1, '0000') ->> 'message', 'pin_invalido');
select pg_temp.confere('estorno gravou o erro', pg_temp.peso(), '4');
select public.app_caixa_cancelar_conta('{p1}', 'm', '0000') from generate_series(1, 3);
select pg_temp.confere('5 erros bloqueiam o estorno', public.app_conta_estornar_parcial(1, '4321') ->> 'message', 'pin_invalido pin_bloqueado');

-- Passados 15 minutos, libera; o teto de 24 h continua valendo.
update public.tab_pin_tentativas set criado_em = now() - interval '16 minutes';
select pg_temp.confere('libera após 15 min', public.app_pdv_verificar_pin_supervisor(1, '4321') ->> 'ok', 'true');
insert into public.tab_pin_tentativas (usuario, loja_id, peso, criado_em)
select auth.uid(), 1, 10, now() - interval '2 hours' from generate_series(1, 3);
select pg_temp.confere('teto de 24 h', public.app_pdv_verificar_pin_supervisor(1, '4321') ->> 'code', 'TOO_MANY_ATTEMPTS');
update public.tab_pin_tentativas set criado_em = now() - interval '25 hours';
select pg_temp.confere('cancelar com PIN certo', public.app_caixa_cancelar_conta('{p1}', 'm', '4321') ->> 'ok', 'true');
select pg_temp.confere('pedido cancelado', (select status from public.tab_pedidos where id = 'p1'), 'cancelado');
