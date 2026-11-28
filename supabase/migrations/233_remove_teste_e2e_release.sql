-- ════════════════════════════════════════════════════════════
--  233 — Remove a tabela de teste do RELEASE-AUTO-07 (migration 232).
--
--  O teste de ponta a ponta (homologação -> preflight -> aplicação
--  automática no PROD -> GitHub Actions -> push para main -> deploy em
--  produção) foi confirmado com sucesso em 2026-11-28. Esta migration
--  só limpa a tabela inofensiva criada para o teste.
--
--  Idempotente.
--
--  Rollback:
--    create table if not exists public.tab_release_teste_e2e (id bigint generated always as identity primary key, criado_em timestamptz not null default now());
-- ════════════════════════════════════════════════════════════

drop table if exists public.tab_release_teste_e2e;
