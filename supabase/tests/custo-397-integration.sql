-- Teste da 397 em Postgres local descartável (nunca em HML/PROD). Roda antes o teste da 390, que prepara a base.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/custo-397-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/lancamentos-390-integration.sql
set client_min_messages = warning;
create table if not exists public.tab_produtos (id bigint primary key, loja_id bigint, nome text, custo numeric(10,2) not null default 0);
create table public.tab_venda (id bigint primary key, loja_id bigint, origem text default 'venda', vendido_em timestamptz default now());
create table public.tab_venda_item (id bigint generated always as identity primary key, venda_id bigint, loja_id bigint, pedido_id text, produto_nome text, quantidade numeric(12,3) not null default 1, custo_unitario numeric(14,4));
insert into public.tab_produtos (id, loja_id, nome, custo) values
  (1, 1, 'Pizza', 60), (2, 1, 'Suco', 3), (3, 1, 'Nome novo', 8), (4, 1, 'Repetido', 5), (5, 1, 'Repetido', 7), (6, 1, 'Sem custo hoje', 0), (7, 2, 'Pizza', 10);
insert into public.tab_venda (id, loja_id, origem, vendido_em) values
  (1, 1, 'venda', now()), (2, 1, 'reconstruida', now()), (3, 1, 'venda', now() - interval '401 days'), (4, 2, 'venda', now());
insert into public.tab_venda_item (venda_id, loja_id, pedido_id, produto_nome, custo_unitario) values
  (1, 1, 'A', 'Pizza', 40), (1, 1, 'A', 'Pizza', 40), (1, 1, 'A', 'Suco', 3), (1, 1, 'A', 'Nome antigo', 8), (1, 1, 'A', 'Repetido', 5),
  (1, 1, 'A', 'Sem custo hoje', 2), (1, 1, 'A', 'Nunca teve', null), (2, 1, 'B', 'Pizza', null), (3, 1, 'C', 'Pizza', 20), (4, 2, 'D', 'Pizza', 9), (1, 1, 'E', 'Repetido', 7);
insert into public.tab_venda_item (venda_id, loja_id, pedido_id, produto_nome, custo_unitario, quantidade) values (1, 1, 'E', 'Repetido', 5, 3), (1, 1, 'G', 'Pizza', null, 1), (1, 1, 'F', 'Suco', 3, 1), (1, 1, 'F', 'Suco', 1, 1);  -- um dos dois é igual ao cadastro
\i supabase/migrations/397_custo_do_dia_da_venda.sql
\i supabase/migrations/397_custo_do_dia_da_venda.sql
set client_min_messages = notice;
create function pg_temp.custos(p_email text, p_loja bigint) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('email', p_email)::text, true);
  set local role authenticated;
  begin
    select string_agg(format('%s/%s=%s', x ->> 'pedido', x ->> 'produto', coalesce(trim_scale((x ->> 'custo')::numeric)::text, 'sem custo')), ' ' order by x ->> 'pedido', x ->> 'produto')
      into v from jsonb_array_elements(public.app_custos_das_vendas(p_loja)) x;
  exception when others then v := sqlerrm; end;
  reset role;
  return coalesce(v, 'vazio');
end $$;
select pg_temp.confere('só o que difere do cadastro de hoje', pg_temp.custos('gestora@t', 1), 'A/Nome antigo=8 A/Pizza=40 A/Repetido=5 A/Sem custo hoje=2 B/Pizza=sem custo E/Repetido=5.5 F/Suco=2 G/Pizza=sem custo');
select pg_temp.confere('garçom não lê custo', pg_temp.custos('garcom@t', 1), 'forbidden');
select pg_temp.confere('outra empresa não lê', pg_temp.custos('gestora@t', 2), 'forbidden');
select pg_temp.confere('todas as empresas, só o super', pg_temp.custos('gestora@t', null), 'forbidden');
update public.tab_produtos set custo = 40 where id = 1;
select pg_temp.confere('custo voltou a ser o mesmo: não precisa vir', pg_temp.custos('gestora@t', 1), 'A/Nome antigo=8 A/Repetido=5 A/Sem custo hoje=2 B/Pizza=sem custo E/Repetido=5.5 F/Suco=2 G/Pizza=sem custo');
select pg_temp.confere('visitante não executa', has_function_privilege('anon', 'public.app_custos_das_vendas(bigint)', 'execute')::text, 'false');
\echo 'TUDO OK 397'
