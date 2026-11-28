-- ════════════════════════════════════════════════════════════
--  230 — Registro de migrations aplicadas por release (app_release_runs).
--
--  Escopo-release: hml
--
--  Roda no banco do HML (projeto onde /api/releases guarda o registry,
--  migration 138) — NÃO é o banco de PROD. Guarda, por release, quais
--  migrations foram aplicadas automaticamente em PROD (RELEASE-AUTO-07,
--  ver server/release-prod-migrate.js), com o SQL de aplicação e de
--  rollback já resolvidos no momento — assim, se o deploy de código
--  falhar depois, o servidor sabe exatamente o que reverter sem
--  precisar consultar o GitHub de novo.
--
--  A marca "Escopo-release: hml" acima diz ao fluxo automático de
--  promoção (RELEASE-AUTO-07) para NUNCA enviar esta migration ao PROD —
--  ela só faz sentido no banco do HML. O guard abaixo (to_regclass) é
--  uma segunda camada de proteção, caso a marca seja removida por engano.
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
