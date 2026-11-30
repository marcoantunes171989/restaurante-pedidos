-- ════════════════════════════════════════════════════════════
--  237 — Reparo de ACL: public.tab_landing_visits (service_role)
--
--  CAUSA RAIZ (achado ao auditar a tela "Audiência da Landing" em
--  HML, 2026-11-29):
--
--    public.tab_landing_visits:
--      tabela existente (migration 114)   = true
--      RLS                                = ativo
--      anon/authenticated                 = revogados (migration 114)
--      service_role SELECT/INSERT/UPDATE/DELETE = false  <-- DRIFT
--
--  Diferente da maioria das tabelas do projeto, a migration 114 não
--  concedeu nenhum privilégio explícito a service_role — e o default
--  ACL de tabela do owner `postgres` em `public` (consultado via
--  pg_default_acl) só inclui TRUNCATE/REFERENCES/TRIGGER/MAINTAIN
--  para service_role, nunca SELECT/INSERT/UPDATE/DELETE. Resultado:
--  toda leitura/escrita feita pelo backend (api/landing-analytics.js,
--  que usa exclusivamente a service role key) falha com "permission
--  denied" no PostgREST — a API devolve 503 e a tela admin mostra
--  "Métricas indisponíveis. Aplique a migration 114." mesmo com a
--  114 aplicada e a tabela populada (16 linhas em HML).
--
--  IMPACTO:
--    tela admin "Audiência da Landing" sempre vazia/erro; a própria
--    coleta de visitas (POST server-side) também falha silenciosamente
--    (api/landing-analytics.js ignora o erro do INSERT/UPSERT).
--
--  DECISÃO:
--    service_role recebe SELECT, INSERT, UPDATE, DELETE — o mínimo
--    que api/landing-analytics.js já pressupõe (GET lista, POST
--    insere/atualiza via upsert por session_id, DELETE remove um
--    registro). anon/authenticated permanecem fechados (inalterado
--    desde a migration 114).
--
--  ESCOPO:
--    somente ACL de tabela de public.tab_landing_visits para
--    service_role.
--
--  NÃO altera:
--    - colunas, índices, RLS, policies
--    - anon/authenticated (permanecem revogados)
--    - qualquer outra tabela/função
--
--  Rollback:
--    revoke select, insert, update, delete on public.tab_landing_visits from service_role;
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos: o executor automático de PROD
-- (migration 231, app_release_migration_apply) já roda cada migration
-- via EXECUTE dentro de uma função — Postgres não aceita comandos de
-- transação (begin/commit) em EXECUTE de SQL dinâmico ("EXECUTE of
-- transaction commands is not implemented"). A migration já roda
-- atômica dentro da transação da própria chamada.

-- ════════════════════════════════════════════════════════════
--  0) PRECHECK — fail-closed.
-- ════════════════════════════════════════════════════════════
do $$
begin
  if to_regclass('public.tab_landing_visits') is null then
    raise exception 'precheck 237: tab_landing_visits não encontrada.';
  end if;

  if has_table_privilege('anon', 'public.tab_landing_visits', 'select') then
    raise exception 'precheck 237: anon não deveria ter SELECT em tab_landing_visits.';
  end if;

  if has_table_privilege('authenticated', 'public.tab_landing_visits', 'select') then
    raise exception 'precheck 237: authenticated não deveria ter SELECT em tab_landing_visits.';
  end if;
end $$;

-- ════════════════════════════════════════════════════════════
--  1) ACL — concede a service_role o mínimo usado pela API
-- ════════════════════════════════════════════════════════════

grant select, insert, update, delete
on public.tab_landing_visits
to service_role;

-- ════════════════════════════════════════════════════════════
--  2) VALIDAÇÃO FINAL
-- ════════════════════════════════════════════════════════════
do $$
begin
  if not has_table_privilege('service_role', 'public.tab_landing_visits', 'select') then
    raise exception 'validação 237: service_role deveria ter SELECT.';
  end if;
  if not has_table_privilege('service_role', 'public.tab_landing_visits', 'insert') then
    raise exception 'validação 237: service_role deveria ter INSERT.';
  end if;
  if not has_table_privilege('service_role', 'public.tab_landing_visits', 'update') then
    raise exception 'validação 237: service_role deveria ter UPDATE.';
  end if;
  if not has_table_privilege('service_role', 'public.tab_landing_visits', 'delete') then
    raise exception 'validação 237: service_role deveria ter DELETE.';
  end if;

  if has_table_privilege('anon', 'public.tab_landing_visits', 'select') then
    raise exception 'validação 237: anon NÃO deveria ter SELECT.';
  end if;
  if has_table_privilege('authenticated', 'public.tab_landing_visits', 'select') then
    raise exception 'validação 237: authenticated NÃO deveria ter SELECT.';
  end if;
end $$;

notify pgrst, 'reload schema';
