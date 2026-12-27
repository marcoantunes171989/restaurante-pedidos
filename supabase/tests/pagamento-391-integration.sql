-- Teste da 391 em Postgres local descartável (nunca em HML/PROD). Roda antes o teste da 390, que prepara a base.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/pagamento-391-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/lancamentos-390-integration.sql
set client_min_messages = warning;
alter table public.tab_lancamentos add column data_pagamento date;
create table public.tab_pagamentos (id bigint primary key, loja_id bigint, composicao jsonb, criado_em timestamptz default now());
create table public.tab_venda_estorno (pagamento_id bigint);
create function public.app_pp_quem_chama() returns public.tab_usuarios language plpgsql stable security definer set search_path = public as $$
declare v public.tab_usuarios%rowtype;
begin
  select * into v from public.tab_usuarios where email = public.app_caller_email() and ativo;
  if not found then raise exception 'not_authenticated'; end if;
  return v;
end $$;
-- No lugar da função da 291 (só para a conferência inicial da 391).
create function public.app_valores_cobrados(p_loja_id bigint default null) returns jsonb language plpgsql as $$ begin return '"taxaEntrega"'::jsonb; end $$;
insert into public.tab_lancamentos (id, loja_id, descricao, tipo, valor, status, data) overriding system value values
  (201, 1, 'Pago antes da 391', 'despesa', 100, 'pago', '2026-11-25'), (202, 1, 'Aluguel', 'despesa', 30, 'pendente', '2026-11-25'),
  (203, 1, 'Luz', 'despesa', 40, 'pendente', '2026-11-26');

\i supabase/migrations/391_data_do_pagamento_e_convenio_recebido.sql
\i supabase/migrations/391_data_do_pagamento_e_convenio_recebido.sql
set client_min_messages = notice;
create function pg_temp.hoje() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.dia(p bigint) returns text language sql as $$ select coalesce(data_pagamento::text, 'sem dia') from public.tab_lancamentos where id = p $$;

select pg_temp.confere('conta já paga não é alterada', pg_temp.dia(201), 'sem dia');
select pg_temp.confere('editar conta antiga', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set descricao = 'Pago antes', motivo_alteracao = 'Nome certo' where id = 201$q$), 'linhas=1');
select pg_temp.confere('e ela continua sem dia', pg_temp.dia(201), 'sem dia');
select pg_temp.confere('informar o dia da conta antiga', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set data_pagamento = '2026-11-28', motivo_alteracao = 'Dia do recibo' where id = 201$q$), 'linhas=1');
select pg_temp.confere('dia da conta antiga gravado', pg_temp.dia(201), '2026-11-28');
select pg_temp.confere('dia já gravado não some', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set data_pagamento = null where id = 201$q$), 'linhas=1');
select pg_temp.confere('continua 28/11', pg_temp.dia(201), '2026-11-28');
select pg_temp.confere('baixa com dia', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pago', data_pagamento = '2026-12-05' where id = 202$q$), 'linhas=1');
select pg_temp.confere('dia da baixa', pg_temp.dia(202), '2026-12-05');
select pg_temp.confere('baixa pelo app antigo vale hoje', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pago' where id = 203$q$), 'linhas=1');
select pg_temp.confere('hoje', pg_temp.dia(203), pg_temp.hoje()::text);
select pg_temp.confere('trocar o dia pago exige motivo', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set data_pagamento = '2026-12-01' where id = 203$q$), 'lancamento_motivo_da_alteracao');
select pg_temp.confere('dia futuro', pg_temp.como('gestora@t', format($q$update public.tab_lancamentos set data_pagamento = %L where id = 203$q$, pg_temp.hoje() + 1)), 'lancamento_pagamento_futuro');
select pg_temp.confere('incluir pago no futuro', pg_temp.como('gestora@t', format($q$insert into public.tab_lancamentos (loja_id, descricao, valor, status, data_pagamento) values (1, 'x', 5, 'pago', %L)$q$, pg_temp.hoje() + 1)), 'lancamento_pagamento_futuro');
select pg_temp.confere('voltar para pendente', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pendente', motivo_alteracao = 'Baixa errada' where id = 203$q$), 'linhas=1');
select pg_temp.confere('apaga o dia', pg_temp.dia(203), 'sem dia');
select pg_temp.confere('incluir pendente com dia', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor, data_pagamento) values (1, 'pendente-391', 5, '2026-12-01')$q$), 'linhas=1');
select pg_temp.confere('pendente nasce sem dia', (select coalesce(data_pagamento::text, 'sem dia') from public.tab_lancamentos where descricao = 'pendente-391'), 'sem dia');
select pg_temp.confere('cancelar conta paga', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'cancelado', motivo_cancelamento = 'Em dobro' where id = 202$q$), 'linhas=1');
select pg_temp.confere('cancelar guarda o dia', pg_temp.dia(202), '2026-12-05');
select pg_temp.confere('regras da 390 seguem', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pago' where id = 202$q$), 'lancamento_ja_cancelado');
select pg_temp.confere('garçom segue sem alterar', pg_temp.como('garcom@t', $q$update public.tab_lancamentos set status = 'pago' where id = 203$q$), 'linhas=0');
select pg_temp.confere('a baixa aparece na auditoria com o dia',
  (select dados_novos::text from public.tab_auditoria where entidade_id = 202 and acao = 'baixar'), '{"status": "pago", "data_pagamento": "2026-12-05"}');

select pg_temp.confere('ano digitado pela metade', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pago', data_pagamento = '0202-12-05' where id = 203$q$), 'lancamento_pagamento_antigo');
select pg_temp.confere('incluir paga com ano errado', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor, status, data_pagamento) values (1, 'x', 5, 'pago', '0202-12-05')$q$), 'lancamento_pagamento_antigo');

-- Título de convênio, pelas funções reais da tela Convênio (341) e do aviso de boleto pago (259)
create table public.tab_fechamento_convenio (id bigint primary key, loja_id bigint, status text, pago_em timestamptz, boleto_status text);
create function public.app_pode_receber_pagamento(bigint) returns boolean language sql as $$ select true $$;
create function public.app_pp_gestor_da_loja(bigint) returns boolean language sql as $$ select true $$;
create or replace function public.app_convenio_dar_baixa(p_fechamento_id bigint, p_data_baixa date default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_data date := coalesce(p_data_baixa, current_date);
  v_loja bigint;
begin
  select loja_id into v_loja from public.tab_fechamento_convenio where id = p_fechamento_id;
  if not found then raise exception 'fechamento_invalido'; end if;
  if not (coalesce(public.app_pode_receber_pagamento(v_loja), false)
          or coalesce(public.app_pp_gestor_da_loja(v_loja), false)) then
    raise exception 'forbidden';
  end if;

  update public.tab_fechamento_convenio
     set status = 'pago', pago_em = v_data::timestamptz
   where id = p_fechamento_id and status = 'faturado';
  if not found then raise exception 'fechamento_invalido'; end if;

  update public.tab_lancamentos
     set status = 'pago', data_pagamento = v_data, atualizado_em = now()
   where fechamento_convenio_id = p_fechamento_id;
end;
$$;
create or replace function public.app_convenio_boleto_confirmar_pagamento(p_fechamento_id bigint)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.tab_fechamento_convenio
     set status = 'pago', pago_em = now(), boleto_status = 'pago'
   where id = p_fechamento_id and status = 'faturado';
  if not found then raise exception 'fechamento_invalido'; end if;

  update public.tab_lancamentos
     set status = 'pago', atualizado_em = now()
   where fechamento_convenio_id = p_fechamento_id;
end;
$$;
insert into public.tab_fechamento_convenio values (1, 1, 'faturado', null, 'emitido'), (2, 1, 'faturado', null, null), (3, 1, 'faturado', null, null), (4, 1, 'faturado', null, null);
insert into public.tab_lancamentos (id, loja_id, descricao, tipo, valor, status, data, empresa_convenio_id, fechamento_convenio_id) overriding system value
  select 300 + n, 1, 'título', 'receita', 80, 'pendente', '2026-11-10', 7, n from generate_series(1, 4) n;
select public.app_convenio_boleto_confirmar_pagamento(1);
select pg_temp.confere('boleto pago guarda o dia', pg_temp.dia(301), pg_temp.hoje()::text);
select public.app_convenio_dar_baixa(2, '2026-12-15');
select pg_temp.confere('baixa do lote guarda o dia informado', pg_temp.dia(302), '2026-12-15');
select public.app_convenio_dar_baixa(3, null);
select pg_temp.confere('baixa sem dia vale hoje em São Paulo', pg_temp.dia(303), pg_temp.hoje()::text);
create function pg_temp.baixa_em(d date) returns text language plpgsql as $$
begin perform public.app_convenio_dar_baixa(4, d); return 'aceitou'; exception when others then return sqlerrm; end $$;
select pg_temp.confere('baixa de lote no futuro', pg_temp.baixa_em(pg_temp.hoje() + 30), 'lancamento_pagamento_futuro');
select pg_temp.confere('baixa de lote com ano errado', pg_temp.baixa_em('0202-12-05'), 'lancamento_pagamento_antigo');
select pg_temp.confere('e o lote continua faturado', (select status from public.tab_fechamento_convenio where id = 4), 'faturado');

-- Quanto da venda foi em convênio
insert into public.tab_pagamentos (id, loja_id, composicao) values
  (1, 1, '{"pedidos":["A"],"taxaServico":0,"total":100}'), (2, 1, '{"pedidos":["B"],"taxaServico":0,"total":50}'),
  (3, 1, '{"pedidos":["C"],"taxaServico":0,"total":70}'), (4, 2, '{"pedidos":["D"],"taxaServico":0,"total":60}');
insert into public.tab_venda_estorno values (3);
insert into public.tab_lancamentos (loja_id, descricao, tipo, valor, status, empresa_convenio_id, pagamento_id) values
  (1, 'conv', 'receita', 80, 'pendente', 7, 1), (1, 'conv cancelado', 'receita', 50, 'cancelado', 7, 2), (2, 'conv l2', 'receita', 60, 'pago', 8, 4);
create function pg_temp.convenios(quem text, loja text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('email', quem)::text, true);
  begin
    execute format('select string_agg((e -> ''pedidos'' ->> 0) || ''='' || (e ->> ''convenio''), '','' order by e -> ''pedidos'' ->> 0) from jsonb_array_elements(public.app_valores_cobrados(%s)) e', loja) into v;
  exception when others then v := sqlerrm; end;
  perform set_config('request.jwt.claims', '', true); return v;
end $$;
select pg_temp.confere('parte em convênio; cancelado não conta; estornada fora', pg_temp.convenios('gestora@t', '1'), 'A=80.00,B=0');
select pg_temp.confere('outra loja recusada', pg_temp.convenios('gestora@t', '2'), 'forbidden');
select pg_temp.confere('garçom recusado', pg_temp.convenios('garcom@t', '1'), 'forbidden');
select pg_temp.confere('administrador geral vê todas', pg_temp.convenios('super@t', 'null'), 'A=80.00,B=0,D=60.00');
\echo TUDO OK 391
