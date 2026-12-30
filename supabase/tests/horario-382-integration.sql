-- Teste da 382 em Postgres local descartável (nunca em HML/PROD).
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/horario-382-integration.sql
-- (executar a partir da raiz do repositório)
\set ON_ERROR_STOP on
set client_min_messages = warning;

do $$ begin
  if to_regclass('public.tab_pedidos') is not null then raise exception 'Só para banco local vazio. Nada foi feito.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;

create table public.tab_lojas (id bigint, ativo boolean, licenca_bloqueada boolean, modo_uso text, config_externo jsonb, funcionamento jsonb, prefixo text, nome text);
create table public.tab_produtos (id bigint, loja_id bigint, nome text, preco numeric, ativo boolean, disponivel boolean, visivel_qr boolean, visivel_externo boolean, categoria text, categoria_id bigint, adicionais jsonb, ingredientes text[]);
create table public.tab_promocoes (id bigint, loja_id bigint, ativo boolean, tipo text, data_inicio date, data_fim date, dias_semana jsonb, hora_inicio time, hora_fim time, produto_ids jsonb, produto_id bigint, categoria_id bigint, desconto_percent numeric, desconto_valor numeric);
create table public.tab_categorias (id bigint, loja_id bigint, nome text);
create table public.tab_grupos_opcoes (id bigint, loja_id bigint, produto_id bigint, nome text, ativo boolean, min_select int, max_select int, obrigatorio boolean);
create table public.tab_opcoes (id bigint, grupo_id bigint, loja_id bigint, nome text, preco_delta numeric, ativo boolean);
create table public.tab_mesas (id bigint, loja_id bigint, numero int, nome text, ativo boolean);
create table public.tab_pedidos (id text primary key, mesa text, comanda text, cliente text, cliente_telefone text, status text, status_pagamento text, itens jsonb, loja_id bigint, pagamento_forma text, pagamento_momento text, pagamento_troco_para numeric);
insert into public.tab_lojas values (1, true, false, 'ambos', '{}', '{}', 'T', 'T');
insert into public.tab_produtos values (2, 1, 'Refri', 8, true, true, true, true, 'B', null, '[]', '{}');

\i supabase/migrations/166_pub_criar_pedido_v2_prod_exact.sql

-- Pede com a loja no fuso em que agora são p_hora horas; p_dia: 0 = turno 18:00–02:00 hoje, -1 = ontem, 1 = amanhã.
create function pg_temp.pede(p_hora int, p_dia int) returns text language plpgsql as $$
declare
  v_dif int := (((extract(hour from now() at time zone 'UTC')::int - p_hora) % 24) + 24) % 24;
  v_tz  text := case when v_dif <= 12 then 'Etc/GMT+' || v_dif else 'Etc/GMT-' || (24 - v_dif) end;
  v_dow int;
begin
  v_dow := (extract(dow from now() at time zone v_tz)::int + p_dia + 7) % 7;
  update public.tab_lojas set funcionamento = jsonb_build_object('timezone', v_tz, 'externo',
    jsonb_build_object((array['dom','seg','ter','qua','qui','sex','sab'])[v_dow + 1], '[{"abre":"18:00","fecha":"02:00"}]'::jsonb));
  perform public.pub_criar_pedido_v2(1, 'externo', '[{"productId":2,"quantity":1}]', p_comanda => 'EXT-990000', p_cliente => 'Ana',
    p_telefone => '18999990000', p_tipo_entrega => 'retirada', p_forma_pagamento_id => 'pix');
  return 'aceito';
exception when others then
  return case when sqlerrm like 'PPV2:%' then 'recusado' else sqlerrm end;
end $$;
create function pg_temp.confere(nome text, obtido text, esperado text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  raise notice 'ok %', nome;
end $$;
set client_min_messages = notice;

select pg_temp.confere('antes: 00h com ontem fechado era aceito', pg_temp.pede(0, 0), 'aceito');
create temp table antes as select p.oid, p.proacl::text, p.prosecdef, p.proconfig::text, p.proowner from pg_proc p where p.proname = 'pub_criar_pedido_v2';

\i supabase/migrations/382_madrugada_so_do_turno_de_ontem.sql
create temp table corpo as select md5(prosrc) as h from pg_proc where proname = 'pub_criar_pedido_v2';
\i supabase/migrations/382_madrugada_so_do_turno_de_ontem.sql
select pg_temp.confere('rodar de novo não muda nada', (select md5(prosrc) from pg_proc where proname = 'pub_criar_pedido_v2'), (select h from corpo));
select pg_temp.confere('permissões, dono, definer e search_path preservados',
  (select count(*)::text from antes a join pg_proc p using (oid) where (p.proacl::text, p.prosecdef, p.proconfig::text, p.proowner) is distinct from (a.proacl, a.prosecdef, a.proconfig, a.proowner)), '0');

select pg_temp.confere('00h, turno só hoje: recusado', pg_temp.pede(0, 0), 'recusado');
select pg_temp.confere('01h, turno só hoje: recusado', pg_temp.pede(1, 0), 'recusado');
select pg_temp.confere('00h, turno de ontem: aceito', pg_temp.pede(0, -1), 'aceito');
select pg_temp.confere('01h, turno de ontem: aceito', pg_temp.pede(1, -1), 'aceito');
select pg_temp.confere('02h, turno de ontem já fechou: recusado', pg_temp.pede(2, -1), 'recusado');
select pg_temp.confere('17h, turno de hoje: recusado', pg_temp.pede(17, 0), 'recusado');
select pg_temp.confere('18h, turno de hoje: aceito', pg_temp.pede(18, 0), 'aceito');
select pg_temp.confere('23h, turno de hoje: aceito', pg_temp.pede(23, 0), 'aceito');
select pg_temp.confere('23h, turno de ontem: recusado', pg_temp.pede(23, -1), 'recusado');
select 'todos os testes da 382 passaram' as resultado;
