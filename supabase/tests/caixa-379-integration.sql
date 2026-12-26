-- Teste da 379 em Postgres local descartável (nunca em HML/PROD).
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/caixa-379-integration.sql
\set ON_ERROR_STOP on
set client_min_messages = warning;
set lc_messages = 'C';
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;

create function public.app_caller_email() returns text language sql as $$ select current_setting('t.email', true) $$;
create table public.tab_usuarios (id bigint primary key, email text, loja_id bigint, ativo boolean, super_admin boolean, perfil text, ids_acesso text[]);
create function public.app_caixa_pode_gerir(p bigint) returns boolean language sql security definer as $$
  select exists (select 1 from public.tab_usuarios where email = current_setting('t.email', true) and loja_id = p and 'admin' = any(ids_acesso)) $$;
create table public.tab_caixas (id bigint primary key, loja_id bigint, status text, valor_fechamento numeric, fechado_por bigint,
  tesouraria_status text, tesouraria_conferido_por bigint, tesouraria_conferido_em timestamptz, proximo_fundo_troco numeric, senha_operador text);
create table public.tab_caixa_mov (id bigint generated always as identity primary key, loja_id bigint,
  caixa_id bigint references public.tab_caixas(id) on delete cascade, tipo text, valor numeric, usuario_id bigint);
insert into public.tab_usuarios values
  (1, 'caixa@t', 1, true, false, 'caixa', '{cashier}'),
  (2, 'garcom@t', 1, true, false, 'garcom', '{op_waiter}'),
  (3, 'admin@t', 1, true, false, 'admin', '{admin}'),
  (4, 'hist@t', 1, true, false, 'financeiro', '{caixa-historico}');
grant select, insert, update, delete on public.tab_caixas, public.tab_caixa_mov to authenticated;
grant select on public.tab_usuarios to authenticated;
alter table public.tab_caixas enable row level security;
alter table public.tab_caixa_mov enable row level security;
create policy loja on public.tab_caixas for all using (loja_id = 1) with check (loja_id = 1);
create policy loja on public.tab_caixa_mov for all using (loja_id = 1) with check (loja_id = 1);

\i supabase/migrations/379_caixa_so_quem_opera_e_fechado_imutavel.sql
\i supabase/migrations/379_caixa_so_quem_opera_e_fechado_imutavel.sql
set client_min_messages = notice;

-- Roda o comando como o usuário da API e devolve "linhas=N" ou o erro.
create function pg_temp.como(quem text, comando text) returns text language plpgsql as $$
declare n int;
begin
  perform set_config('t.email', quem, true);
  set local role authenticated;
  begin
    execute comando; get diagnostics n = row_count;
  exception when others then
    reset role; return sqlerrm;
  end;
  reset role; return 'linhas=' || n;
end $$;
create function pg_temp.confere(nome text, obtido text, esperado text) returns void language plpgsql as $$
begin
  if obtido not like esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  raise notice 'ok %', nome;
end $$;

select pg_temp.confere('garçom não abre', pg_temp.como('garcom@t', $q$insert into public.tab_caixas (id, loja_id, status) values (9, 1, 'aberto')$q$), '%row-level security%');
select pg_temp.confere('caixa abre', pg_temp.como('caixa@t', $q$insert into public.tab_caixas (id, loja_id, status) values (1, 1, 'aberto')$q$), 'linhas=1');
select pg_temp.confere('caixa lança', pg_temp.como('caixa@t', $q$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 1, 'sangria', 5)$q$), 'linhas=1');
select pg_temp.confere('garçom não lança', pg_temp.como('garcom@t', $q$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 1, 'venda', 5)$q$), '%row-level security%');
select pg_temp.confere('garçom não fecha', pg_temp.como('garcom@t', $q$update public.tab_caixas set status = 'fechado' where id = 1$q$), 'linhas=0');
select pg_temp.confere('caixa fecha', pg_temp.como('caixa@t', $q$update public.tab_caixas set status = 'fechado', valor_fechamento = 100 where id = 1$q$), 'linhas=1');
select pg_temp.confere('segundo fechamento recusado', pg_temp.como('caixa@t', $q$update public.tab_caixas set status = 'fechado', valor_fechamento = 1 where id = 1$q$), 'caixa_ja_fechado');
select pg_temp.confere('não reabre', pg_temp.como('admin@t', $q$update public.tab_caixas set status = 'aberto' where id = 1$q$), 'caixa_ja_fechado');
select pg_temp.confere('não lança em fechado', pg_temp.como('caixa@t', $q$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor) values (1, 1, 'sangria', 5)$q$), 'caixa_fechado');
select pg_temp.confere('tesouraria confere', pg_temp.como('hist@t', $q$update public.tab_caixas set tesouraria_status = 'conferido', tesouraria_conferido_por = 4, tesouraria_conferido_em = now(), proximo_fundo_troco = 50 where id = 1$q$), 'linhas=1');
select pg_temp.confere('ninguém apaga', pg_temp.como('admin@t', $q$delete from public.tab_caixas where id = 1$q$), 'permission denied%');
select pg_temp.confere('valor intacto', (select valor_fechamento::text from public.tab_caixas where id = 1), '100');
-- Manutenção no banco continua possível.
update public.tab_caixas set fechado_por = null where id = 1;
select pg_temp.confere('dono do banco altera', 'ok', 'ok');
