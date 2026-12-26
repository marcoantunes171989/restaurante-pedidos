-- Teste da 380 em Postgres local descartável (nunca em HML/PROD). Usa as funções reais de PIN (357/358/378) e a 379.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/caixa-mov-380-integration.sql
-- (executar a partir da raiz do repositório)
\set ON_ERROR_STOP on
\encoding UTF8
set client_min_messages = warning;

do $$ begin
  if to_regclass('public.tab_pedidos') is not null then raise exception 'Este teste é só para um banco local vazio. Nada foi feito.'; end if;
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
create function public.app_pode_receber_pagamento(p bigint) returns boolean language sql as $$ select coalesce(public.app_loja_id() = p, false) $$;
create function public.app_caixa_pode_gerir(p bigint) returns boolean language sql as $$ select false $$;
grant usage on schema public, auth, extensions to anon, authenticated;

create table public.tab_lojas (id bigint primary key);
create table public.tab_usuarios (id bigint primary key, nome text, email text, loja_id bigint, ativo boolean,
  super_admin boolean, perfil text, ids_acesso text[], pin_supervisor_hash text);
create table public.tab_autorizadores_caixa (id bigint primary key, loja_id bigint, nome text, cargo text,
  ativo boolean, pin_hash text, cartao_hash text);
create table public.tab_pedidos (id text primary key, loja_id bigint, status text, status_pagamento text, motivo_cancelamento text);
create table public.tab_caixas (id bigint primary key, loja_id bigint, status text, valor_abertura numeric(10,2) not null default 0);
create table public.tab_caixa_mov (id bigint generated always as identity primary key, loja_id bigint, caixa_id bigint not null,
  tipo text not null, valor numeric(10,2) not null default 0, forma_pagamento_id bigint, descricao text, usuario_id bigint,
  criado_em timestamptz not null default now());
create table public.tab_auditoria (id bigint generated always as identity primary key, loja_id bigint, usuario_id bigint,
  usuario_nome text, usuario_email text, acao text not null, entidade text, entidade_id bigint, dados jsonb, nivel_risco text, origem text);

-- Mesmos direitos e política por empresa de produção.
grant select, insert on public.tab_caixa_mov to anon, authenticated;
grant select on public.tab_caixas to anon, authenticated;
alter table public.tab_caixa_mov enable row level security;
create policy rls_loja_tab_caixa_mov on public.tab_caixa_mov for all
  using (public.app_is_super() or loja_id = public.app_loja_id())
  with check (public.app_is_super() or loja_id = public.app_loja_id());

insert into public.tab_lojas values (1), (2);
insert into public.tab_usuarios values
  (10, 'Sup', 'sup@t', 1, true, false, 'Gestor', '{admin}', extensions.crypt('4321', extensions.gen_salt('bf', 4))),
  (11, 'Op',  'op@t',  1, true, false, 'Caixa', '{cashier}', null),
  (12, 'Op Dois', 'op2@t', 2, true, false, 'Caixa', '{cashier}', null),
  (13, 'Garçom', 'garcom@t', 1, true, false, 'Garçom', '{op_waiter}', null);
insert into public.tab_autorizadores_caixa values (20, 1, 'Fiscal', 'fiscal_caixa', true, extensions.crypt('9876', extensions.gen_salt('bf', 4)), null);
insert into public.tab_caixas values (1, 1, 'aberto', 100), (2, 1, 'fechado', 100), (3, 2, 'aberto', 100);

-- Só o que a 378 procura nas funções de cancelar e estornar.
create function public.app_caixa_cancelar_conta(p_pedido_ids text[], p_motivo text, p_pin text)
returns jsonb language plpgsql as $$ begin raise exception 'pin_supervisor_invalido'; end $$;
create function public.app_conta_estornar_parcial(p_id bigint, p_pin text, p_caixa_id bigint default null)
returns jsonb language plpgsql as $$ begin raise exception 'pin_invalido'; end $$;

\i supabase/migrations/357_pin_supervisor_parametro.sql
\i supabase/migrations/358_pin_cancelamento_obrigatorio_padrao.sql
\i supabase/migrations/378_pin_supervisor_exige_login_e_limita.sql
set client_min_messages = warning;
\i supabase/migrations/379_caixa_so_quem_opera_e_fechado_imutavel.sql
set client_min_messages = warning;
\i supabase/migrations/380_sangria_suprimento_no_servidor.sql
-- Segunda execução: tem de ser repetível.
\i supabase/migrations/380_sangria_suprimento_no_servidor.sql
set client_min_messages = notice;
update public.tab_lojas set exigir_pin_supervisor = true;

create function public.t_confere(nome text, obtido text, esperado text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  raise notice 'ok %', nome;
end $$;
-- 'ok' ou o código da recusa.
create function public.t_mov(caixa bigint, tipo text, valor numeric, pin text default null, descricao text default 'teste')
returns text language sql as $$
  select case when r ->> 'ok' = 'true' then 'ok' else r ->> 'code' end
    from public.app_caixa_movimentar(caixa, tipo, valor, descricao, pin) r $$;
-- Insert direto como o app faz (papel authenticated).
create function public.t_direto(comando text) returns text language plpgsql as $$
begin
  execute comando;
  return 'ok';
exception when insufficient_privilege then return 'recusado';
end $$;
create function public.t_login(email text, loja text) returns void language sql as $$
  select set_config('t.uid', case when email = '' then '' else md5(email)::uuid::text end, false),
         set_config('t.loja', loja, false), set_config('t.email', email, false); $$;

set role authenticated;
select public.t_login('', '');
select public.t_confere('sem login', public.t_mov(1, 'sangria', 10, '4321'), 'FORBIDDEN');
select public.t_login('garcom@t', '1');
select public.t_confere('sem acesso ao caixa', public.t_mov(1, 'suprimento', 10), 'CASH_NOT_FOUND');
select public.t_login('op2@t', '2');
select public.t_confere('outra loja', public.t_mov(1, 'sangria', 10, '4321'), 'CASH_NOT_FOUND');
select public.t_confere('outra loja no suprimento', public.t_mov(1, 'suprimento', 10), 'CASH_NOT_FOUND');

select public.t_login('op@t', '1');
select public.t_confere('tipo venda pela função', public.t_mov(1, 'venda', 10), 'INVALID_TYPE');
select public.t_confere('tipo nulo', public.t_mov(1, null, 10), 'INVALID_TYPE');
select public.t_confere('valor negativo', public.t_mov(1, 'sangria', -10, '4321'), 'INVALID_VALUE');
select public.t_confere('valor zero', public.t_mov(1, 'suprimento', 0), 'INVALID_VALUE');
select public.t_confere('valor nulo', public.t_mov(1, 'suprimento', null), 'INVALID_VALUE');
select public.t_confere('NaN', public.t_mov(1, 'suprimento', 'NaN'), 'INVALID_VALUE');
select public.t_confere('infinito', public.t_mov(1, 'suprimento', 'Infinity'), 'INVALID_VALUE');
select public.t_confere('três casas', public.t_mov(1, 'suprimento', 0.001), 'INVALID_VALUE');
select public.t_confere('caixa fechado', public.t_mov(2, 'suprimento', 10), 'CASH_CLOSED');
select public.t_confere('caixa inexistente', public.t_mov(99, 'suprimento', 10), 'CASH_NOT_FOUND');
select public.t_confere('sangria sem PIN', public.t_mov(1, 'sangria', 10), 'INVALID_INPUT');
select public.t_confere('sangria PIN errado', public.t_mov(1, 'sangria', 10, '0000'), 'INVALID_PIN');
reset role;
select public.t_confere('nada gravado nas recusas', (select count(*)::text from public.tab_caixa_mov), '0');
select public.t_confere('erro de PIN fica contado', (select sum(peso)::text from public.tab_pin_tentativas), '2');
set role authenticated;

select public.t_confere('suprimento sem PIN', public.t_mov(1, 'suprimento', 50), 'ok');
-- Venda direta (caminho sem a 218): só a parte em dinheiro conta na gaveta.
select public.t_confere('venda direta', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao) values (1, 1, 'venda', 30, 'Venda Dinheiro · M1')$c$), 'ok');
select public.t_confere('venda no PIX', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao) values (1, 1, 'venda', 500, 'Venda PIX · M2')$c$), 'ok');
-- Gaveta: 100 + 50 + 30 = 180.
select public.t_confere('acima da gaveta', public.t_mov(1, 'sangria', 180.01, '4321'), 'NOT_ENOUGH_CASH');
select public.t_confere('acima da gaveta não revela sem PIN', public.t_mov(1, 'sangria', 999, '0000'), 'INVALID_PIN');
select public.t_confere('sangria com supervisor', public.t_mov(1, 'sangria', 100, '4321', 'Cofre'), 'ok');
select public.t_confere('sangria com fiscal, até zerar', public.t_mov(1, 'sangria', 80, '9876'), 'ok');
select public.t_confere('gaveta vazia', public.t_mov(1, 'sangria', 0.01, '4321'), 'NOT_ENOUGH_CASH');

select public.t_confere('direto: sangria', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 1, 'sangria', 10)$c$), 'recusado');
select public.t_confere('direto: suprimento', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 1, 'suprimento', 10)$c$), 'recusado');
select public.t_confere('direto: tipo inventado', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 1, 'ajuste', 10)$c$), 'recusado');
select public.t_confere('direto: venda negativa', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 1, 'venda', -10)$c$), 'recusado');
select public.t_confere('direto: autorização forjada', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, autorizado_por_nome) values (1, 1, 'venda', 10, 'Sup')$c$), 'recusado');
select public.t_confere('venda em caixa fechado (379)', public.t_direto($c$do $d$ begin insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 2, 'venda', 10); exception when others then if sqlerrm = 'caixa_fechado' then raise insufficient_privilege; end if; raise; end $d$$c$), 'recusado');
select public.t_confere('direto: outra loja', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (2, 3, 'venda', 10)$c$), 'recusado');
reset role;
set role anon;
select public.t_confere('anon não insere', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 1, 'venda', 10)$c$), 'recusado');
select public.t_confere('anon não chama', public.t_direto($c$select public.app_caixa_movimentar(1, 'suprimento', 10)$c$), 'recusado');
reset role;

select public.t_confere('quem autorizou',
  (select string_agg(concat_ws('/', tipo, usuario_id, autorizado_por_id, autorizado_por_nome, autorizacao_fonte), ' ' order by id)
     from public.tab_caixa_mov where tipo <> 'venda'),
  'suprimento/11/11/Op/sem_pin sangria/11/10/Sup/supervisor sangria/11/20/Fiscal/fiscal_caixa');
select public.t_confere('auditoria',
  (select string_agg(concat_ws('/', loja_id, acao, usuario_id, dados ->> 'autorizadoPor', nivel_risco), ' ' order by id) from public.tab_auditoria),
  '1/suprimento_caixa/11/Op/medio 1/sangria_caixa/11/Sup/alto 1/sangria_caixa/11/Fiscal/alto');

-- Parâmetro "PIN obrigatório = Não": sangria sem PIN, em nome de quem está logado.
update public.tab_lojas set exigir_pin_supervisor = false where id = 1;
set role authenticated;
select public.t_confere('suprimento para a sangria', public.t_mov(1, 'suprimento', 20), 'ok');
select public.t_confere('sangria dispensada de PIN', public.t_mov(1, 'sangria', 5), 'ok');
reset role;
select public.t_confere('dispensada fica no operador',
  (select concat_ws('/', autorizado_por_id, autorizacao_fonte) from public.tab_caixa_mov order by id desc limit 1), '11/sem_pin');
