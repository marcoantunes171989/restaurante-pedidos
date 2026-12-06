-- ════════════════════════════════════════════════════════════
--  278 — Conferência da Tesouraria (Relatório de Fechamento F12)
--  ADITIVO. Todo caixa fecha "pendente de conferência" — alguém do
--  financeiro confere o dinheiro físico contra a fita impressa e marca
--  aqui, já deixando definido o fundo de troco do próximo turno. Sem
--  isso, a seção 8 ("Tesouraria") da fita (mockup do usuário, 05/12/2026)
--  nunca teria como sair de "pendente" — ver src/pages/pdv/CashierPdv.jsx
--  (confirmarFechamentoCego) e CaixaSessaoAdmin (App.jsx).
-- ════════════════════════════════════════════════════════════

alter table public.tab_caixas
  add column if not exists codigo_conferencia text,
  add column if not exists tesouraria_status text not null default 'pendente', -- pendente | conferido
  add column if not exists tesouraria_conferido_por bigint,
  add column if not exists tesouraria_conferido_em timestamptz,
  add column if not exists proximo_fundo_troco numeric(10,2);

comment on column public.tab_caixas.codigo_conferencia is
  'Código impresso na fita de fechamento (ex.: FC-0015-01) pra tesouraria achar o caixa certo na conferência.';
comment on column public.tab_caixas.tesouraria_status is
  'pendente (recém-fechado, aguardando o financeiro bater o dinheiro físico) ou conferido.';

-- Rollback:
-- alter table public.tab_caixas
--   drop column if exists codigo_conferencia,
--   drop column if exists tesouraria_status,
--   drop column if exists tesouraria_conferido_por,
--   drop column if exists tesouraria_conferido_em,
--   drop column if exists proximo_fundo_troco;
