-- Teste da 414 em Postgres local descartável (nunca em HML/PROD). Roda antes o teste da 407, que prepara a base.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/fornecedor-obrigatorio-414-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/fornecedores-407-integration.sql
set client_min_messages = warning;
do $$ declare v text; begin  -- o teste da 407 termina com uma função mudada de propósito
  select replace(replace(pg_get_functiondef('public.app_pp_serie_gerar(bigint)'::regprocedure), 'perform 1; ', ''), ' /* outra frente, cita fornecedor_id */', '') into v; execute v;
end $$;
-- No lugar da função da 326: o ajuste vale antes do plano.
create table public.tab_sem_no_plano (loja_id bigint, tela text);
create function public.app_tela_liberada(p_loja_id bigint, p_tela text) returns boolean language sql stable security definer set search_path = public as
$$ select not public.app_tela_bloqueada(p_loja_id, p_tela) and not exists (select 1 from public.tab_sem_no_plano where loja_id = p_loja_id and tela = p_tela) $$;
create function pg_temp.nova(p_email text, p_mais text default '', p_valores text default '') returns text language sql as
$$ select pg_temp.como(p_email, format('insert into public.tab_lancamentos (loja_id, descricao, tipo, valor%s) values (1, %L, %L, 10%s)', p_mais, 'Conta 414', 'despesa', p_valores)) $$;
create function pg_temp.ult() returns bigint language sql as $$ select max(id) from public.tab_lancamentos $$;
create function pg_temp.regra(p_email text, p_loja bigint, p_exigir boolean) returns text language sql as
$$ select pg_temp.fala(p_email, format('select public.app_fornecedor_definir_regra(%L, %L)::text', p_loja, p_exigir)) $$;
create function pg_temp.proximas(p_id bigint, p jsonb) returns text language sql as
$$ select pg_temp.fala('gestora@t', format('select public.app_lancamento_serie_alterar(%s, %L)::text', p_id, p)) $$;

select pg_temp.confere('fornecedor do teste', pg_temp.salvar('gestora@t', 1, null, '{"nome":"Fornecedor 414"}')::jsonb ->> 'nome', 'Fornecedor 414');

-- Contas "antigas", de antes da regra
select pg_temp.confere('antiga pendente', pg_temp.nova('gestora@t'), 'linhas=1');
create temp table antiga as select pg_temp.ult() id;
select pg_temp.confere('antiga paga', pg_temp.nova('gestora@t', ', status', ', ''pago'''), 'linhas=1');
create temp table paga as select pg_temp.ult() id;
select pg_temp.confere('antiga parcelada', (pg_temp.criar('gestora@t', 401, pg_temp.d('{}')) = pg_temp.serie(401)::text)::text, 'true');
select pg_temp.confere('antiga recorrente', (pg_temp.criar('gestora@t', 402, pg_temp.d('{"modo":"recorrente","parcelas":null}')) = pg_temp.serie(402)::text)::text, 'true');
create temp table antes414 as select md5(string_agg(to_jsonb(t)::text, '|' order by id)) m from public.tab_lancamentos t;
\i supabase/migrations/414_fornecedor_obrigatorio.sql
\i supabase/migrations/414_fornecedor_obrigatorio.sql
set client_min_messages = notice;
select pg_temp.confere('aplicar duas vezes não muda conta', (select ((select m from antes414) = md5(string_agg(to_jsonb(t)::text, '|' order by id)))::text from public.tab_lancamentos t), 'true');
select pg_temp.confere('nasce em Sim', pg_temp.fala('gestora@t', 'select public.app_fornecedor_regra(1)::text'), 'true');

-- Conta nova
select pg_temp.confere('N única sem fornecedor', pg_temp.nova('gestora@t'), 'fornecedor_obrigatorio');
select pg_temp.confere('N nem já paga', pg_temp.nova('gestora@t', ', status', ', ''pago'''), 'fornecedor_obrigatorio');
select pg_temp.confere('N nem o administrador geral', pg_temp.nova('super@t'), 'fornecedor_obrigatorio');
select pg_temp.confere('com fornecedor passa', pg_temp.nova('gestora@t', ', fornecedor_id', ', ' || pg_temp.id('Fornecedor 414')), 'linhas=1');
create temp table comforn as select pg_temp.ult() id;
select pg_temp.confere('receita não precisa', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, tipo, valor) values (1, 'x', 'receita', 10)$q$), 'linhas=1');
create temp table receita as select pg_temp.ult() id;
select pg_temp.confere('N parcelada', pg_temp.criar('gestora@t', 403, pg_temp.d('{}')), 'fornecedor_obrigatorio');
select pg_temp.confere('N recorrente', pg_temp.criar('gestora@t', 403, pg_temp.d('{"modo":"recorrente","parcelas":null}')), 'fornecedor_obrigatorio');
select pg_temp.confere('nada sobrou', coalesce(pg_temp.serie(403)::text, 'nada'), 'nada');
select pg_temp.confere('parcelada com fornecedor', (pg_temp.criar('gestora@t', 404, pg_temp.par('Fornecedor 414')) = pg_temp.serie(404)::text)::text, 'true');
select pg_temp.confere('receita que se repete', (pg_temp.criar('gestora@t', 405, pg_temp.d('{"tipo":"receita"}')) = pg_temp.serie(405)::text)::text, 'true');

-- Antiga: baixa e cancelamento livres; o resto pede
select pg_temp.confere('N mudar ' || c, pg_temp.up((select id from antiga), c), 'fornecedor_obrigatorio') from unnest(array['valor = 11', 'descricao = ''y''', 'categoria = ''y''', 'vencimento = ''2026-12-30''', 'forma_pagamento = ''Pix''',
  'valor = 11, status = ''pago''']) c;
select pg_temp.confere('salvar sem mudar nada passa', pg_temp.up((select id from antiga), 'descricao = descricao, valor = 10.00, atualizado_em = now()'), 'linhas=1');
select pg_temp.confere('baixa livre', pg_temp.up((select id from antiga), 'status = ''pago'', data_pagamento = ''2026-12-20'''), 'linhas=1');
select pg_temp.confere('N conta paga: mudar o dia do pagamento', pg_temp.up((select id from paga), 'data_pagamento = ''2026-12-19'', motivo_alteracao = ''dia errado'''), 'fornecedor_obrigatorio');
select pg_temp.confere('conta paga: com o fornecedor junto passa', pg_temp.up((select id from paga), 'data_pagamento = ''2026-12-19'', motivo_alteracao = ''dia errado'', fornecedor_id = ' || pg_temp.id('Fornecedor 414')), 'linhas=1');
select pg_temp.confere('cancelar livre', pg_temp.up((select id from antiga), 'status = ''cancelado'', motivo_cancelamento = ''teste do fim'''), 'linhas=1');
select pg_temp.confere('N tirar o fornecedor', pg_temp.up((select id from comforn), 'fornecedor_id = null'), 'fornecedor_obrigatorio');
select pg_temp.confere('N receita que vira despesa', pg_temp.up((select id from receita), 'tipo = ''despesa'''), 'fornecedor_obrigatorio');

-- Repetição antiga
select pg_temp.confere('N esta e as próximas, sem fornecedor', pg_temp.proximas(pg_temp.conta(401, 2), '{"descricao":"Forno novo","valor":33.33,"vencimento":"2027-02-10"}'), 'fornecedor_obrigatorio');
select pg_temp.confere('N só o valor da parcela', pg_temp.proximas(pg_temp.conta(401, 2), (select jsonb_build_object('descricao', descricao, 'categoria', categoria, 'valor', 50, 'vencimento', vencimento) from public.tab_lancamentos where id = pg_temp.conta(401, 2))), 'fornecedor_obrigatorio');
select pg_temp.confere('nenhuma mudou', (select count(*)::text from public.tab_lancamentos where serie_id = pg_temp.serie(401) and descricao = 'Forno' and valor < 34), '3');
select pg_temp.confere('com fornecedor passa', pg_temp.proximas(pg_temp.conta(401, 2), (select jsonb_build_object('descricao', 'Forno novo', 'valor', valor, 'vencimento', vencimento, 'fornecedorId', pg_temp.id('Fornecedor 414')) from public.tab_lancamentos where id = pg_temp.conta(401, 2))), '2');
select pg_temp.confere('a primeira segue sem', pg_temp.f(401), '- Fornec Fornec');
select pg_temp.confere('baixa da parcela sem fornecedor', pg_temp.up(pg_temp.conta(401, 1), 'status = ''pago'''), 'linhas=1');
update public.tab_lancamentos set status = 'cancelado', motivo_cancelamento = 'manutenção' where serie_id = pg_temp.serie(402);
create temp table n402 as select count(*) n from public.tab_lancamentos where serie_id = pg_temp.serie(402);
select public.app_pp_serie_gerar(pg_temp.serie(402));
select pg_temp.confere('a recorrente antiga segue criando contas', (select (count(*) > (select n from n402))::text from public.tab_lancamentos where serie_id = pg_temp.serie(402)), 'true');
select pg_temp.confere('cancelar as próximas segue livre', (pg_temp.fala('gestora@t', format('select public.app_lancamento_serie_cancelar(%s, %L)::text', (select min(id) from public.tab_lancamentos where serie_id = pg_temp.serie(402) and status = 'pendente'), 'fim do teste'))::int > 0)::text, 'true');
insert into public.tab_lancamentos (loja_id, descricao, tipo, valor) values (1, 'Manutenção', 'despesa', 1);  -- pelo banco, passa
update public.tab_lancamentos set valor = 2 where id = pg_temp.ult();
select pg_temp.confere('manutenção do banco segue livre', (select valor::text from public.tab_lancamentos where id = pg_temp.ult()), '2.00');

-- Contas a Pagar bloqueada: a tela não tem o campo
insert into public.tab_loja_liberacoes values (1, 'contas-pagar');
select pg_temp.confere('bloqueada não exige', pg_temp.nova('gestora@t'), 'linhas=1');
delete from public.tab_loja_liberacoes;

insert into public.tab_sem_no_plano values (1, 'contas-pagar');
select pg_temp.confere('fora do plano, sem bloqueio, também não', pg_temp.nova('gestora@t') || ' ' || (pg_temp.criar('gestora@t', 407, pg_temp.d('{}')) = pg_temp.serie(407)::text), 'linhas=1 true');
select pg_temp.confere('e o parâmetro some', coalesce(pg_temp.fala('gestora@t', 'select public.app_fornecedor_regra(1)::text'), 'nulo'), 'nulo');
delete from public.tab_sem_no_plano;

-- Pela API: tirar o fornecedor da repetição, com a última pendente virando receita
select pg_temp.confere('recorrente com fornecedor', (pg_temp.criar('gestora@t', 408, pg_temp.par('Fornecedor 414', '{"modo":"recorrente","parcelas":null}')) = pg_temp.serie(408)::text)::text, 'true');
create temp table ult408 as select max(id) id from public.tab_lancamentos where serie_id = pg_temp.serie(408) and status = 'pendente';
select pg_temp.confere('a última vira receita', pg_temp.up((select id from ult408), 'tipo = ''receita'''), 'linhas=1');
select pg_temp.confere('N e a repetição não perde o fornecedor', pg_temp.proximas((select id from ult408), '{"descricao":"x","valor":10,"vencimento":"2027-02-10","fornecedorId":null}'), 'fornecedor_obrigatorio');
select pg_temp.confere('segue com ele', (select f.nome from public.tab_lancamento_serie s join public.tab_fornecedores f on f.id = s.fornecedor_id where s.id = pg_temp.serie(408)), 'Fornecedor 414');

-- 399 reaplicada por cima: a tela esconde o campo, e o banco para de exigir
set client_min_messages = warning;
\i supabase/migrations/399_contas_parceladas_e_recorrentes.sql
set client_min_messages = notice;
select pg_temp.confere('399 por cima não trava a despesa', pg_temp.nova('gestora@t') || ' ' || (pg_temp.criar('gestora@t', 409, pg_temp.d('{}')) = pg_temp.serie(409)::text), 'linhas=1 true');
set client_min_messages = warning;
\i supabase/migrations/407_fornecedores.sql
set client_min_messages = notice;
select pg_temp.confere('a 407 de novo volta a exigir', pg_temp.nova('gestora@t'), 'fornecedor_obrigatorio');

-- Regra da empresa
create temp table au414 as select pg_temp.auds() n;
select pg_temp.confere('N ' || e || ' não muda a regra', pg_temp.regra(e, 1, false), 'forbidden') from unnest(array['garcom@t', 'caixa@t', 'gerente@t', 'inativa@t', 'outra@t', 'ninguem@t', '']) e;
select pg_temp.confere('N ' || e || ' não lê', pg_temp.fala(e, 'select public.app_fornecedor_regra(1)::text'), 'forbidden') from unnest(array['garcom@t', 'outra@t', '']) e;
select pg_temp.confere('N regra vazia', pg_temp.regra('gestora@t', 1, null), 'fornecedor_regra_invalida');
select pg_temp.confere('repetir a mesma não audita', pg_temp.regra('gestora@t', 1, true) || ' ' || (pg_temp.auds() = (select n from au414)), 'true true');
select pg_temp.confere('desliga', pg_temp.regra('gestora@t', 1, false) || ' ' || pg_temp.nova('gestora@t') || ' ' || (pg_temp.criar('gestora@t', 406, pg_temp.d('{}')) = pg_temp.serie(406)::text), 'false linhas=1 true');
select pg_temp.confere('a troca está na Auditoria', (select usuario_nome || ' ' || dados::text from public.tab_auditoria where acao = 'regra_do_fornecedor'), 'Ana {"antes": true, "regra": "exigirFornecedor", "depois": false}');
select pg_temp.confere('a outra empresa segue em Sim', pg_temp.fala('outra@t', 'select public.app_fornecedor_regra(2)::text'), 'true');
select pg_temp.confere('N visitante não executa', (select bool_or(has_function_privilege('anon', oid, 'execute'))::text from pg_proc where proname in ('app_fornecedor_regra', 'app_fornecedor_definir_regra')), 'false');
select pg_temp.confere('N internas fechadas ao usuário', (select bool_or(has_function_privilege('authenticated', oid, 'execute'))::text from pg_proc where proname in ('app_pp_fornecedor_exigido', 'app_pp_lancamento_exigir_fornecedor', 'app_pp_serie_exigir_fornecedor')), 'false');

-- Aplicar de novo guarda a escolha; desfazer libera
set client_min_messages = warning;
\i supabase/migrations/414_fornecedor_obrigatorio.sql
set client_min_messages = notice;
select pg_temp.confere('aplicar de novo guarda a escolha', pg_temp.fala('gestora@t', 'select public.app_fornecedor_regra(1)::text'), 'false');
select pg_temp.confere('liga', pg_temp.regra('gestora@t', 1, true) || ' ' || pg_temp.nova('gestora@t'), 'true fornecedor_obrigatorio');
\! sed -n '/^-- Rollback:/,/^-- ═/p' supabase/migrations/414_fornecedor_obrigatorio.sql | sed '1d;$d;s/^-- //' > /tmp/rollback-414.sql
\i /tmp/rollback-414.sql
select pg_temp.confere('desfeita, não exige', pg_temp.nova('gestora@t') || ' ' || (select count(*) from pg_proc where proname ~ 'exigir_fornecedor|fornecedor_exigido|fornecedor_(definir_)?regra$'), 'linhas=1 0');
\echo 'TUDO OK 414'
