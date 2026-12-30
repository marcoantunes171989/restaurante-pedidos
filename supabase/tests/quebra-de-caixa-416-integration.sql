-- Teste da 416 em Postgres local descartável (nunca em HML/PROD). As tabelas e funções anteriores são dublês mínimos.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/quebra-de-caixa-416-integration.sql   (raiz do repositório)
\set ON_ERROR_STOP on
\encoding UTF8
set client_min_messages = warning;
do $$ begin
  if to_regclass('public.tab_lojas') is not null then raise exception 'Este teste é só para um banco local vazio. Nada foi feito.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create table public.tab_lojas (id bigint primary key, nome text, documento text);
create table public.tab_usuarios (id bigint primary key, nome text, email text, loja_id bigint);
create table public.tab_operadores_caixa (id bigint primary key, loja_id bigint, nome text);
create table public.tab_caixas (id bigint primary key, loja_id bigint, fechado_por bigint, operador_abertura_id bigint, operador_fechamento_id bigint,
  codigo_conferencia text, tesouraria_status text default 'pendente', tesouraria_resultado jsonb);
create table public.tab_lancamentos (id bigint generated always as identity primary key, loja_id bigint, data date, vencimento date, descricao text,
  tipo text, categoria text, valor numeric(12,2), status text, observacao text, motivo_cancelamento text, cancelado_em timestamptz,
  cancelado_por bigint, atualizado_em timestamptz);
create table public.tab_auditoria (id bigint generated always as identity primary key, loja_id bigint, usuario_id bigint, usuario_nome text,
  usuario_email text, acao text, entidade text, entidade_id bigint, dados jsonb, nivel_risco text, origem text);
create function public.app_usuario_id() returns bigint language sql stable security definer as $$ select id from public.tab_usuarios where email = current_setting('t.email', true) $$;
create function public.app_pp_quem_chama() returns public.tab_usuarios language sql stable security definer as $$ select * from public.tab_usuarios where email = current_setting('t.email', true) $$;
create function public.app_pp_financeiro_pode(p bigint) returns boolean language sql stable security definer as $$ select exists (select 1 from public.tab_usuarios where email = current_setting('t.email', true) and loja_id = p) $$;

\i supabase/migrations/416_quebra_de_caixa_vira_titulo.sql
-- Segunda execução: tem de ser repetível.
\i supabase/migrations/416_quebra_de_caixa_vira_titulo.sql
set client_min_messages = notice;

create function pg_temp.igual(o_que text, veio text, esperado text) returns void language plpgsql as $$
begin if veio is distinct from esperado then raise exception 'FALHOU: %: esperado %, veio %', o_que, esperado, veio; end if; raise notice 'ok - %', o_que; end $$;
create function pg_temp.fala(p_email text, cmd text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('t.email', p_email, false);
  set local role authenticated;
  begin execute cmd into v; exception when others then v := 'ERRO ' || sqlerrm; end;
  reset role;
  return v;
end $$;
-- Conclui a conferência com a diferença dada, como faz app_tesouraria_concluir.
create function pg_temp.conclui(p_caixa bigint, p_dif numeric) returns void language sql as $$
  update public.tab_caixas set tesouraria_status = 'conferido', tesouraria_resultado = jsonb_build_object('diferenca', p_dif) where id = p_caixa $$;
create function pg_temp.titulos(p_caixa bigint) returns text language sql as $$
  select coalesce(string_agg(t.valor || ' ' || t.status, ', ' order by q.id), 'nenhum') from public.tab_quebra_caixa q join public.tab_lancamentos t on t.id = q.lancamento_id where q.caixa_id = p_caixa $$;

insert into public.tab_lojas (id, nome, documento) values (1, 'Casa', '00000000000000'), (2, 'Outra', null);
insert into public.tab_usuarios values (1, 'Gestora', 'g@t', 1), (2, 'Alheia', 'a@t', 2);
insert into public.tab_operadores_caixa values (5, 1, 'Maria Caixa');
insert into public.tab_caixas (id, loja_id, operador_fechamento_id, codigo_conferencia) select n, 1, 5, 'FC-000' || n from generate_series(1, 6) n;

select pg_temp.conclui(1, -500);
select pg_temp.igual('sem limite não gera', pg_temp.titulos(1), 'nenhum');
select pg_temp.igual('outra empresa não define', pg_temp.fala('a@t', 'select public.app_quebra_definir_limite(1, 20)::text'), 'ERRO forbidden');
select pg_temp.igual('outra empresa não lê', pg_temp.fala('a@t', 'select public.app_quebra_config(1)::text'), 'ERRO forbidden');
select pg_temp.igual('limite negativo', pg_temp.fala('g@t', 'select public.app_quebra_definir_limite(1, -1)::text'), 'ERRO quebra_limite_invalido');
select pg_temp.igual('gestora define', pg_temp.fala('g@t', $$select public.app_quebra_definir_limite(1, 20) ->> 'limite'$$), '20.00');
select pg_temp.igual('mudança auditada', (select count(*)::text from public.tab_auditoria where acao = 'limite_de_quebra_de_caixa'), '1');

select pg_temp.conclui(2, -20);
select pg_temp.igual('falta igual ao limite não gera', pg_temp.titulos(2), 'nenhum');
select pg_temp.conclui(3, 50);
select pg_temp.igual('sobra não gera', pg_temp.titulos(3), 'nenhum');
select pg_temp.conclui(4, -50);
select pg_temp.igual('falta acima gera pelo valor inteiro', pg_temp.titulos(4), '50.00 pendente');
select pg_temp.igual('em nome do operador', (select descricao || ' | ' || tipo || ' | ' || categoria || ' | ' || (vencimento - data) from public.tab_lancamentos where id = (select lancamento_id from public.tab_quebra_caixa where caixa_id = 4)),
  'Quebra de caixa FC-0004 · Maria Caixa | receita | Quebra de caixa | 30');
select pg_temp.igual('tela lê o título', pg_temp.fala('g@t', $$select concat_ws(' ', r -> 'titulo' ->> 'operador', r -> 'titulo' ->> 'valor', r -> 'titulo' ->> 'empresa', r ->> 'limite') from public.app_quebra_do_caixa(4) r$$), 'Maria Caixa 50.00 Casa 20.00');
select pg_temp.igual('outra empresa não lê o título', pg_temp.fala('a@t', 'select public.app_quebra_do_caixa(4)::text'), 'ERRO tesouraria_caixa_nao_encontrado');
select pg_temp.igual('tabela fechada para a API', has_table_privilege('authenticated', 'public.tab_quebra_caixa', 'select')::text, 'false');

update public.tab_caixas set tesouraria_status = 'pendente', tesouraria_resultado = null where id = 4;
select pg_temp.igual('reabrir cancela o pendente', pg_temp.titulos(4), '50.00 cancelado');
select pg_temp.igual('a tela sabe que foi cancelado', pg_temp.fala('g@t', $$select public.app_quebra_do_caixa(4) -> 'titulo' ->> 'situacao'$$), 'cancelado');
insert into public.tab_caixas (id, loja_id, codigo_conferencia) values (7, 1, 'FC-0007');
select pg_temp.conclui(7, -90);
select pg_temp.igual('sem operador não gera', pg_temp.titulos(7), 'nenhum');
select pg_temp.conclui(4, -30);
select pg_temp.igual('concluir de novo gera outro', pg_temp.titulos(4), '50.00 cancelado, 30.00 pendente');

select pg_temp.conclui(5, -80);
update public.tab_lancamentos set status = 'pago' where id = (select lancamento_id from public.tab_quebra_caixa where caixa_id = 5);
do $$ begin
  update public.tab_caixas set tesouraria_status = 'pendente' where id = 5;
  raise exception 'FALHOU: reabriu com o título recebido';
exception when others then if sqlerrm <> 'quebra_ja_recebida' then raise; end if; raise notice 'ok - recebido não deixa reabrir'; end $$;

select pg_temp.fala('g@t', 'select public.app_quebra_definir_limite(1, 0)::text');
select pg_temp.conclui(6, -0.01);
select pg_temp.igual('limite zero cobra qualquer falta', pg_temp.titulos(6), '0.01 pendente');
