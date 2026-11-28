-- ════════════════════════════════════════════════════════════
--  230 — Registro de migrations aplicadas por release (app_release_runs).
--
--  Roda no banco do HML (projeto onde /api/releases guarda o registry,
--  migration 138) — NÃO é o banco de PROD. Guarda, por release, quais
--  migrations foram aplicadas automaticamente em PROD (RELEASE-AUTO-07,
--  ver server/release-prod-migrate.js), com o SQL de aplicação e de
--  rollback já resolvidos no momento — assim, se o deploy de código
--  falhar depois, o servidor sabe exatamente o que reverter sem
--  precisar consultar o GitHub de novo.
--
--  Esta migration também é lida pelo fluxo automático de promoção, que
--  roda todo script pendente contra o PROD (RELEASE-AUTO-07). Como
--  app_release_runs só existe no HML, o bloco abaixo vira um no-op
--  seguro quando rodado no PROD — nunca um erro.
--
--  Coluna aditiva, sem dados existentes afetados. Idempotente.
--
--  Rollback:
--    alter table public.app_release_runs drop column if exists migrations_applied;
-- ════════════════════════════════════════════════════════════

do $pre230$
begin
  if to_regclass('public.app_release_runs') is not null then
    alter table public.app_release_runs
      add column if not exists migrations_applied jsonb not null default '[]'::jsonb;

    comment on column public.app_release_runs.migrations_applied is
      'Array de {file, sql, rollbackSql, appliedAt, rolledBackAt?} — migrations desta release já aplicadas em PROD pelo fluxo automático (RELEASE-AUTO-07). Nunca editado pelo cliente.';
  end if;
end;
$pre230$;
