-- Teste da migration 410 em um PostgreSQL LOCAL E VAZIO: provas da 405 e da 406 e, depois, o padrão "Sim".
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/fiscal-410-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/fiscal-406-integration.sql
\i supabase/migrations/410_ibpt_integracao_sim_por_padrao.sql
\i supabase/migrations/410_ibpt_integracao_sim_por_padrao.sql

insert into public.tab_lojas values (4, '11222333000262', true);
set t.loja = '4';
select public.t_ok('loja nova já aparece em Sim, sem token e sem ligação', r ->> 'integrar' = 'true' and r ->> 'temToken' = 'false' and r ->> 'ligado' = 'false') from public.app_fiscal_ibpt_api_resumo(4) r;
select public.t_ok('loja nova sem token não entra na fila', not (4 = any (public.app_fiscal_ibpt_lojas_pendentes(10))));
select public.app_fiscal_ibpt_token_salvar(4, 'token-da-loja-4');
select public.t_ok('informou o token: entra na atualização diária', 4 = any (public.app_fiscal_ibpt_lojas_pendentes(10)));
select public.app_fiscal_ibpt_integrar(4, false);
select public.t_ok('quem escolhe Não continua em Não', r ->> 'integrar' = 'false' and r ->> 'temToken' = 'true') from public.app_fiscal_ibpt_api_resumo(4) r;
select public.app_fiscal_ibpt_token_remover(4);
select public.t_ok('apagar o token mantém o Não e limpa o cofre', r ->> 'integrar' = 'false' and r ->> 'temToken' = 'false' and not exists (select 1 from vault.secrets where secret = 'token-da-loja-4')) from public.app_fiscal_ibpt_api_resumo(4) r;
select public.app_fiscal_ibpt_token_salvar(1, 'token-da-loja-1');
select public.app_fiscal_ibpt_api_gravar(1, 'SP', jsonb_build_array(public.t_item('21069090', 'A', -5, 40)));
select public.app_fiscal_ibpt_token_remover(1);
select public.t_ok('apagar o token apaga as alíquotas só da loja', not exists (select 1 from public.loja_fiscal_ibpt_ncm where loja_id = 1) and exists (select 1 from public.loja_fiscal_ibpt where loja_id = 2 and vault_secret_id is not null));
select public.t_ok('permissões mantidas', not has_function_privilege('authenticated', 'public.app_fiscal_ibpt_token_remover(bigint)', 'execute') and has_function_privilege('service_role', 'public.app_fiscal_ibpt_token_remover(bigint)', 'execute') and has_function_privilege('authenticated', 'public.app_fiscal_ibpt_api_resumo(bigint)', 'execute'));
