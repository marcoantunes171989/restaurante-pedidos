-- ════════════════════════════════════════════════════════════
--  241 — Setor Impressoras: marcação para impressão automática de
--  NFC-e, NF-e e Venda Balcão.
--
--  ADITIVO e idempotente: só acrescenta 3 colunas boolean (default
--  false) em tab_impressoras e 3 índices únicos parciais (no máximo
--  UMA impressora ATIVA por loja marcada para cada documento — evita
--  dois destinos de impressão disputando a mesma venda).
--
--  Sem marcação nenhuma: comportamento igual a hoje (impressão
--  manual, pelo botão "Imprimir" na tela de sucesso do caixa).
--  Rollback: drop column (reversível, sem perda de dados fora das
--  3 colunas novas).
-- ════════════════════════════════════════════════════════════

alter table public.tab_impressoras
  add column if not exists imprime_nfce boolean not null default false,
  add column if not exists imprime_nfe boolean not null default false,
  add column if not exists imprime_venda_balcao boolean not null default false;

create unique index if not exists uq_tab_impressoras_nfce_por_loja
  on public.tab_impressoras (loja_id) where (imprime_nfce and ativo);

create unique index if not exists uq_tab_impressoras_nfe_por_loja
  on public.tab_impressoras (loja_id) where (imprime_nfe and ativo);

create unique index if not exists uq_tab_impressoras_balcao_por_loja
  on public.tab_impressoras (loja_id) where (imprime_venda_balcao and ativo);

comment on column public.tab_impressoras.imprime_nfce is
  'Impressão automática da NFC-e do caixa nesta impressora (migration 241). No máximo uma por loja (ativa).';
comment on column public.tab_impressoras.imprime_nfe is
  'Impressão automática da NF-e do caixa nesta impressora (migration 241). No máximo uma por loja (ativa).';
comment on column public.tab_impressoras.imprime_venda_balcao is
  'Impressão automática do cupom de Venda Balcão (sem nota) nesta impressora (migration 241). No máximo uma por loja (ativa).';

-- Rollback:
-- drop index if exists public.uq_tab_impressoras_nfce_por_loja;
-- drop index if exists public.uq_tab_impressoras_nfe_por_loja;
-- drop index if exists public.uq_tab_impressoras_balcao_por_loja;
-- alter table public.tab_impressoras
--   drop column if exists imprime_nfce,
--   drop column if exists imprime_nfe,
--   drop column if exists imprime_venda_balcao;
