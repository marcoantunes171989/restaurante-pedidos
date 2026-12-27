-- Teste da 398 em Postgres local descartável (nunca em HML/PROD). Roda antes o teste da 391, que prepara a base.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/recebimento-398-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/pagamento-391-integration.sql
set client_min_messages = warning;
create table if not exists public.tab_formas_pagamento (id bigint primary key, loja_id bigint, nome text, tipo text, permite_troco boolean default false, ativo boolean default true);
alter table public.tab_pagamentos add column if not exists detalhes jsonb;
do $$ begin
  if to_regprocedure('public.app_pp_numero(jsonb)') is null then
    create function public.app_pp_numero(p jsonb) returns numeric language sql immutable as 'select case jsonb_typeof(p) when ''number'' then (p #>> ''{}'')::numeric end';
  end if;
end $$;
insert into public.tab_formas_pagamento (id, loja_id, nome, tipo) values
  (1, 1, 'Cartão de Crédito', 'cartao_credito'), (2, 1, 'PIX', 'pix'), (3, 1, 'Dinheiro', 'dinheiro'), (4, 2, 'Cartão de Crédito', 'cartao_credito');
delete from public.tab_pagamentos;
\i supabase/migrations/398_taxa_e_prazo_por_forma.sql
\i supabase/migrations/398_taxa_e_prazo_por_forma.sql
set client_min_messages = notice;

create function pg_temp.hoje398() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.chama(p_email text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('email', p_email)::text, true);
  set local role authenticated;
  begin execute p_sql into v; exception when others then v := sqlerrm; end;
  reset role;
  return coalesce(v, 'ok');
end $$;
create function pg_temp.salvar(p_email text, p_loja int, p_forma int, p_taxa numeric, p_prazo int, p_desde date) returns text language sql as
$$ select coalesce(nullif(pg_temp.chama(p_email, format('select public.app_forma_recebimento_salvar(%s,%s,%L,%L,%L)::text', p_loja, p_forma, p_taxa, p_prazo, p_desde)), ''), 'ok') $$;
create function pg_temp.venda(p_id bigint) returns jsonb language sql as
$$ select x from jsonb_array_elements(pg_temp.chama('gestora@t', 'select public.app_valores_cobrados(1)')::jsonb) x where (x ->> 'id')::bigint = p_id $$;

select pg_temp.confere('prazo cai na sexta', public.app_pp_dia_do_recebimento('2026-12-24', 1)::text, '2026-12-25');
select pg_temp.confere('sábado vai para segunda', public.app_pp_dia_do_recebimento('2026-12-25', 1)::text, '2026-12-28');
select pg_temp.confere('domingo vai para segunda', public.app_pp_dia_do_recebimento('2026-12-26', 1)::text, '2026-12-28');
select pg_temp.confere('sem prazo fica no dia, mesmo sábado', public.app_pp_dia_do_recebimento('2026-12-26', 0)::text, '2026-12-26');

select pg_temp.confere('garçom não grava', pg_temp.salvar('garcom@t', 1, 1, 3, 30, pg_temp.hoje398()), 'forbidden');
select pg_temp.confere('garçom não lê', pg_temp.chama('garcom@t', 'select public.app_formas_recebimento(1)::text'), 'forbidden');
select pg_temp.confere('outra empresa', pg_temp.salvar('outra@t', 1, 1, 3, 30, pg_temp.hoje398()), 'forbidden');
select pg_temp.confere('forma de outra empresa', pg_temp.salvar('gestora@t', 1, 4, 3, 30, pg_temp.hoje398()), 'recebimento_forma_nao_encontrada');
select pg_temp.confere('dinheiro não tem taxa', pg_temp.salvar('gestora@t', 1, 3, 3, 30, pg_temp.hoje398()), 'recebimento_forma_sem_taxa');
select pg_temp.confere('taxa de 100%', pg_temp.salvar('gestora@t', 1, 1, 100, 30, pg_temp.hoje398()), 'recebimento_taxa_invalida');
select pg_temp.confere('prazo negativo', pg_temp.salvar('gestora@t', 1, 1, 3, -1, pg_temp.hoje398()), 'recebimento_prazo_invalido');
select pg_temp.confere('data futura', pg_temp.salvar('gestora@t', 1, 1, 3, 30, pg_temp.hoje398() + 1), 'recebimento_data_invalida');
select pg_temp.confere('ler direto na tabela', pg_temp.chama('gestora@t', 'select count(*)::text from public.tab_forma_recebimento'), 'permission denied for table tab_forma_recebimento');

-- Três vendas: antes da taxa, com a primeira taxa e com a taxa nova.
insert into public.tab_pagamentos (id, loja_id, composicao, criado_em, detalhes) values
  (931, 1, '{"pedidos":["A"],"total":100}', (pg_temp.hoje398() - 60 + time '12:00') at time zone 'America/Sao_Paulo', '[{"forma":"Cartão de Crédito","valor":100}]'),
  (932, 1, '{"pedidos":["B"],"total":100}', (pg_temp.hoje398() - 40 + time '23:30') at time zone 'America/Sao_Paulo', '[{"forma":"Cartão de Crédito","valor":70},{"forma":"Dinheiro","valor":20},{"forma":"Pontos (100 pts)","valor":10}]'),
  (933, 1, '{"pedidos":["C"],"total":33.33}', now(), '[{"forma":"cartão de crédito ","valor":33.33}]'),
  (934, 1, '{"pedidos":["D"],"total":10}', now(), null);
select pg_temp.confere('sem taxa cadastrada nada muda', coalesce(pg_temp.venda(931) ->> 'recebimentos', 'nada'), 'nada');
select pg_temp.confere('salvar taxa antiga', pg_temp.salvar('gestora@t', 1, 1, 3.5, 30, pg_temp.hoje398() - 50), 'ok');
select pg_temp.confere('salvar taxa nova', pg_temp.salvar('gestora@t', 1, 1, 2, 0, pg_temp.hoje398()), 'ok');
select pg_temp.confere('venda anterior à taxa continua sem ela', coalesce(pg_temp.venda(931) ->> 'recebimentos', 'nada'), 'nada');
select pg_temp.confere('venda das 23h30 fica com a taxa da época', ((pg_temp.venda(932) -> 'recebimentos' -> 0) - 'forma')::text,
  jsonb_build_object('valor', 70, 'taxa', 2.45, 'dia', public.app_pp_dia_do_recebimento(pg_temp.hoje398() - 40, 30))::text);
select pg_temp.confere('só o cartão tem recebimento', jsonb_array_length(pg_temp.venda(932) -> 'recebimentos')::text, '1');
select pg_temp.confere('pontos à parte', pg_temp.venda(932) ->> 'pontos', '10');
select pg_temp.confere('venda de hoje usa a taxa nova, com a forma escrita de outro jeito', (pg_temp.venda(933) -> 'recebimentos' -> 0 ->> 'taxa') || ' ' || (pg_temp.venda(933) -> 'recebimentos' -> 0 ->> 'dia'), '0.67 ' || pg_temp.hoje398());
select pg_temp.confere('venda sem detalhes', (pg_temp.venda(934) ?| array['recebimentos', 'pontos'])::text, 'false');
select pg_temp.confere('a vigência de hoje', pg_temp.chama('gestora@t', 'select public.app_formas_recebimento(1)::text')::jsonb -> 0 ->> 'taxa', '2.00');

-- Renomear leva a taxa; as vendas antigas seguem com o nome e a taxa delas.
update public.tab_formas_pagamento set nome = 'Crédito' where id = 1;
insert into public.tab_pagamentos (id, loja_id, composicao, criado_em, detalhes) values (935, 1, '{"pedidos":["E"],"total":100}', now(), '[{"forma":"Crédito","valor":100}]');
select pg_temp.confere('nome novo com a taxa vigente', pg_temp.venda(935) -> 'recebimentos' -> 0 ->> 'taxa', '2.00');
select pg_temp.confere('nome antigo mantém', pg_temp.venda(932) -> 'recebimentos' -> 0 ->> 'taxa', '2.45');

-- Tirar a taxa e regravar para trás.
select pg_temp.confere('zerar a partir de hoje', pg_temp.salvar('gestora@t', 1, 1, 0, 0, pg_temp.hoje398()), 'ok');
select pg_temp.confere('venda de hoje sem taxa', coalesce(pg_temp.venda(935) ->> 'recebimentos', 'nada'), 'nada');
select pg_temp.confere('regravar desde antes substitui o que vem depois', pg_temp.salvar('gestora@t', 1, 1, 5, 1, pg_temp.hoje398() - 10), 'ok');
select pg_temp.confere('venda de hoje com a regravada', pg_temp.venda(935) -> 'recebimentos' -> 0 ->> 'taxa', '5.00');
select pg_temp.confere('auditoria', (select count(*) || ' ' || max(usuario_nome) from public.tab_auditoria where entidade = 'forma_pagamento'), '4 Ana');

-- Forma que vira dinheiro perde a taxa a partir de hoje; a venda antiga não muda.
update public.tab_formas_pagamento set tipo = 'dinheiro' where id = 1;
select pg_temp.confere('virou dinheiro: hoje sem taxa', coalesce(pg_temp.venda(935) ->> 'recebimentos', 'nada'), 'nada');
select pg_temp.confere('venda antiga mantém', pg_temp.venda(932) -> 'recebimentos' -> 0 ->> 'taxa', '2.45');
update public.tab_formas_pagamento set tipo = 'cartao_credito' where id = 1;
-- Ida e volta do nome no mesmo dia fica com a última taxa, inclusive amanhã.
select pg_temp.confere('taxa 7', pg_temp.salvar('gestora@t', 1, 1, 7, 2, pg_temp.hoje398()), 'ok');
update public.tab_formas_pagamento set nome = 'Y' where id = 1;
select pg_temp.confere('taxa 8 em Y', pg_temp.salvar('gestora@t', 1, 1, 8, 2, pg_temp.hoje398()), 'ok');
update public.tab_formas_pagamento set nome = 'Crédito' where id = 1;
select pg_temp.confere('ida e volta', (select string_agg(taxa_percentual || '@' || (desde - pg_temp.hoje398()), ' ' order by desde) from public.tab_forma_recebimento where forma_nome = 'Crédito' and desde >= pg_temp.hoje398()), '8.00@0');
select pg_temp.confere('o nome abandonado termina hoje', (select string_agg(taxa_percentual || '@' || (desde - pg_temp.hoje398()), ' ' order by desde) from public.tab_forma_recebimento where forma_nome = 'Y'), '8.00@0 0.00@1');
-- Pontos: a mesma regra do fechamento, nunca com taxa.
insert into public.tab_formas_pagamento (id, loja_id, nome, tipo) values (9, 1, 'Vale Pontos', 'outro');
select pg_temp.confere('pontos não têm taxa', pg_temp.salvar('gestora@t', 1, 9, 3, 1, pg_temp.hoje398()), 'recebimento_forma_sem_taxa');
insert into public.tab_pagamentos (id, loja_id, composicao, criado_em, detalhes) values (936, 1, '{"pedidos":["F"],"total":60}', now(), '[{"forma":"Vale Pontos","valor":60}]');
select pg_temp.confere('Vale Pontos conta como pontos', pg_temp.venda(936) ->> 'pontos', '60');
select pg_temp.confere('quem só opera o caixa não recebe as taxas', (pg_temp.chama('caixa@t', 'select public.app_valores_cobrados(1)')::jsonb @? '$[*].recebimentos')::text, 'false');
-- Forma excluída e recriada com o mesmo nome, ou outra renomeada para ele, não herda a taxa.
select pg_temp.confere('taxa 9', pg_temp.salvar('gestora@t', 1, 1, 9, 2, pg_temp.hoje398()), 'ok');
delete from public.tab_formas_pagamento where id = 1;
insert into public.tab_formas_pagamento (id, loja_id, nome, tipo) values (20, 1, 'Crédito', 'dinheiro');
select pg_temp.confere('recriada como dinheiro', coalesce(pg_temp.venda(935) ->> 'recebimentos', 'nada'), 'nada');
delete from public.tab_formas_pagamento where id = 20;
insert into public.tab_formas_pagamento (id, loja_id, nome, tipo) values (21, 1, 'Vale', 'outro');
update public.tab_formas_pagamento set nome = 'Cartão de Crédito' where id = 21;
select pg_temp.confere('renomeada para nome que já teve taxa', coalesce(pg_temp.venda(933) ->> 'recebimentos', 'nada'), 'nada');
select pg_temp.confere('a venda antiga desse nome mantém', pg_temp.venda(932) -> 'recebimentos' -> 0 ->> 'taxa', '2.45');
\echo 'TUDO OK 398'
