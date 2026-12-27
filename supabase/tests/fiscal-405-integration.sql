-- Teste da migration 405 em um PostgreSQL LOCAL E VAZIO (com cofre de mentira).
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/fiscal-405-integration.sql   (a partir da raiz do projeto)
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text, name text unique, description text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null) returns uuid language sql as $$
  insert into vault.secrets (secret, name, description) values ($1, $2, $3) returning id $$;
create function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null, new_key_id uuid default null) returns void language sql as $$
  update vault.secrets set secret = $2 where id = $1 $$;
create table public.tab_lojas (id bigint primary key, documento text, ativo boolean default true);
create table public.loja_fiscal_emitente (loja_id bigint primary key, uf text);
create table public.fiscal_ibpt_tabela (uf text primary key);
create table public.tab_fiscal_ncm (id bigint primary key, loja_id bigint, codigo text);
create table public.loja_fiscal_regra (id bigint primary key, loja_id bigint, ncm_codigo text);
create table public.tab_produtos (id bigint primary key, loja_id bigint, ativo boolean, ncm_id bigint, fiscal jsonb, loja_fiscal_regra_id bigint);
create function public.app_fiscal_loja_servidor(p_loja_id bigint) returns jsonb language sql as $$
  select jsonb_build_object('ok', true, 'documento', l.documento, 'emitente', to_jsonb(e)) from public.tab_lojas l left join public.loja_fiscal_emitente e on e.loja_id = l.id where l.id = $1 $$;
create function public.app_fiscal_ibpt_uf_da_loja(p_loja_id bigint) returns text language sql as $$ select upper(trim(uf)) from public.loja_fiscal_emitente where loja_id = $1 $$;
create function public.app_fiscal_pode_configurar(p_loja_id bigint) returns boolean language sql as $$ select $1::text = current_setting('t.loja', true) $$;

insert into public.tab_lojas values (1, '11222333000181', true), (2, '11444777000161', true), (3, 'x', false);
insert into public.loja_fiscal_emitente values (1, 'SP'), (2, 'MG');
insert into public.tab_fiscal_ncm values (1, 1, '2202.10.00'), (2, 2, '2203.00.00');
insert into public.loja_fiscal_regra values (1, 1, '21069090');
insert into public.tab_produtos values (1, 1, true, 1, '{}', 1), (2, 1, true, null, '{"ncm":"1905.90.90"}', 1), (3, 1, false, null, '{"ncm":"16041411"}', null),
  (4, 1, true, 2, '{"ncm":"123"}', null), (5, 2, true, 2, null, null);

\i supabase/migrations/405_ibpt_por_estabelecimento.sql
\i supabase/migrations/405_ibpt_por_estabelecimento.sql

create function public.t_ok(p_nome text, p_ok boolean) returns void language plpgsql as $$ begin if p_ok is not true then raise exception 'FALHOU: %', p_nome; end if; raise notice 'ok: %', p_nome; end $$;
create function public.t_item(p_ncm text, p_versao text, p_ini integer, p_fim integer) returns jsonb language sql as $$
  select jsonb_build_object('ncm', p_ncm, 'nf', 13.45, 'imp', 20, 'est', 18, 'mun', 0, 'versao', p_versao, 'chave', 'K', 'fonte', 'IBPT', 'vigenciaInicio', current_date + p_ini, 'vigenciaFim', current_date + p_fim) $$;

select public.t_ok('NCM em uso: cadastro, ficha e regra; sem inativo, inválido nem de outra loja', public.app_fiscal_ibpt_ncms_em_uso(1) = array['19059090', '21069090', '22021000']);
select public.t_ok('sem token não atualiza', public.app_fiscal_ibpt_para_atualizar(1) ->> 'code' = 'SEM_TOKEN');
select public.t_ok('token curto é recusado', public.app_fiscal_ibpt_token_salvar(1, 'abc') ->> 'code' = 'TOKEN_INVALIDO');
select public.app_fiscal_ibpt_token_salvar(1, 'token-da-loja-1'), public.app_fiscal_ibpt_token_salvar(2, 'token-da-loja-2');
select public.t_ok('cada loja lê só o próprio token', public.app_fiscal_ibpt_para_atualizar(1) ->> 'token' = 'token-da-loja-1' and public.app_fiscal_ibpt_para_atualizar(2) ->> 'token' = 'token-da-loja-2');
select public.t_ok('lojas pendentes', public.app_fiscal_ibpt_lojas_pendentes(10) @> array[1, 2]::bigint[]);
select public.app_fiscal_ibpt_api_gravar(1, 'SP', jsonb_build_array(public.t_item('21069090', 'A', -5, 40), public.t_item('22021000', 'A', -5, 5)), null, array['19059090']);
select public.t_ok('volta a consultar só o que falta ou está perto de vencer', public.app_fiscal_ibpt_para_atualizar(1) -> 'ncms' = '["19059090","22021000"]');
select public.t_ok('forçar consulta todos', jsonb_array_length(public.app_fiscal_ibpt_para_atualizar(1, true) -> 'ncms') = 3);
select public.t_ok('atualizada hoje sai da fila', not (1 = any (public.app_fiscal_ibpt_lojas_pendentes(10))));
select public.t_ok('formato do emissor', (public.app_fiscal_ibpt_da_loja(1) -> 'ncm' -> '21069090' ->> 'nf')::numeric = 13.45 and public.app_fiscal_ibpt_da_loja(1) -> 'meta' ->> 'vigenciaFim' ~ '^\d{2}/\d{2}/\d{4}$');
select public.t_ok('uma loja não enxerga a alíquota da outra', public.app_fiscal_ibpt_da_loja(2) is null);
select public.app_fiscal_ibpt_api_gravar(1, 'SP', jsonb_build_array(public.t_item('21069090', 'FUTURA', 10, 90)));
select public.t_ok('versão que ainda não começou não derruba a atual', public.app_fiscal_ibpt_da_loja(1) -> 'meta' ->> 'versao' = 'A');
update public.loja_fiscal_ibpt_ncm set vigencia_fim = current_date - 1 where ncm = '22021000';
select public.t_ok('alíquota vencida não vai para a nota', not (public.app_fiscal_ibpt_da_loja(1) -> 'ncm' ? '22021000'));
select public.app_fiscal_ibpt_api_gravar(1, 'SP', '[]', 'INDISPONIVEL');
select public.t_ok('falha mantém as alíquotas e a data do último sucesso', public.app_fiscal_ibpt_da_loja(1) is not null and (select sucesso_em is not null and erro = 'INDISPONIVEL' from public.loja_fiscal_ibpt where loja_id = 1));
update public.loja_fiscal_ibpt set tentativa_em = now() - interval '51 minutes' where loja_id = 1;
select public.t_ok('API fora do ar tenta de novo na outra hora', (extract(hour from now() at time zone 'America/Sao_Paulo') < 1) or 1 = any (public.app_fiscal_ibpt_lojas_pendentes(10)));
set t.loja = '1';
select public.t_ok('resumo: contas certas e sem o token', r ->> 'emUso' = '3' and r -> 'faltando' = '["19059090","22021000"]' and r::text not like '%token-da-loja%') from public.app_fiscal_ibpt_api_resumo(1) r;
select public.t_ok('resumo de outra loja é negado', public.app_fiscal_ibpt_api_resumo(2) ->> 'code' = 'FORBIDDEN');
select public.t_ok('usuário logado não executa as funções do servidor nem lê as tabelas', not has_function_privilege('authenticated', 'public.app_fiscal_ibpt_para_atualizar(bigint, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.app_fiscal_ibpt_ncms_em_uso(bigint)', 'execute') and not has_table_privilege('authenticated', 'public.loja_fiscal_ibpt', 'select') and not has_function_privilege('anon', 'public.app_fiscal_ibpt_api_resumo(bigint)', 'execute'));
select public.app_fiscal_ibpt_token_salvar(1, 'token-novo-123');
select public.t_ok('trocar o token não deixa o antigo no cofre', (select count(*) = 2 and bool_and(secret <> 'token-da-loja-1') from vault.secrets));
select public.app_fiscal_ibpt_token_remover(1);
select public.t_ok('desconectar apaga token e alíquotas só da loja', (select count(*) from vault.secrets) = 1 and not exists (select 1 from public.loja_fiscal_ibpt_ncm where loja_id = 1) and exists (select 1 from public.loja_fiscal_ibpt where loja_id = 2));
select public.fiscal_disparar_ibpt();
