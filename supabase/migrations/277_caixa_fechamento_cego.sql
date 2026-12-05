-- ════════════════════════════════════════════════════════════
--  277 — Fechamento de Caixa por conferência cega (seção 6, F12)
--  ADITIVO. Guarda o valor informado pelo operador PARA CADA
--  finalizadora (Dinheiro, Pix, Crédito, Débito, Vale-refeição,
--  Outros, ...) no fechamento — antes só existia o total de
--  dinheiro (valor_fechamento/valor_esperado/diferenca, migration
--  042/218). O esperado por forma continua calculado em tempo real
--  a partir de tab_caixa_mov (ver src/lib/caixaResumo.js); aqui só
--  fica gravado o que o operador DIGITOU, pra entrar na fita e no
--  histórico sem depender de recalcular tudo de novo.
-- ════════════════════════════════════════════════════════════

alter table public.tab_caixas
  add column if not exists valores_informados jsonb;

comment on column public.tab_caixas.valores_informados is
  'Conferência cega do fechamento: {"Dinheiro": 540.00, "Pix": 2380.40, ...} — valor que o operador informou por finalizadora, sem ver o esperado do sistema antes.';

-- Rollback:
-- alter table public.tab_caixas drop column if exists valores_informados;
