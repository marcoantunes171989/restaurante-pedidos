-- Teste da migration 413 em um PostgreSQL LOCAL E VAZIO: provas da 405, 406 e 410 e, depois, a tabela do estado sem token.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/fiscal-413-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/fiscal-410-integration.sql
alter table public.fiscal_ibpt_tabela add column if not exists versao text, add column if not exists dados jsonb;
\i supabase/migrations/413_ibpt_automatico_sem_token.sql
\i supabase/migrations/413_ibpt_automatico_sem_token.sql

create function public.t_tab(p_nf numeric, p_qtd integer default 9500) returns jsonb language sql as $$
  select jsonb_object_agg(c, jsonb_build_object('nf', p_nf, 'imp', 20, 'est', 18, 'mun', 0)) from (select (10000000 + g)::text c from generate_series(1, p_qtd) g union select unnest(array['21069090', '22021000', '19059090'])) x $$;
create function public.t_meta(p_versao text, p_ini integer, p_fim integer) returns jsonb language sql as $$
  select jsonb_build_object('versao', p_versao, 'fonte', 'IBPT', 'vigenciaInicio', current_date + p_ini, 'vigenciaFim', current_date + p_fim) $$;
create function public.t_code(p_ncm jsonb, p_meta jsonb) returns text language sql as $$ select coalesce(public.app_fiscal_ibpt_auto_gravar('SP', p_meta, p_ncm) ->> 'code', 'OK') $$;

insert into public.tab_lojas values (5, '11222333000343', true), (6, '11222333000424', true);
insert into public.loja_fiscal_emitente values (5, 'SP'), (6, 'SP');
insert into public.tab_fiscal_ncm values (5, 5, '21069090');
insert into public.tab_produtos values (50, 5, true, 5, null, null);
insert into public.loja_fiscal_ibpt (loja_id, integrar) values (6, false);
set t.loja = '5';

select public.t_ok('loja nova, sem marcar nada: o estado dela entra na fila', 'SP' = any (public.app_fiscal_ibpt_auto_pendentes()));
select public.t_ok('poucos NCM é recusado', public.t_code(public.t_tab(13, 100), public.t_meta('26.2.D', -30, 30)) = 'POUCOS_NCM');
select public.t_ok('alíquota fora de 0 a 100 é recusada', public.t_code(public.t_tab(130), public.t_meta('26.2.D', -30, 30)) = 'ALIQUOTA_INVALIDA');
select public.t_ok('formato estranho é recusado', public.t_code(public.t_tab(13), public.t_meta('nova', -30, 30)) = 'FORMATO_INVALIDO');
select public.t_ok('nada recusado vai para a nota', public.app_fiscal_ibpt_auto_da_loja(5, array['21069090']) is null);
insert into public.fiscal_ibpt_tabela (uf, versao, dados) values ('SP', '26.2.D', '{"21069090": {"nf": 99, "imp": 20, "est": 18, "mun": 0}}') on conflict (uf) do update set versao = excluded.versao, dados = excluded.dados;
select public.t_ok('mesma versão com valor diferente da oficial importada é recusada', public.t_code(public.t_tab(13), public.t_meta('26.2.D', -30, 30)) = 'DIFERENTE_DA_OFICIAL');
update public.fiscal_ibpt_tabela set dados = '{"21069090": {"nf": 13.00, "imp": 20, "est": 18.0, "mun": 0}}' where uf = 'SP';
select public.t_ok('igual à oficial é aceita', public.t_code(public.t_tab(13), public.t_meta('26.2.D', -30, 30)) = 'OK');
select public.t_ok('loja em Sim: a nota recebe só os NCM da venda', r -> 'ncm' = '{"21069090": {"nf": 13, "imp": 20, "est": 18, "mun": 0}}' and r -> 'meta' ->> 'versao' = '26.2.D') from public.app_fiscal_ibpt_auto_da_loja(5, array['21069090', '99999999']) r;
select public.t_ok('loja em Não: a nota não usa', public.app_fiscal_ibpt_auto_da_loja(6, array['21069090']) is null);
select public.t_ok('conferido hoje sai da fila', not ('SP' = any (public.app_fiscal_ibpt_auto_pendentes())));
select public.t_ok('resumo da tela', r ->> 'integrar' = 'true' and r -> 'automatica' ->> 'versao' = '26.2.D' and r -> 'automatica' ->> 'vencida' = 'false' and r -> 'automatica' ->> 'emUso' = '1' and r -> 'automatica' -> 'faltando' = '[]') from public.app_fiscal_ibpt_api_resumo(5) r;
select public.t_ok('versão mais antiga não substitui', public.t_code(public.t_tab(12), public.t_meta('26.2.C', -60, 10)) = 'VIGENCIA_ANTERIOR');
select public.app_fiscal_ibpt_auto_gravar('SP', '{}', '{}', 'INDISPONIVEL');
select public.t_ok('falha mantém a tabela', public.app_fiscal_ibpt_auto_da_loja(5, array['21069090']) is not null and (select erro = 'INDISPONIVEL' and versao = '26.2.D' from public.fiscal_ibpt_auto where uf = 'SP'));
select public.t_ok('versão nova substitui', public.t_code(public.t_tab(14), public.t_meta('26.2.E', 0, 60)) = 'OK');
select public.t_ok('a nota passa a usar a nova', public.app_fiscal_ibpt_auto_da_loja(5, array['21069090']) -> 'ncm' -> '21069090' ->> 'nf' = '14');
update public.fiscal_ibpt_auto set vigencia_fim = current_date - 1, tentativa_em = now() - interval '171 minutes' where uf = 'SP';
select public.t_ok('vencida não vai para a nota e volta para a fila', public.app_fiscal_ibpt_auto_da_loja(5, array['21069090']) is null and 'SP' = any (public.app_fiscal_ibpt_auto_pendentes()));
select public.t_ok('permissões', not has_table_privilege('authenticated', 'public.fiscal_ibpt_auto', 'select') and not has_function_privilege('authenticated', 'public.app_fiscal_ibpt_auto_gravar(text, jsonb, jsonb, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.app_fiscal_ibpt_auto_da_loja(bigint, text[])', 'execute') and has_function_privilege('service_role', 'public.app_fiscal_ibpt_auto_gravar(text, jsonb, jsonb, text)', 'execute')
  and not has_function_privilege('anon', 'public.app_fiscal_ibpt_api_resumo(bigint)', 'execute'));
select public.fiscal_disparar_ibpt();
