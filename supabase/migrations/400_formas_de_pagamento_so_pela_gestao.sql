-- ════════════════════════════════════════════════════════════
--  400 — Formas de pagamento: só a gestão cadastra, altera e exclui
--
--  Escopo-release: prod
--
--  Antes: a regra conferia só a empresa. Qualquer login da loja (garçom, cozinha) podia, pela API,
--  mudar o nome, desativar ou apagar uma forma de pagamento, e o caixa parava de recebê-la.
--
--  Agora: incluir, alterar e excluir exigem o painel administrativo, a mesma regra do Financeiro
--  (390). Ler continua liberado para a loja, porque o caixa e o pedido precisam da lista.
--
--  Nenhuma forma existente é alterada. Decisão do Marco em 27/12/2026. Requer 390; idempotente.
--  Pode entrar antes ou depois do app. Desfazer: bloco "Rollback" no fim.
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_pp_financeiro_pode(bigint)') is null or to_regclass('public.tab_formas_pagamento') is null then
    raise exception 'precheck 400: aplique antes a migration 390. Nada foi alterado.';
  end if;
end;
$pre$;

grant execute on function public.app_pp_financeiro_pode(bigint) to authenticated;

-- Restritivas: somam à regra por loja já existente. Funções do servidor não passam por elas.
drop policy if exists pp_formas_gestao_inserir on public.tab_formas_pagamento;
create policy pp_formas_gestao_inserir on public.tab_formas_pagamento as restrictive for insert
  with check (public.app_pp_financeiro_pode(loja_id));
drop policy if exists pp_formas_gestao_alterar on public.tab_formas_pagamento;
create policy pp_formas_gestao_alterar on public.tab_formas_pagamento as restrictive for update
  using (public.app_pp_financeiro_pode(loja_id)) with check (public.app_pp_financeiro_pode(loja_id));
drop policy if exists pp_formas_gestao_excluir on public.tab_formas_pagamento;
create policy pp_formas_gestao_excluir on public.tab_formas_pagamento as restrictive for delete
  using (public.app_pp_financeiro_pode(loja_id));

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: 3 | true
select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'tab_formas_pagamento' and policyname like 'pp\_formas\_gestao\_%') as regras,
  (select relrowsecurity from pg_class where oid = 'public.tab_formas_pagamento'::regclass)                                                    as rls_ligada;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop policy if exists pp_formas_gestao_inserir on public.tab_formas_pagamento;
-- drop policy if exists pp_formas_gestao_alterar on public.tab_formas_pagamento;
-- drop policy if exists pp_formas_gestao_excluir on public.tab_formas_pagamento;
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
