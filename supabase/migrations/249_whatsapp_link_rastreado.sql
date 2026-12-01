-- ════════════════════════════════════════════════════════════
--  249 — WhatsApp: link curto do cardápio por conversa (/c/<PREFIXO>/<código>)
--
--  O atendimento passa a enviar um link curto exclusivo de cada conversa. Ao
--  abrir, a Edge Function whatsapp-evolution grava link_aberto_em — assim a IA
--  sabe se o cliente já viu o cardápio e não insiste no link (ou oferece de
--  novo, com contexto, numa próxima conversa se ele não abriu).
--  Gravado só pela Edge Function (service_role). Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop index if exists public.tab_whatsapp_conversa_link_codigo_uk;
-- alter table public.tab_whatsapp_conversa drop column if exists link_codigo, drop column if exists link_aberto_em, drop column if exists link_aberturas;

alter table public.tab_whatsapp_conversa
  add column if not exists link_codigo    text,
  add column if not exists link_aberto_em timestamptz,
  add column if not exists link_aberturas integer not null default 0;

create unique index if not exists tab_whatsapp_conversa_link_codigo_uk
  on public.tab_whatsapp_conversa (link_codigo) where link_codigo is not null;

comment on column public.tab_whatsapp_conversa.link_codigo is
  'Código do link curto do cardápio desta conversa (/c/<PREFIXO>/<código>).';
comment on column public.tab_whatsapp_conversa.link_aberto_em is
  'Última vez que o cliente abriu o link do cardápio enviado pelo WhatsApp.';
