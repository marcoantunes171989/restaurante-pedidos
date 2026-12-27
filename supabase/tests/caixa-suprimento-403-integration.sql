-- Teste da 403 em Postgres local descartável (nunca em HML/PROD), com as migrations reais do caixa.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/caixa-suprimento-403-integration.sql   (raiz do repositório)
\set ON_ERROR_STOP on
set client_min_messages = warning;
do $$ begin
  if to_regclass('public.tab_pedidos') is not null then raise exception 'Este teste é só para um banco local vazio. Nada foi feito.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if;
end $$;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
grant usage on schema public, auth, extensions to anon, authenticated;
create table public.tab_lojas (id bigint primary key);
create table public.tab_usuarios (id bigint primary key, nome text, email text, loja_id bigint, ativo boolean,
  super_admin boolean, perfil text, ids_acesso text[], pin_supervisor_hash text);
create table public.tab_autorizadores_caixa (id bigint primary key, loja_id bigint, nome text, cargo text, ativo boolean, pin_hash text, cartao_hash text);
create table public.tab_pedidos (id text primary key, loja_id bigint);
create table public.tab_auditoria (id bigint generated always as identity primary key, loja_id bigint, usuario_id bigint,
  usuario_nome text, usuario_email text, acao text not null, entidade text, entidade_id bigint, dados jsonb, nivel_risco text, origem text);
create function public.app_caller_email() returns text language sql stable as $$ select nullif(current_setting('t.email', true), '') $$;
create function public.app_usuario_id() returns bigint language sql stable security definer as $$ select id from public.tab_usuarios where email = public.app_caller_email() $$;
create function public.app_loja_id() returns bigint language sql stable security definer as $$ select loja_id from public.tab_usuarios where email = public.app_caller_email() $$;
create function public.app_is_super() returns boolean language sql stable as $$ select false $$;
create function public.app_pode_receber_pagamento(p bigint) returns boolean language sql stable security definer as $$
  select exists (select 1 from public.tab_usuarios u where u.email = public.app_caller_email() and u.ativo and u.loja_id = p and u.ids_acesso && array['admin', 'cashier']) $$;
create function public.app_caixa_cancelar_conta(p_pedido_ids text[], p_motivo text, p_pin text)
returns jsonb language plpgsql as $$ begin raise exception 'pin_supervisor_invalido'; end $$;
create function public.app_conta_estornar_parcial(p_id bigint, p_pin text, p_caixa_id bigint default null)
returns jsonb language plpgsql as $$ begin raise exception 'pin_invalido'; end $$;

\i supabase/migrations/042_caixa.sql
\i supabase/migrations/266_operador_caixa.sql
\i supabase/migrations/277_caixa_fechamento_cego.sql
\i supabase/migrations/278_caixa_conferencia_tesouraria.sql
\i supabase/migrations/357_pin_supervisor_parametro.sql
\i supabase/migrations/358_pin_cancelamento_obrigatorio_padrao.sql
\i supabase/migrations/359_caixa_fechado_em_hora_do_servidor.sql
\i supabase/migrations/360_caixa_controle_financeiro_pdv_operador.sql
drop policy "tab_caixas_all" on public.tab_caixas; drop policy "tab_caixa_mov_all" on public.tab_caixa_mov;
create policy rls_loja_tab_caixas on public.tab_caixas for all using (loja_id = public.app_loja_id()) with check (loja_id = public.app_loja_id());
create policy rls_loja_tab_caixa_mov on public.tab_caixa_mov for all using (loja_id = public.app_loja_id()) with check (loja_id = public.app_loja_id());
grant select, insert, update on public.tab_caixas to authenticated; grant select, insert on public.tab_caixa_mov to authenticated;
\i supabase/migrations/378_pin_supervisor_exige_login_e_limita.sql
\i supabase/migrations/379_caixa_so_quem_opera_e_fechado_imutavel.sql
\i supabase/migrations/380_sangria_suprimento_no_servidor.sql
\i supabase/migrations/393_fechamento_no_servidor.sql
-- Segunda execução: tem de ser repetível.
\i supabase/migrations/393_fechamento_no_servidor.sql
\i supabase/migrations/403_suprimento_com_pin_no_servidor.sql
-- Segunda execução: tem de ser repetível.
\i supabase/migrations/403_suprimento_com_pin_no_servidor.sql

insert into public.tab_lojas (id, exigir_pin_supervisor) values (1, true), (2, true);
insert into public.tab_usuarios values
  (10, 'Sup', 'sup@t', 1, true, false, 'Gestor', '{admin}', extensions.crypt('4321', extensions.gen_salt('bf', 4))),
  (11, 'Op',  'op@t',  1, true, false, 'Caixa', '{cashier}', null),
  (12, 'Op Dois', 'op2@t', 2, true, false, 'Caixa', '{cashier}', null),
  (13, 'Garçom', 'garcom@t', 1, true, false, 'Garçom', '{op_waiter}', null),
  (14, 'Op B', 'opb@t', 1, true, false, 'Caixa', '{cashier}', null);

create function public.t_confere(nome text, obtido text, esperado text) returns text language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  return 'ok  ' || nome;
end $$;
create function public.t_res(r jsonb) returns text language sql as $$
  select case when r ->> 'ok' = 'true' then case when r ->> 'repetido' = 'true' then 'repetido' else 'ok' end else coalesce(r ->> 'erro', r ->> 'code') end $$;
create function public.t_direto(comando text) returns text language plpgsql as $$
begin execute comando; return 'ok'; exception when others then return case when sqlstate = '42501' then 'recusado' else sqlerrm end; end $$;
create function public.t_login(p text) returns void language sql as $$
  select set_config('t.uid', case when p = '' then '' else md5(p)::uuid::text end, false), set_config('t.email', p, false) $$;

-- Loja 1 exige PIN; loja 2 não. O gestor abre o caixa mas não tem a permissão de receber pagamento.
update public.tab_lojas set exigir_pin_supervisor = false where id = 2;
insert into public.tab_usuarios values (15, 'Gestora', 'gestora@t', 1, true, false, 'Gestor', '{caixa-historico}', null);
insert into public.tab_usuarios values (16, 'Gestora Dois', 'gestora2@t', 2, true, false, 'Gestor', '{caixa-historico}', null);
insert into public.tab_autorizadores_caixa values (20, 1, 'Fiscal', 'fiscal_caixa', true, extensions.crypt('9876', extensions.gen_salt('bf', 4)), null);

set role authenticated;
select public.t_login('op@t');
select public.t_confere('abre caixa 1', public.t_direto($c$insert into public.tab_caixas (loja_id, valor_abertura) values (1, 100)$c$), 'ok');
select public.t_login('op2@t');
select public.t_confere('abre caixa 2', public.t_direto($c$insert into public.tab_caixas (loja_id, valor_abertura) values (2, 100)$c$), 'ok');

select public.t_login('op@t');
select public.t_confere('suprimento sem PIN', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 40, 'troco', null, 's1')), 'INVALID_INPUT');
select public.t_confere('suprimento com PIN errado', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 40, 'troco', '0000', 's2')), 'INVALID_PIN');
reset role;
select public.t_confere('nada gravado nas recusas', (select count(*)::text from public.tab_caixa_mov), '0');
select public.t_confere('erro de PIN fica contado', (select sum(peso)::text from public.tab_pin_tentativas), '2');
set role authenticated;
select public.t_confere('suprimento com supervisor', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 40, 'troco', '4321', 's3')), 'ok');
select public.t_confere('repetido não lança de novo', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 40, 'troco', '4321', 's3')), 'repetido');
select public.t_confere('mesma chave com outro valor', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 41, 'troco', '4321', 's3')), 'DUPLICATE_KEY');
select public.t_confere('suprimento com fiscal, acima da gaveta', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 5000, 'troco', '9876', 's4')), 'ok');
select public.t_confere('sangria segue com PIN', public.t_res(public.app_caixa_movimentar(1, 'sangria', 10, 'cofre', '4321', 's5')), 'ok');
select public.t_confere('sangria segue limitada à gaveta', public.t_res(public.app_caixa_movimentar(1, 'sangria', 999999, 'cofre', '4321', 's6')), 'NOT_ENOUGH_CASH');

select public.t_login('op2@t');
select public.t_confere('sem PIN exigido segue como antes', public.t_res(public.app_caixa_movimentar(2, 'suprimento', 30, 'troco', null, 'n1')), 'ok');
select public.t_login('gestora2@t');
select public.t_confere('sem PIN exigido, gestão sem receber pagamento ainda supre', public.t_res(public.app_caixa_movimentar(2, 'suprimento', 5, 'troco', null, 'n2')), 'ok');
select public.t_login('gestora@t');
select public.t_confere('com PIN exigido, vale a regra da sangria', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 5, 'troco', '4321', 'n3')), 'FORBIDDEN');
select public.t_login('op2@t');
select public.t_confere('outra loja não supre o caixa 1, nem com o PIN certo', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 5, 'troco', '4321', 'x1')), 'CASH_NOT_FOUND');
select public.t_confere('outra loja não lê pela chave', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 40, 'troco', null, 's3')), 'CASH_NOT_FOUND');
reset role;
update public.tab_lojas set exigir_pin_supervisor = true where id = 2;
update public.tab_usuarios set pin_supervisor_hash = extensions.crypt('2222', extensions.gen_salt('bf', 4)), ids_acesso = '{admin}' where id = 16;
set role authenticated;
select public.t_login('op2@t');
select public.t_confere('PIN de supervisor de outra loja', public.t_res(public.app_caixa_movimentar(2, 'suprimento', 5, 'troco', '4321', 'x2')), 'INVALID_PIN');
reset role;
update public.tab_caixas set status = 'fechado' where id = 2;
set role authenticated;
select public.t_confere('caixa fechado', public.t_res(public.app_caixa_movimentar(2, 'suprimento', 5, 'troco', '2222', 'f1')), 'CASH_CLOSED');
reset role;
select public.t_confere('anon não executa', has_function_privilege('anon', 'public.app_caixa_movimentar(bigint, text, numeric, text, text, text)', 'execute')::text, 'false');

select public.t_confere('quem autorizou',
  (select string_agg(concat_ws('/', caixa_id, tipo, usuario_id, autorizado_por_id, autorizado_por_nome, autorizacao_fonte), ' ' order by id) from public.tab_caixa_mov),
  '1/suprimento/11/10/Sup/supervisor 1/suprimento/11/20/Fiscal/fiscal_caixa 1/sangria/11/10/Sup/supervisor 2/suprimento/12/12/Op Dois/sem_pin 2/suprimento/16/16/Gestora Dois/sem_pin');
select public.t_confere('auditoria do primeiro suprimento',
  (select dados ->> 'autorizadoPor' || '/' || (dados ->> 'fonte') || '/' || usuario_nome from public.tab_auditoria where acao = 'suprimento_caixa' order by id limit 1),
  'Sup/supervisor/Op');
