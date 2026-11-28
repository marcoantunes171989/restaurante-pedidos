-- ════════════════════════════════════════════════════════════
--  232 — Teste de ponta a ponta do RELEASE-AUTO-07 (execução automática
--  de migrations em PROD + rollback), a pedido do usuário.
--
--  Cria uma tabela inofensiva, só para provar que o ciclo completo
--  funciona de verdade: homologacao -> preflight -> aplicação automática
--  no PROD -> dispatch do GitHub Actions -> push para main -> deploy em
--  produção. Será removida por uma migration de limpeza logo depois que
--  o teste for confirmado (ver 233, quando existir).
--
--  Idempotente.
--
--  Rollback:
--    drop table if exists public.tab_release_teste_e2e;
-- ════════════════════════════════════════════════════════════

create table if not exists public.tab_release_teste_e2e (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now()
);

comment on table public.tab_release_teste_e2e is
  'Tabela de teste do fluxo RELEASE-AUTO-07 (release de ponta a ponta, com o usuário acompanhando). Sem dados sensíveis, sem uso pela aplicação. Remover após confirmar o teste.';

alter table public.tab_release_teste_e2e enable row level security;
revoke all on table public.tab_release_teste_e2e from public, anon, authenticated;
