-- ════════════════════════════════════════════════════════════
--  269 — Setor Impressoras: permite marcar MAIS DE UMA impressora
--  para o mesmo documento (NFC-e, NF-e, Venda Balcão).
--
--  A migration 241 criou 3 índices únicos parciais (no máximo UMA
--  impressora ATIVA por loja marcada por documento). Agora o app
--  (Setor Impressoras) passou de um select exclusivo para checkboxes
--  independentes: cada impressora marcada recebe a sua própria cópia
--  da venda, automaticamente — útil com mais de um caixa/estação com
--  impressora própria. Sem a remoção desses índices, o 2º checkbox
--  falha com "duplicate key value violates unique constraint".
--
--  ADITIVO e idempotente: só remove os 3 índices; as colunas boolean
--  continuam as mesmas (agora sem o limite de "só uma true por loja").
-- Rollback:
-- create unique index if not exists uq_tab_impressoras_nfce_por_loja
--   on public.tab_impressoras (loja_id) where (imprime_nfce and ativo);
-- create unique index if not exists uq_tab_impressoras_nfe_por_loja
--   on public.tab_impressoras (loja_id) where (imprime_nfe and ativo);
-- create unique index if not exists uq_tab_impressoras_balcao_por_loja
--   on public.tab_impressoras (loja_id) where (imprime_venda_balcao and ativo);
-- ════════════════════════════════════════════════════════════

drop index if exists public.uq_tab_impressoras_nfce_por_loja;
drop index if exists public.uq_tab_impressoras_nfe_por_loja;
drop index if exists public.uq_tab_impressoras_balcao_por_loja;

comment on column public.tab_impressoras.imprime_nfce is
  'Impressão automática da NFC-e do caixa nesta impressora (migration 241). Mais de uma por loja desde a migration 269 — uma cópia por impressora marcada.';
comment on column public.tab_impressoras.imprime_nfe is
  'Impressão automática da NF-e do caixa nesta impressora (migration 241). Mais de uma por loja desde a migration 269 — uma cópia por impressora marcada.';
comment on column public.tab_impressoras.imprime_venda_balcao is
  'Impressão automática do cupom de Venda Balcão (sem nota) nesta impressora (migration 241). Mais de uma por loja desde a migration 269 — uma cópia por impressora marcada.';

-- Conferência (não altera nada). Esperado: 0 | 0 | 0
select
  (select count(*) from pg_indexes where indexname = 'uq_tab_impressoras_nfce_por_loja') as ainda_tem_uq_nfce,
  (select count(*) from pg_indexes where indexname = 'uq_tab_impressoras_nfe_por_loja') as ainda_tem_uq_nfe,
  (select count(*) from pg_indexes where indexname = 'uq_tab_impressoras_balcao_por_loja') as ainda_tem_uq_balcao;
