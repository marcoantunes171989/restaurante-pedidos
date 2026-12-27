-- Teste da 399 em Postgres local descartável (nunca em HML/PROD). Roda antes o teste da 391, que prepara a base.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/series-399-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/pagamento-391-integration.sql
set client_min_messages = warning;
create temp table antes as select md5(string_agg(t::text, '|' order by id)) as m from public.tab_lancamentos t;
\i supabase/migrations/399_contas_parceladas_e_recorrentes.sql
\i supabase/migrations/399_contas_parceladas_e_recorrentes.sql
set client_min_messages = notice;
create function pg_temp.h() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.fala(p_email text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('email', p_email)::text, true);
  set local role authenticated;
  begin execute p_sql into v; exception when others then v := sqlerrm; end;
  reset role;
  return v;
end $$;
create function pg_temp.criar(p_email text, p_chave int, p_dados jsonb) returns text language sql as
$$ select pg_temp.fala(p_email, format('select public.app_lancamento_serie_criar(1, %L, %L)::text', lpad(p_chave::text, 32, '0'), p_dados)) $$;
create function pg_temp.serie(p_chave int) returns bigint language sql as $$ select id from public.tab_lancamento_serie where chave = lpad(p_chave::text, 32, '0')::uuid $$;
create function pg_temp.contas(p_chave int) returns text language sql as
$$ select string_agg(format('%s:%s:%s:%s', parcela, to_char(vencimento, 'DD/MM/YY'), valor, status), ' ' order by parcela) from public.tab_lancamentos where serie_id = pg_temp.serie(p_chave) $$;
create function pg_temp.conta(p_chave int, p_n int) returns bigint language sql as $$ select id from public.tab_lancamentos where serie_id = pg_temp.serie(p_chave) and parcela = p_n $$;
create function pg_temp.d(p jsonb) returns jsonb language sql as $$ select '{"modo":"parcelada","tipo":"despesa","descricao":"Forno","categoria":"Manutenção","valor":100,"parcelas":3,"vencimento":"2027-01-31"}'::jsonb || p $$;

-- Datas
select pg_temp.confere('dia 31 vira o último dia do mês e volta', (select string_agg(to_char(public.app_pp_serie_vencimento('2027-01-31', 'mensal', n), 'DD/MM'), ' ' order by n) from generate_series(0, 4) n), '31/01 28/02 31/03 30/04 31/05');
select pg_temp.confere('semanal, anual e bissexto', public.app_pp_serie_vencimento('2026-12-28', 'semanal', 1) || ' ' || public.app_pp_serie_vencimento('2028-02-29', 'anual', 1), '2027-01-04 2029-02-28');

-- Parcelada
select pg_temp.confere('garçom não cria', pg_temp.criar('garcom@t', 1, pg_temp.d('{}')), 'forbidden');
select pg_temp.confere('outra empresa não cria', pg_temp.criar('outra@t', 1, pg_temp.d('{}')), 'forbidden');
select pg_temp.confere('cria', (pg_temp.criar('gestora@t', 1, pg_temp.d('{}')) = pg_temp.serie(1)::text)::text, 'true');
select pg_temp.confere('centavos exatos, a sobra na primeira', pg_temp.contas(1), '1:31/01/27:33.34:pendente 2:28/02/27:33.33:pendente 3:31/03/27:33.33:pendente');
select pg_temp.confere('o mesmo pedido outra vez não duplica', (pg_temp.criar('gestora@t', 1, pg_temp.d('{}')) = pg_temp.serie(1)::text)::text || ' ' || (select count(*) from public.tab_lancamentos where serie_id = pg_temp.serie(1)), 'true 3');
select pg_temp.confere('mesmo pedido com outro valor avisa, não finge que gravou', pg_temp.criar('gestora@t', 1, pg_temp.d('{"valor":200}')), 'serie_ja_criada');
select pg_temp.confere('ou com outra categoria', pg_temp.criar('gestora@t', 1, pg_temp.d('{"categoria":"Aluguel"}')), 'serie_ja_criada');
select pg_temp.confere('valor de cada parcela', pg_temp.criar('gestora@t', 2, pg_temp.d('{"valorDe":"parcela","valor":49.99,"parcelas":2}')) || pg_temp.contas(2), pg_temp.serie(2) || '1:31/01/27:49.99:pendente 2:28/02/27:49.99:pendente');
select pg_temp.confere('uma parcela', pg_temp.criar('gestora@t', 3, pg_temp.d('{"parcelas":1}')), 'serie_parcelas_invalidas');
select pg_temp.confere('sem vencimento', pg_temp.criar('gestora@t', 3, pg_temp.d('{"vencimento":null}')), 'serie_vencimento_invalido');
select pg_temp.confere('ano errado', pg_temp.criar('gestora@t', 3, pg_temp.d('{"vencimento":"0202-01-10"}')), 'serie_vencimento_invalido');
select pg_temp.confere('valor zero', pg_temp.criar('gestora@t', 3, pg_temp.d('{"valor":0}')), 'lancamento_valor_invalido');
select pg_temp.confere('um centavo em três', pg_temp.criar('gestora@t', 3, pg_temp.d('{"valor":0.01}')), 'lancamento_valor_invalido');
select pg_temp.confere('modo desconhecido', pg_temp.criar('gestora@t', 3, pg_temp.d('{"modo":"x"}')), 'serie_dados_invalidos');
select pg_temp.confere('auditoria com quem criou', (select count(*) || ' ' || max(usuario_nome) from public.tab_auditoria a where a.entidade_id = any (select l.id from public.tab_lancamentos l where l.serie_id = pg_temp.serie(1))), '3 Ana');

-- Vínculo e baixa
select pg_temp.confere('vínculo só pelo banco', pg_temp.como('gestora@t', format($q$insert into public.tab_lancamentos (loja_id, descricao, valor, serie_id, parcela) values (1, 'x', 5, %s, 9)$q$, pg_temp.serie(1))), 'lancamento_vinculo_reservado');
select pg_temp.confere('não troca de parcela', pg_temp.como('gestora@t', format('update public.tab_lancamentos set parcela = 9 where id = %s', pg_temp.conta(1, 1))), 'lancamento_vinculo_reservado');
select pg_temp.confere('baixa da primeira', pg_temp.como('gestora@t', format($q$update public.tab_lancamentos set status = 'pago', data_pagamento = pg_temp.h() where id = %s$q$, pg_temp.conta(1, 1))), 'linhas=1');
select pg_temp.confere('editar só uma', pg_temp.como('gestora@t', format($q$update public.tab_lancamentos set valor = 40 where id = %s$q$, pg_temp.conta(1, 2))), 'linhas=1');

-- Esta e as próximas
create function pg_temp.alterar(p_email text, p_id bigint, p jsonb) returns text language sql as $$ select pg_temp.fala(p_email, format('select public.app_lancamento_serie_alterar(%s, %L)::text', p_id, p)) $$;
select pg_temp.confere('garçom não altera', pg_temp.alterar('garcom@t', pg_temp.conta(1, 2), '{"descricao":"Forno novo","valor":35,"vencimento":"2027-02-28"}'), 'forbidden');
select pg_temp.confere('conta paga não muda', pg_temp.alterar('gestora@t', pg_temp.conta(1, 1), '{"descricao":"Forno novo","valor":35,"vencimento":"2027-01-31"}'), 'serie_conta_nao_pendente');
select pg_temp.confere('muda valor sem mudar o dia', pg_temp.alterar('gestora@t', pg_temp.conta(1, 2), '{"descricao":"Forno novo","valor":35,"vencimento":"2027-02-28"}'), '2');
select pg_temp.confere('a terceira continua dia 31', pg_temp.contas(1), '1:31/01/27:33.34:pago 2:28/02/27:35.00:pendente 3:31/03/27:35.00:pendente');
select pg_temp.confere('muda o dia', pg_temp.alterar('gestora@t', pg_temp.conta(1, 2), '{"descricao":"Forno novo","valor":35,"vencimento":"2027-02-10"}'), '2');
select pg_temp.confere('as próximas acompanham', pg_temp.contas(1), '1:31/01/27:33.34:pago 2:10/02/27:35.00:pendente 3:10/03/27:35.00:pendente');

-- Recorrente
select pg_temp.confere('aluguel começa hoje', pg_temp.criar('gestora@t', 10, pg_temp.d(jsonb_build_object('modo', 'recorrente', 'descricao', 'Aluguel', 'valor', 2500, 'vencimento', pg_temp.h()))), pg_temp.serie(10)::text);
select pg_temp.confere('só os próximos 60 dias', (select count(*) between 2 and 3 and max(vencimento) <= pg_temp.h() + 62 and bool_and(valor = 2500 and parcelas is null) from public.tab_lancamentos where serie_id = pg_temp.serie(10))::text, 'true');
select pg_temp.confere('nada a completar', pg_temp.fala('gestora@t', 'select public.app_lancamento_series_completar(1)::text'), '0');
select pg_temp.confere('garçom não completa', pg_temp.fala('garcom@t', 'select public.app_lancamento_series_completar(1)::text'), 'forbidden');
select pg_temp.confere('anual cria a próxima, mesmo longe', pg_temp.criar('gestora@t', 11, pg_temp.d(jsonb_build_object('modo', 'recorrente', 'intervalo', 'anual', 'descricao', 'Alvará', 'vencimento', pg_temp.h()))), pg_temp.serie(11)::text);
select pg_temp.confere('esta e a do ano que vem', (select count(*) from public.tab_lancamentos where serie_id = pg_temp.serie(11))::text, '2');

-- Três meses sem abrir o sistema
select pg_temp.confere('semanal', pg_temp.criar('gestora@t', 12, pg_temp.d(jsonb_build_object('modo', 'recorrente', 'intervalo', 'semanal', 'descricao', 'Faxina', 'vencimento', pg_temp.h()))), pg_temp.serie(12)::text);
delete from public.tab_lancamentos where serie_id = pg_temp.serie(12);
update public.tab_lancamento_serie set ancora = pg_temp.h() - 91, geradas = 0 where chave = lpad('12', 32, '0')::uuid;
select pg_temp.confere('completa o que faltou', pg_temp.fala('gestora@t', 'select public.app_lancamento_series_completar(1)::text'), '22');
select pg_temp.confere('e não repete', pg_temp.fala('gestora@t', 'select public.app_lancamento_series_completar(1)::text'), '0');
select pg_temp.confere('na auditoria, quem criou foi o banco', (select string_agg(distinct a.usuario_nome, ',') from public.tab_auditoria a join public.tab_lancamentos l on l.id = a.entidade_id where l.serie_id = pg_temp.serie(12)), 'Banco de dados');

-- Cancelar ou pagar só a próxima não deixa a repetição sem conta pendente
select pg_temp.confere('cancela só a do ano que vem', pg_temp.como('gestora@t', format($q$update public.tab_lancamentos set status = 'cancelado', motivo_cancelamento = 'Isento neste ano' where id = %s$q$, pg_temp.conta(11, 2))), 'linhas=1');
select pg_temp.confere('nasce a seguinte', pg_temp.fala('gestora@t', 'select public.app_lancamento_series_completar(1)::text'), '1');
select pg_temp.confere('e só ela', pg_temp.fala('gestora@t', 'select public.app_lancamento_series_completar(1)::text') || ' ' || (select status from public.tab_lancamentos where id = pg_temp.conta(11, 3)), '0 pendente');

-- O dia que está na tela vale para as próximas, mesmo quando só esta conta tinha mudado antes
select pg_temp.confere('dia 10', pg_temp.criar('gestora@t', 20, pg_temp.d('{"vencimento":"2027-01-10"}')), pg_temp.serie(20)::text);
select pg_temp.confere('só a segunda vai para o dia 15', pg_temp.como('gestora@t', format($q$update public.tab_lancamentos set vencimento = '2027-02-15' where id = %s$q$, pg_temp.conta(20, 2))), 'linhas=1');
select pg_temp.confere('valor na primeira não mexe no dia das outras', pg_temp.alterar('gestora@t', pg_temp.conta(20, 1), '{"descricao":"Forno","valor":30,"vencimento":"2027-01-10"}') || ' ' || pg_temp.contas(20), '3 1:10/01/27:30.00:pendente 2:15/02/27:30.00:pendente 3:10/03/27:30.00:pendente');
select pg_temp.confere('a partir da segunda, dia 15', pg_temp.alterar('gestora@t', pg_temp.conta(20, 2), '{"descricao":"Forno","valor":31,"vencimento":"2027-02-15"}') || ' ' || pg_temp.contas(20), '2 1:10/01/27:30.00:pendente 2:15/02/27:31.00:pendente 3:15/03/27:31.00:pendente');

-- Conta adiada para outro mês não empurra as outras, e a data do lançamento só anda junto com o vencimento
select pg_temp.confere('dia 10, outra', pg_temp.criar('gestora@t', 22, pg_temp.d('{"vencimento":"2027-01-10"}')), pg_temp.serie(22)::text);
select pg_temp.confere('janeiro adiado para fevereiro', pg_temp.como('gestora@t', format($q$update public.tab_lancamentos set vencimento = '2027-02-05', data = '2026-12-20' where id = %s$q$, pg_temp.conta(22, 1))), 'linhas=1');
select pg_temp.confere('só o valor muda', pg_temp.alterar('gestora@t', pg_temp.conta(22, 1), '{"descricao":"Forno","valor":30,"vencimento":"2027-02-05"}') || ' ' || pg_temp.contas(22), '3 1:05/02/27:30.00:pendente 2:10/02/27:30.00:pendente 3:10/03/27:30.00:pendente');
select pg_temp.confere('data do lançamento mantida', (select data::text from public.tab_lancamentos where id = pg_temp.conta(22, 1)), '2026-12-20');
select pg_temp.confere('segunda e terceira no dia 15', pg_temp.como('gestora@t', format($q$update public.tab_lancamentos set vencimento = vencimento + 5 where id in (%s, %s)$q$, pg_temp.conta(22, 2), pg_temp.conta(22, 3))), 'linhas=2');
select pg_temp.confere('voltar ao dia combinado leva as próximas', pg_temp.alterar('gestora@t', pg_temp.conta(22, 2), '{"descricao":"Forno","valor":30,"vencimento":"2027-02-10"}') || ' ' || pg_temp.contas(22), '2 1:05/02/27:30.00:pendente 2:10/02/27:30.00:pendente 3:10/03/27:30.00:pendente');

select pg_temp.confere('três anuais', pg_temp.criar('gestora@t', 23, pg_temp.d('{"intervalo":"anual","vencimento":"2027-01-10"}')), pg_temp.serie(23)::text);
select pg_temp.confere('anual adiada para março', pg_temp.como('gestora@t', format($q$update public.tab_lancamentos set vencimento = '2027-03-10' where id = %s$q$, pg_temp.conta(23, 1))), 'linhas=1');
select pg_temp.confere('as dos outros anos ficam', pg_temp.alterar('gestora@t', pg_temp.conta(23, 1), '{"descricao":"Forno","valor":30,"vencimento":"2027-03-10"}') || ' ' || pg_temp.contas(23), '3 1:10/03/27:30.00:pendente 2:10/01/28:30.00:pendente 3:10/01/29:30.00:pendente');

-- Parcela a mais de cinco anos: o valor muda, a data distante só é recusada quando é nova
select pg_temp.confere('dez anuais', pg_temp.criar('gestora@t', 21, pg_temp.d('{"intervalo":"anual","parcelas":10}')), pg_temp.serie(21)::text);
select pg_temp.confere('valor da oitava', pg_temp.alterar('gestora@t', pg_temp.conta(21, 8), '{"descricao":"Forno","valor":12,"vencimento":"2034-01-31"}'), '3');
select pg_temp.confere('data nova distante', pg_temp.alterar('gestora@t', pg_temp.conta(21, 8), '{"descricao":"Forno","valor":12,"vencimento":"2035-01-31"}'), 'serie_vencimento_invalido');

-- Alterar e cancelar as próximas
select pg_temp.confere('reajuste a partir da segunda', (pg_temp.alterar('gestora@t', pg_temp.conta(10, 2), jsonb_build_object('descricao', 'Aluguel', 'valor', 2700, 'vencimento', (select vencimento from public.tab_lancamentos where id = pg_temp.conta(10, 2)))) :: int >= 1)::text, 'true');
select pg_temp.confere('primeira mantém, série nova usa o reajuste', (select l.valor || ' ' || s.valor from public.tab_lancamentos l join public.tab_lancamento_serie s on s.id = l.serie_id where l.id = pg_temp.conta(10, 1)), '2500.00 2700.00');
create function pg_temp.encerrar(p_id bigint, p_motivo text) returns text language sql as $$ select pg_temp.fala('gestora@t', format('select public.app_lancamento_serie_cancelar(%s, %L)::text', p_id, p_motivo)) $$;
select pg_temp.confere('cancelar sem motivo', pg_temp.encerrar(pg_temp.conta(10, 2), ' a  b '), 'lancamento_motivo_obrigatorio');
select pg_temp.confere('cancela a segunda em diante', (pg_temp.encerrar(pg_temp.conta(10, 2), 'Mudou de ponto')::int >= 1)::text, 'true');
select pg_temp.confere('a primeira continua', (select string_agg(distinct (parcela = 1) || ':' || status || ':' || coalesce(motivo_cancelamento, '') || ':' || coalesce(cancelado_por::text, ''), ' ' order by (parcela = 1) || ':' || status || ':' || coalesce(motivo_cancelamento, '') || ':' || coalesce(cancelado_por::text, '')) from public.tab_lancamentos where serie_id = pg_temp.serie(10)), 'false:cancelado:Mudou de ponto:1 true:pendente::');
update public.tab_lancamento_serie set ancora = ancora - 200 where chave = lpad('10', 32, '0')::uuid;
select pg_temp.confere('encerrada não volta a criar', pg_temp.fala('gestora@t', 'select public.app_lancamento_series_completar(1)::text'), '0');
select pg_temp.confere('lançamento comum não tem série', pg_temp.alterar('gestora@t', 201, '{"descricao":"x","valor":1,"vencimento":"2027-01-01"}'), 'serie_nao_encontrada');
select pg_temp.confere('tabela fechada', pg_temp.fala('gestora@t', 'select count(*)::text from public.tab_lancamento_serie'), 'permission denied for table tab_lancamento_serie');
\echo 'TUDO OK 399'
