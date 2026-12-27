-- Teste da 381 em Postgres local descartável (nunca em HML/PROD).
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/total-381-integration.sql
-- (executar a partir da raiz do repositório)
\set ON_ERROR_STOP on
set client_min_messages = warning;

do $$ begin
  if to_regclass('public.tab_pedidos') is not null then raise exception 'Só para banco local vazio. Nada foi feito.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;

create table public.tab_usuarios (id bigint primary key, nome text, email text, loja_id bigint, perfil text, super_admin boolean, ids_acesso text[], ativo boolean);
create table public.tab_lojas (id bigint primary key, config_caixa jsonb, config_externo jsonb);
create table public.tab_caixas (id bigint primary key, loja_id bigint, status text);
create table public.tab_caixa_mov (id bigint generated always as identity, loja_id bigint, caixa_id bigint, tipo text, valor numeric, descricao text, usuario_id bigint);
create table public.tab_formas_pagamento (id bigint primary key, loja_id bigint, nome text, permite_troco boolean, tipo text);
create table public.tab_clientes (id bigint primary key, loja_id bigint, telefone text, empresa_convenio_id bigint);
create table public.tab_fidelidade_regras (id bigint, loja_id bigint, ativo boolean, valor_por_ponto numeric, pontos_por_real numeric);
create table public.tab_fidelidade_transacoes (id bigint generated always as identity, loja_id bigint, cliente_id bigint, pontos bigint, tipo text, descricao text, usuario_id bigint, pagamento_id bigint);
create table public.tab_lancamentos (id bigint);
create table public.tab_pedidos (id text primary key, loja_id bigint, mesa text, comanda text, cliente text, cliente_telefone text, itens jsonb, status text default 'recebido',
  status_pagamento text default 'aberto', pagamento_forma text, pagamento_troco_para numeric, origem text, endereco_entrega jsonb, criado_em timestamptz default clock_timestamp());
alter table public.tab_pedidos add unique (loja_id, id);
create table public.tab_pagamentos (id bigint generated always as identity primary key, mesa text, comandas text[], total numeric, troco numeric,
  detalhes jsonb, loja_id bigint, composicao jsonb, usuario_id bigint, criado_em timestamptz default now());
create table public.tab_venda (id bigint);

create function public.app_caller_email() returns text language sql as $$ select 'c@x' $$;
create publication supabase_realtime;
create function public.app_is_super() returns boolean language sql as $$ select false $$;
create function public.app_loja_id() returns bigint language sql as $$ select 9::bigint $$;
create function public.app_usuario_id() returns bigint language sql as $$ select 1::bigint $$;
create function public.app_pp_quem_chama() returns public.tab_usuarios language sql as $$ select * from public.tab_usuarios limit 1 $$;
create function public.app_pp_config_caixa(j jsonb) returns jsonb language sql as $$ select j $$;
create function public.app_pp_limite_centavos(j jsonb, c bigint) returns bigint language sql as $$ select c $$;
create function public.app_pp_cliente_do_telefone(l bigint, t text) returns bigint language sql as $$ select id from public.tab_clientes where loja_id = l and telefone = t $$;
create function public.app_pp_parcelas_no_caixa(l bigint, p jsonb, t numeric) returns table (posicao bigint, forma text, valor numeric) language sql as
  $$ select o, e ->> 'forma', (e ->> 'valor')::numeric - case when o = 1 then t else 0 end from jsonb_array_elements(p) with ordinality x(e, o) $$;
create function public.app_convenio_empresa_bloqueada(bigint) returns boolean language sql as $$ select false $$;
create function public.app_pedido_marcar_pago(i text, f text, s text) returns void language sql as $$ update public.tab_pedidos set status_pagamento = 'pago', pagamento_forma = f where id = i $$;
create function public.app_pp_registrar_venda(public.tab_pagamentos, text) returns void language sql as $$ select null::void $$;
create function public.app_valores_cobrados(bigint) returns jsonb language sql as $$ select '[]'::jsonb $$;
create function public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean) returns jsonb language sql as $$ select null::jsonb $$;
create function public.app_pp_numero(p jsonb) returns numeric language sql immutable as $$
  select case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric
              when jsonb_typeof(p) = 'string' and (p #>> '{}') ~ '^\s*-?\d+(\.\d+)?\s*$' then trim(p #>> '{}')::numeric end $$;

-- Funções reais, na ordem em que foram para o banco.
\i supabase/migrations/118_pagamentos_v2.sql
\i supabase/migrations/291_taxa_de_entrega_no_pedido.sql
\i supabase/migrations/324_conta_pagamento_parcial.sql
\i supabase/migrations/363_venda_balcao_sem_taxa_de_servico.sql
create or replace function public.app_pode_receber_pagamento(p_loja_id bigint) returns boolean language sql as $$ select true $$;

insert into public.tab_usuarios values (1, 'Cx', 'c@x', 9, 'caixa', false, '{cashier}', true);
insert into public.tab_lojas values (9, '{"taxaServico":{"enabled":false,"chargingRule":"nao_cobrar","percent":0}}', '{"taxaEntrega":5}');
insert into public.tab_caixas values (1, 9, 'aberto');
insert into public.tab_clientes values (1, 9, '18999990001', null), (2, 9, '18999990002', null);
insert into public.tab_fidelidade_regras values (1, 9, true, 1, 100);

create function pg_temp.confere(nome text, obtido text, esperado text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  raise notice 'ok %', nome;
end $$;
create function pg_temp.tenta(q text) returns text language plpgsql as $$
declare r text; begin execute q into r; return r; exception when others then return sqlerrm; end $$;
-- n pesagens de 0,642 kg a R$ 79,90 num pedido novo.
create function pg_temp.pesa(p_id text, n int, p_mesa text default 'Balcão', p_tel text default null) returns void language sql as $$
  insert into public.tab_pedidos (id, loja_id, mesa, itens, cliente_telefone)
  select p_id, 9, p_mesa, jsonb_agg(jsonb_build_object('name', 'Refeição kg', 'price', 79.9, 'quantity', 0.642)), p_tel from generate_series(1, n) $$;
set client_min_messages = notice;

-- ANTES da 381: o defeito existe.
select pg_temp.pesa('A', 2), pg_temp.pesa('B', 2);
select pg_temp.confere('antes: Pix 102,60 recusado', pg_temp.tenta($$select public.app_fechar_conta('{A}', '[{"forma":"Pix","valor":102.60}]')$$), 'troco_acima_do_permitido');
select pg_temp.confere('antes: parcial 102,60 recusado', pg_temp.tenta($$select public.app_conta_receber_parcial('k0', '{B}', 'Pix', 102.60, '[]', null, 1)$$), 'parcial_acima_do_saldo');

create temp table antes as select p.oid, p.proacl::text, p.prosecdef, p.proconfig::text, p.proowner from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/381_total_arredondado_por_item.sql
create temp table corpo as select oid, md5(prosrc) as h from pg_proc where pronamespace = 'public'::regnamespace;
\i supabase/migrations/381_total_arredondado_por_item.sql
select pg_temp.confere('rodar de novo não muda nada', (select count(*)::text from corpo c join pg_proc p using (oid) where md5(p.prosrc) <> c.h), '0');
select pg_temp.confere('permissões, dono, definer e search_path preservados',
  (select count(*)::text from antes a join pg_proc p using (oid) where (p.proacl::text, p.prosecdef, p.proconfig::text, p.proowner) is distinct from (a.proacl, a.prosecdef, a.proconfig, a.proowner)), '0');

select pg_temp.confere('Pix 102,60 aceito', pg_temp.tenta($$select r ->> 'total' || ' troco ' || (r ->> 'troco') from public.app_fechar_conta('{A}', '[{"forma":"Pix","valor":102.60}]') r$$)::text, '102.6000000000000000 troco 0.00000000000000000000');
select pg_temp.confere('parcial 50,00', pg_temp.tenta($$select public.app_conta_receber_parcial('k1', '{B}', 'Pix', 50, '[]', null, 1) ->> 'valor'$$), '50.00');
select pg_temp.confere('parcial acima do saldo recusado', pg_temp.tenta($$select public.app_conta_receber_parcial('k2', '{B}', 'Pix', 52.61, '[]', null, 1)$$), 'parcial_acima_do_saldo');
select pg_temp.confere('fecha com o restante', pg_temp.tenta($$select round((public.app_conta_fechar_com_parciais((select array_agg(id) from public.tab_conta_parciais where 'B' = any(pedido_ids)), '{B}', '[{"forma":"Pix","valor":52.60}]') ->> 'total')::numeric, 2)$$), '102.60');

-- Taxa de serviço calculada sobre o total arredondado por item.
update public.tab_lojas set config_caixa = '{"taxaServico":{"enabled":true,"chargingRule":"opcional","percent":10}}';
select pg_temp.pesa('M', 2, 'Mesa 01');
select pg_temp.confere('mesa com 10%: 112,86', pg_temp.tenta($$select round((public.app_fechar_conta('{M}', '[{"forma":"Pix","valor":112.86}]') ->> 'total')::numeric, 2)$$), '112.86');
update public.tab_lojas set config_caixa = '{"taxaServico":{"enabled":false,"chargingRule":"nao_cobrar","percent":0}}';

-- Pontos: a divisão entre os clientes soma o total cobrado.
select pg_temp.pesa('P1', 2, 'Mesa 02', '18999990001'), pg_temp.pesa('P2', 2, 'Mesa 02', '18999990002');
select public.app_fechar_conta('{P1,P2}', '[{"forma":"Pix","valor":205.20}]', p_pontos_no_servidor => true) is not null as fechou;
select pg_temp.confere('pontos: 102,60 para cada um', (select string_agg(descricao, ' | ' order by cliente_id) from public.tab_fidelidade_transacoes where tipo = 'earn'), 'Compra R$ 102,60 | Compra R$ 102,60');

-- Troco para: 102,60 + 5,00 de entrega.
select pg_temp.confere('troco para 107,59 recusado', left(pg_temp.tenta($$insert into public.tab_pedidos (id, loja_id, mesa, itens, pagamento_troco_para) select 'T', 9, 'Externo · Entrega', itens, 107.59 from public.tab_pedidos where id = 'A' returning id$$), 5), 'PPV2:');
select pg_temp.confere('troco para 107,60 aceito', pg_temp.tenta($$insert into public.tab_pedidos (id, loja_id, mesa, itens, pagamento_troco_para) select 'T', 9, 'Externo · Entrega', itens, 107.60 from public.tab_pedidos where id = 'A' returning id$$), 'T');

-- Quantidade inteira continua igual.
insert into public.tab_pedidos (id, loja_id, mesa, itens) values ('I', 9, 'Balcão', '[{"name":"X","price":19.99,"quantity":3},{"name":"Y","price":"8.5","quantity":"2"}]');
select pg_temp.confere('itens inteiros: 76,97', pg_temp.tenta($$select round((public.app_fechar_conta('{I}', '[{"forma":"Pix","valor":76.97}]') ->> 'total')::numeric, 2)$$), '76.97');
select 'todos os testes da 381 passaram' as resultado;
