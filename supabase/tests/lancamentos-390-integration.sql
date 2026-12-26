-- Teste da 390 em Postgres local descartável (nunca em HML/PROD).
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/lancamentos-390-integration.sql
-- Usa as migrations reais 045, 053, 063, 369 e 379 e as funções de acesso reais da 350 e da 360.
\set ON_ERROR_STOP on
set client_min_messages = warning;
set lc_messages = 'C';
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if;
end $$;

create schema auth;
grant usage on schema auth to anon, authenticated;
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function public.app_caller_email() returns text language sql stable as $$ select lower(trim(coalesce(auth.jwt() ->> 'email', ''))) $$;
create table public.tab_lojas (id bigint primary key, nome text);
create table public.tab_usuarios (id bigint primary key, nome text, email text, loja_id bigint, ativo boolean, super_admin boolean, perfil text, ids_acesso text[]);
create table public.tab_caixas (id bigint primary key, loja_id bigint, status text);
create table public.tab_caixa_mov (id bigint generated always as identity primary key, loja_id bigint, caixa_id bigint, tipo text, valor numeric, usuario_id bigint);
\i supabase/migrations/045_auditoria.sql
\i supabase/migrations/053_auditoria_gerencial.sql
\i supabase/migrations/063_financeiro_lancamentos.sql
alter table public.tab_lancamentos add column documento_fiscal_id uuid, add column empresa_convenio_id bigint,
  add column fechamento_convenio_id bigint, add column pagamento_id bigint, add column cliente_id bigint, add column nota_individual_id uuid;
alter table public.tab_lancamentos add constraint fk_lancamentos_loja foreign key (loja_id) references public.tab_lojas(id) on delete set null;
alter table public.tab_auditoria add constraint fk_auditoria_loja foreign key (loja_id) references public.tab_lojas(id) on delete set null;

-- Cópia das funções de acesso das migrations 350 e 360 (sem o resto delas).
create or replace function public.app_is_super()
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_claim boolean;
  v_email text;
  v_db    boolean;
  v_ativo boolean;
begin
  begin
    v_claim := (coalesce(auth.jwt(), nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'super_admin')::boolean;
  exception when others then
    v_claim := null;
  end;

  v_email := public.app_caller_email();
  if v_email is null or v_email = '' then
    return coalesce(v_claim, false);
  end if;

  select u.ativo, u.super_admin into v_ativo, v_db
    from public.tab_usuarios u
   where lower(trim(u.email)) = v_email
   limit 1;

  if v_ativo is false then
    return false;
  end if;

  return coalesce(v_claim, false) or coalesce(v_db, false);
end;
$$;
create or replace function public.app_loja_id()
returns bigint
language plpgsql stable security definer set search_path = public as $$
declare
  v_claim bigint;
  v_email text;
  v_db    bigint;
  v_ativo boolean;
begin
  begin
    v_claim := nullif(coalesce(auth.jwt(), nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'loja_id', '')::bigint;
  exception when others then
    v_claim := null;
  end;

  v_email := public.app_caller_email();
  if v_email is not null and v_email <> '' then
    select u.ativo, u.loja_id into v_ativo, v_db
      from public.tab_usuarios u
     where lower(trim(u.email)) = v_email
     limit 1;
    if v_ativo is false then
      return null;
    end if;
  end if;

  return coalesce(v_claim, v_db);
end;
$$;
create or replace function public.app_usuario_id()
returns bigint
language plpgsql stable security definer set search_path = public as $$
declare
  v_email text := public.app_caller_email();
  v_id    bigint;
begin
  if v_email is null or v_email = '' then
    return null;
  end if;
  select u.id into v_id
    from public.tab_usuarios u
   where lower(trim(u.email)) = v_email
     and u.ativo is not false
   limit 1;
  return v_id;
end;
$$;
create or replace function public.app_caixa_pode_gerir(p_loja_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_is_super(), false) or exists (
    select 1 from public.tab_usuarios u
     where lower(trim(u.email)) = lower(trim(coalesce(public.app_caller_email(), '')))
       and coalesce(u.ativo, false)
       and u.loja_id is not distinct from p_loja_id
       and (lower(coalesce(u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
            or 'admin' = any(coalesce(u.ids_acesso, '{}'::text[]))));
$$;

drop policy lancamentos_all on public.tab_lancamentos;
create policy rls_loja_tab_lancamentos on public.tab_lancamentos for all
  using (((select public.app_is_super()) or (loja_id = (select public.app_loja_id()))))
  with check (((select public.app_is_super()) or (loja_id = (select public.app_loja_id()))));
grant select, insert, update, delete on public.tab_lancamentos to anon, authenticated;
grant usage on sequence public.tab_lancamentos_id_seq to authenticated;
drop policy tab_auditoria_all on public.tab_auditoria;
create policy rls_loja_tab_auditoria on public.tab_auditoria for all
  using (((select public.app_is_super()) or (loja_id = (select public.app_loja_id()))))
  with check (((select public.app_is_super()) or (loja_id = (select public.app_loja_id()))));
grant select, insert on public.tab_auditoria to authenticated;
\i supabase/migrations/369_convenio_titulo_somente_consulta.sql
\i supabase/migrations/379_caixa_so_quem_opera_e_fechado_imutavel.sql

insert into public.tab_lojas values (1, 'Loja 1'), (2, 'Loja 2'), (3, 'Loja 3');
insert into public.tab_usuarios values
  (1, 'Ana', 'gestora@t', 1, true, false, 'Gestor', '{admin,cashier}'),
  (2, 'Beto', 'garcom@t', 1, true, false, 'Garçom', '{op_managed,op_pedidos}'),
  (3, 'Caio', 'caixa@t', 1, true, false, 'Caixa', '{cashier}'),
  (4, 'Duda', 'outra@t', 2, true, false, 'Gestor', '{admin}'),
  (5, 'Edu', 'inativo@t', 1, false, false, 'Gestor', '{admin}'),
  (6, 'Marco', 'super@t', null, true, true, 'Admin Geral', '{admin}'),
  (7, 'Gil', 'gerente@t', 1, true, false, 'Gerente', '{op_managed,op_pedidos}'),
  (8, 'Helo', 'antiga@t', 1, true, false, 'Gestor', '{}'),
  (9, 'Ivo', 'painel@t', 1, true, false, 'Financeiro', '{admin}');

-- Dados de antes da 390.
insert into public.tab_lancamentos (id, loja_id, descricao, tipo, valor, status, documento_fiscal_id, empresa_convenio_id) overriding system value values
  (101, 1, 'Aluguel', 'despesa', 1000, 'pago', null, null),
  (102, 1, 'Energia', 'despesa', 300, 'pendente', null, null),
  (103, 1, 'Venda NFC-e', 'receita', 50, 'pago', gen_random_uuid(), null),
  (104, 1, 'Venda em convênio', 'receita', 80, 'pendente', null, 7),
  (105, 2, 'Aluguel da loja 2', 'despesa', 900, 'pago', null, null),
  (106, 1, 'Antigo cancelado', 'despesa', 10, 'cancelado', null, null),
  (107, 1, 'Antigo com valor zero', 'despesa', 0, 'pendente', null, null),
  (108, 3, 'Da loja 3', 'despesa', 5, 'pendente', null, null);

create function pg_temp.como(quem text, comando text) returns text language plpgsql as $$
declare n int;
begin
  perform set_config('request.jwt.claims', case when quem = '' then '' else jsonb_build_object('email', quem, 'role', 'authenticated')::text end, true);
  if quem = '' then set local role anon; else set local role authenticated; end if;
  begin
    execute comando; get diagnostics n = row_count;
  exception when others then
    reset role; perform set_config('request.jwt.claims', '', true); return sqlerrm;
  end;
  reset role; perform set_config('request.jwt.claims', '', true); return 'linhas=' || n;
end $$;
create function pg_temp.confere(nome text, obtido text, esperado text) returns void language plpgsql as $$
begin
  if obtido is null or obtido not like esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  raise notice 'ok %', nome;
end $$;
set client_min_messages = notice;

-- A falha existe antes da 390 (desfeito em seguida).
begin;
select pg_temp.confere('ANTES: garçom apaga conta paga', pg_temp.como('garcom@t', 'delete from public.tab_lancamentos where id = 101'), 'linhas=1');
rollback;

set client_min_messages = warning;
\i supabase/migrations/390_lancamentos_protegidos.sql
\i supabase/migrations/390_lancamentos_protegidos.sql
set client_min_messages = notice;

-- Acesso
select pg_temp.confere('garçom não lê', pg_temp.como('garcom@t', 'select * from public.tab_lancamentos'), 'linhas=0');
select pg_temp.confere('garçom não inclui', pg_temp.como('garcom@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor) values (1, 'x', 1)$q$), '%row-level security%');
select pg_temp.confere('garçom não altera', pg_temp.como('garcom@t', $q$update public.tab_lancamentos set valor = 1 where id = 101$q$), 'linhas=0');
select pg_temp.confere('garçom não apaga', pg_temp.como('garcom@t', 'delete from public.tab_lancamentos where id = 101'), 'permission denied%');
select pg_temp.confere('caixa lê só convênio', pg_temp.como('caixa@t', 'select * from public.tab_lancamentos'), 'linhas=1');
select pg_temp.confere('caixa lê o título', pg_temp.como('caixa@t', 'select * from public.tab_lancamentos where empresa_convenio_id = 7'), 'linhas=1');
select pg_temp.confere('caixa não altera', pg_temp.como('caixa@t', $q$update public.tab_lancamentos set valor = 1 where id = 102$q$), 'linhas=0');
select pg_temp.confere('gerente sem o painel não lê', pg_temp.como('gerente@t', 'select * from public.tab_lancamentos where empresa_convenio_id is null'), 'linhas=0');
select pg_temp.confere('gerente sem o painel não inclui', pg_temp.como('gerente@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor) values (1, 'x', 1)$q$), '%row-level security%');
select pg_temp.confere('gestora de cadastro antigo, sem lista de acessos, lê', pg_temp.como('antiga@t', 'select * from public.tab_lancamentos'), 'linhas=6');
select pg_temp.confere('outro cargo com o painel lê', pg_temp.como('painel@t', 'select * from public.tab_lancamentos'), 'linhas=6');
select pg_temp.confere('inativo não lê', pg_temp.como('inativo@t', 'select * from public.tab_lancamentos'), 'linhas=0');
select pg_temp.confere('visitante não lê', pg_temp.como('', 'select * from public.tab_lancamentos'), 'permission denied%');
select pg_temp.confere('gestora lê a própria loja', pg_temp.como('gestora@t', 'select * from public.tab_lancamentos'), 'linhas=6');
select pg_temp.confere('administrador geral lê tudo', pg_temp.como('super@t', 'select * from public.tab_lancamentos'), 'linhas=8');
-- Isolamento
select pg_temp.confere('outra loja não lê', pg_temp.como('outra@t', 'select * from public.tab_lancamentos where loja_id = 1'), 'linhas=0');
select pg_temp.confere('outra loja não altera', pg_temp.como('outra@t', $q$update public.tab_lancamentos set valor = 1 where id = 101$q$), 'linhas=0');
select pg_temp.confere('outra loja não inclui na loja 1', pg_temp.como('outra@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor) values (1, 'x', 1)$q$), '%row-level security%');
select pg_temp.confere('não muda de loja', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set loja_id = 2 where id = 102$q$), 'lancamento_vinculo_reservado');
-- Inclusão
select pg_temp.confere('gestora inclui', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor) values (1, 'Internet', 120.5)$q$), 'linhas=1');
select pg_temp.confere('administrador geral inclui', pg_temp.como('super@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor) values (2, 'Água', 40)$q$), 'linhas=1');
select pg_temp.confere('valor zero', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor) values (1, 'x', 0)$q$), 'lancamento_valor_invalido');
select pg_temp.confere('valor negativo', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor) values (1, 'x', -5)$q$), 'lancamento_valor_invalido');
select pg_temp.confere('NaN', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor) values (1, 'x', 'NaN')$q$), 'lancamento_valor_invalido');
select pg_temp.confere('nasce cancelado', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor, status) values (1, 'x', 5, 'cancelado')$q$), 'lancamento_novo_cancelado');
select pg_temp.confere('finge ser convênio', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor, empresa_convenio_id) values (1, 'x', 5, 7)$q$), 'lancamento_vinculo_reservado');
-- Alteração
select pg_temp.confere('baixa', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pago' where id = 102$q$), 'linhas=1');
select pg_temp.confere('conta paga não muda sem motivo', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set valor = 310 where id = 102$q$), 'lancamento_motivo_da_alteracao');
select pg_temp.confere('nem com motivo só de espaços', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set valor = 310, motivo_alteracao = E'  \u00a0\n\t  ' where id = 102$q$), 'lancamento_motivo_da_alteracao');
select pg_temp.confere('nem volta para pendente', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pendente' where id = 102$q$), 'lancamento_motivo_da_alteracao');
select pg_temp.confere('altera conta paga com motivo', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set valor = 310, motivo_alteracao = ' Multa por atraso ' where id = 102$q$), 'linhas=1');
select pg_temp.confere('o motivo não fica na conta', (select coalesce(motivo_alteracao, 'vazio') from public.tab_lancamentos where id = 102), 'vazio');
select pg_temp.confere('conta pendente muda sem motivo', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set categoria = 'Outros' where id = 107$q$), 'linhas=1');
select pg_temp.confere('salvar sem mudança', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set valor = 310, atualizado_em = now() where id = 102$q$), 'linhas=1');
select pg_temp.confere('zera valor', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set valor = 0 where id = 102$q$), 'lancamento_valor_invalido');
select pg_temp.confere('antigo com valor zero ainda aceita outra mudança', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set descricao = 'Corrigido' where id = 107$q$), 'linhas=1');
select pg_temp.confere('nota fiscal não muda', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set valor = 1 where id = 103$q$), 'lancamento_da_nota_fiscal');
select pg_temp.confere('convênio não muda', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pago' where id = 104$q$), '%convenio_titulo_protegido%');
-- Cancelamento
select pg_temp.confere('gestora não apaga', pg_temp.como('gestora@t', 'delete from public.tab_lancamentos where id = 101'), 'permission denied%');
select pg_temp.confere('cancelar sem motivo', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'cancelado' where id = 101$q$), 'lancamento_motivo_obrigatorio');
select pg_temp.confere('motivo em branco', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'cancelado', motivo_cancelamento = '         ' where id = 101$q$), 'lancamento_motivo_obrigatorio');
select pg_temp.confere('cancela com motivo', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'cancelado', motivo_cancelamento = ' Lançado em dobro ', valor = 1, cancelado_por = 99 where id = 101$q$), 'linhas=1');
select pg_temp.confere('cancelar não mexe no valor e guarda quem foi',
  (select concat_ws('|', status, valor, motivo_cancelamento, cancelado_por, cancelado_em is not null) from public.tab_lancamentos where id = 101), 'cancelado|1000.00|Lançado em dobro|1|t');
select pg_temp.confere('cancelado não volta', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pago' where id = 101$q$), 'lancamento_ja_cancelado');
select pg_temp.confere('cancelado antigo não muda', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set valor = 11 where id = 106$q$), 'lancamento_ja_cancelado');

-- Auditoria
select pg_temp.confere('auditoria da conta 102',
  (select string_agg(concat_ws(':', acao, nivel_risco, usuario_nome, dados_anteriores::text, dados_novos::text), ' > ' order by id) from public.tab_auditoria where entidade = 'lancamento' and entidade_id = 102),
  'baixar:medio:Ana:{"status": "pendente"}:{"status": "pago"} > editar:alto:Ana:{"valor": 300.00}:{"valor": 310.00}');
select pg_temp.confere('auditoria guarda o motivo da alteração, só nela',
  (select string_agg(coalesce(dados ->> 'motivo', '-'), ' > ' order by id) from public.tab_auditoria where entidade = 'lancamento' and entidade_id = 102), '- > Multa por atraso');
begin;
select set_config('request.jwt.claims', '{"email":"gestora@t"}', true);
set local role authenticated;
insert into public.tab_lancamentos (loja_id, descricao, valor, status) values (1, 'lote-a', 1, 'pago'), (1, 'lote-b', 1, 'pago'), (1, 'lote-c', 1, 'pendente');
update public.tab_lancamentos set valor = 2, motivo_alteracao = 'Correção do ' || descricao where descricao like 'lote-%';
reset role;
select pg_temp.confere('várias contas de uma vez guardam cada motivo', (select string_agg(coalesce(dados ->> 'motivo', '-'), ',' order by entidade_id) from public.tab_auditoria where dados ->> 'descricao' like 'lote-%' and acao = 'editar'), 'Correção do lote-a,Correção do lote-b,-');
rollback;
select pg_temp.confere('auditoria do cancelamento',
  (select concat_ws('|', acao, nivel_risco, usuario_id, loja_id, dados ->> 'motivo') from public.tab_auditoria where entidade = 'lancamento' and entidade_id = 101), 'cancelar|alto|1|1|Lançado em dobro');
select pg_temp.confere('auditoria das inclusões', (select count(*)::text from public.tab_auditoria where entidade = 'lancamento' and acao = 'criar'), '2');

-- Quem lê e quem grava a auditoria de lançamento
select pg_temp.confere('garçom não lê lançamento pela auditoria', pg_temp.como('garcom@t', $q$select * from public.tab_auditoria where entidade = 'lancamento'$q$), 'linhas=0');
select pg_temp.confere('caixa não lê lançamento pela auditoria', pg_temp.como('caixa@t', $q$select * from public.tab_auditoria where entidade = 'lancamento'$q$), 'linhas=0');
select pg_temp.confere('outra loja não lê a auditoria', pg_temp.como('outra@t', $q$select * from public.tab_auditoria where loja_id = 1$q$), 'linhas=0');
select pg_temp.confere('gestora lê a auditoria de lançamento', pg_temp.como('gestora@t', $q$select * from public.tab_auditoria where entidade = 'lancamento' and entidade_id = 101$q$), 'linhas=1');
select pg_temp.confere('ninguém forja o registro', pg_temp.como('gestora@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade) values (1, 'cancelar', 'lancamento')$q$), '%row-level security%');
select pg_temp.confere('nem com outra grafia', pg_temp.como('garcom@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade) values (1, 'cancelar', ' Lancamento ')$q$), '%row-level security%');
select pg_temp.confere('nem com acento', pg_temp.como('garcom@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade) values (1, 'cancelar', 'Lançamento')$q$), '%row-level security%');
select pg_temp.confere('nem com acento separado e invisível', pg_temp.como('garcom@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade) values (1, 'cancelar', E'LANC\u0327AMEN\u200bTO')$q$), '%row-level security%');
select pg_temp.confere('nem com letra de outro alfabeto', pg_temp.como('garcom@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade) values (1, 'cancelar', E'L\u0430nçamento')$q$), '%row-level security%');
select pg_temp.confere('nem na origem', pg_temp.como('garcom@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade, origem) values (1, 'x', 'caixa', E's\u0435rvidor')$q$), '%row-level security%');
select pg_temp.confere('nome parecido e legítimo passa', pg_temp.como('gestora@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade) values (1, 'x', 'plano pagamento')$q$), 'linhas=1');
delete from public.tab_auditoria where entidade = 'plano pagamento';
select pg_temp.confere('nem se passando pelo servidor', pg_temp.como('garcom@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade, origem) values (1, 'sangria_caixa', 'caixa', 'Servidor')$q$), '%row-level security%');
select pg_temp.confere('o resto da auditoria segue', pg_temp.como('garcom@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade) values (1, 'login', 'usuario')$q$), 'linhas=1');
select pg_temp.confere('e o garçom lê o que não é lançamento', pg_temp.como('garcom@t', 'select * from public.tab_auditoria'), 'linhas=1');
-- Detalhes
select pg_temp.confere('motivo só com espaços especiais', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'cancelado', motivo_cancelamento = E'\n\n\u00a0\u200b\u2003\u3000\t' where id = 107$q$), 'lancamento_motivo_obrigatorio');
select pg_temp.confere('não vincula nota pela API', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor, cliente_id) values (1, 'x', 5, 9)$q$), 'lancamento_vinculo_reservado');
select pg_temp.confere('nem ao alterar', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set nota_individual_id = gen_random_uuid() where id = 107$q$), 'lancamento_vinculo_reservado');
select pg_temp.confere('data de criação é a do banco', pg_temp.como('gestora@t', $q$insert into public.tab_lancamentos (loja_id, descricao, valor, criado_em) values (1, 'baixa-com-troca', 100, '1999-01-01')$q$), 'linhas=1');
select pg_temp.confere('criado agora', (select (criado_em > now() - interval '1 hour')::text from public.tab_lancamentos where descricao = 'baixa-com-troca'), 'true');
select pg_temp.confere('baixa trocando o valor', pg_temp.como('gestora@t', $q$update public.tab_lancamentos set status = 'pago', valor = 1 where descricao = 'baixa-com-troca'$q$), 'linhas=1');
select pg_temp.confere('é de risco alto', (select a.nivel_risco from public.tab_auditoria a join public.tab_lancamentos l on l.id = a.entidade_id where l.descricao = 'baixa-com-troca' and a.acao = 'baixar'), 'alto');

-- Funções do servidor e manutenção
create function public.t_servidor() returns void language sql security definer as $$
  insert into public.tab_lancamentos (loja_id, descricao, tipo, valor, status, empresa_convenio_id) values (1, 'Venda em convênio', 'receita', 30, 'pendente', 7);
  update public.tab_lancamentos set status = 'pago' where id = 104;
  update public.tab_lancamentos set status = 'cancelado' where id = 103;
$$;
grant execute on function public.t_servidor() to authenticated;
select pg_temp.confere('convênio e nota seguem pelo servidor', pg_temp.como('caixa@t', 'select public.t_servidor()'), 'linhas=1');
select pg_temp.confere('e gravaram', (select string_agg(status, ',' order by id) from public.tab_lancamentos where id in (103, 104)), 'cancelado,pago');
select pg_temp.confere('sem auditoria repetida', (select count(*)::text from public.tab_auditoria where entidade_id in (103, 104)), '0');
delete from public.tab_lancamentos where id = 107;
select pg_temp.confere('exclusão pelo banco fica registrada', (select concat_ws('|', acao, nivel_risco, usuario_nome) from public.tab_auditoria where entidade_id = 107 and acao = 'excluir'), 'excluir|critico|Banco de dados');
delete from public.tab_lojas where id = 3;
select pg_temp.confere('excluir loja não trava', (select coalesce(loja_id::text, 'sem loja') from public.tab_lancamentos where id = 108), 'sem loja');
\echo TUDO OK
