-- Teste da migration 406 em um PostgreSQL LOCAL E VAZIO: primeiro as provas da 405, depois o parâmetro Sim/Não.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/fiscal-406-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/fiscal-405-integration.sql
\i supabase/migrations/406_ibpt_parametro_integracao.sql
\i supabase/migrations/406_ibpt_parametro_integracao.sql

select public.t_ok('quem já conectou pela 405 fica em Sim', (select integrar from public.loja_fiscal_ibpt where loja_id = 2));
select public.t_ok('loja sem cadastro começa em Não', r ->> 'integrar' = 'false' and r ->> 'temToken' = 'false') from public.app_fiscal_ibpt_api_resumo(1) r;
select public.t_ok('marcar Sim sem token', public.app_fiscal_ibpt_integrar(1, true) ->> 'temToken' = 'false');
select public.t_ok('Sim sem token não entra na fila', not (1 = any (public.app_fiscal_ibpt_lojas_pendentes(10))));
select public.t_ok('resumo mostra Sim sem ligação', r ->> 'integrar' = 'true' and r ->> 'ligado' = 'false') from public.app_fiscal_ibpt_api_resumo(1) r;
select public.t_ok('sem token não atualiza', public.app_fiscal_ibpt_para_atualizar(1) ->> 'code' = 'SEM_TOKEN');
select public.app_fiscal_ibpt_token_salvar(1, 'token-da-loja-1');
select public.t_ok('token entra na linha que já existe', public.app_fiscal_ibpt_para_atualizar(1) ->> 'token' = 'token-da-loja-1');
select public.t_ok('com token entra na fila', 1 = any (public.app_fiscal_ibpt_lojas_pendentes(10)));
select public.app_fiscal_ibpt_api_gravar(1, 'SP', jsonb_build_array(public.t_item('21069090', 'A', -5, 40)));
select public.t_ok('Sim: a nota usa a alíquota da loja', public.app_fiscal_ibpt_da_loja(1) is not null);
select public.app_fiscal_ibpt_integrar(1, false);
select public.t_ok('Não: a nota não usa, a fila ignora e a API não é consultada', public.app_fiscal_ibpt_da_loja(1) is null and not (1 = any (public.app_fiscal_ibpt_lojas_pendentes(10)))
  and public.app_fiscal_ibpt_para_atualizar(1, true) = '{"ok": false, "code": "INTEGRACAO_DESLIGADA"}');
select public.t_ok('Não: o token continua guardado e fora do resumo', r ->> 'temToken' = 'true' and r::text not like '%token-da-loja%') from public.app_fiscal_ibpt_api_resumo(1) r;
select public.app_fiscal_ibpt_integrar(1, true);
select public.t_ok('voltar para Sim reaproveita o token e entra na fila na hora', 1 = any (public.app_fiscal_ibpt_lojas_pendentes(10)) and public.app_fiscal_ibpt_da_loja(1) is not null);
select public.t_ok('o parâmetro de uma loja não muda o da outra', public.app_fiscal_ibpt_integrar(2, false) ->> 'code' = 'FORBIDDEN' and (select integrar from public.loja_fiscal_ibpt where loja_id = 2));
select public.t_ok('valor vazio é recusado', public.app_fiscal_ibpt_integrar(1, null) ->> 'code' = 'VALOR_INVALIDO');
select public.t_ok('permissões', has_function_privilege('authenticated', 'public.app_fiscal_ibpt_integrar(bigint, boolean)', 'execute') and not has_function_privilege('anon', 'public.app_fiscal_ibpt_integrar(bigint, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.app_fiscal_ibpt_para_atualizar(bigint, boolean)', 'execute') and has_function_privilege('service_role', 'public.app_fiscal_ibpt_para_atualizar(bigint, boolean)', 'execute'));
