-- ════════════════════════════════════════════════════════════
--  250 — WhatsApp: ritmo das respostas do atendimento automático
--
--  Por loja, em WhatsApp → Configurações → Robô e IA:
--    'rapido'  — junta mensagens seguidas por 1,5 s e "digitando…" curto;
--    'natural' — 2,5 s e "digitando…" proporcional ao texto (padrão, o de hoje);
--    'calmo'   — 4 s e "digitando…" mais longo (parece mais uma pessoa).
--  O tempo da IA pensar não muda com isso. Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- alter table public.tab_whatsapp_config drop constraint if exists tab_whatsapp_config_ritmo_chk;
-- alter table public.tab_whatsapp_config drop column if exists ritmo;

alter table public.tab_whatsapp_config
  add column if not exists ritmo text not null default 'natural';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tab_whatsapp_config_ritmo_chk') then
    alter table public.tab_whatsapp_config add constraint tab_whatsapp_config_ritmo_chk
      check (ritmo in ('rapido', 'natural', 'calmo'));
  end if;
end $$;

comment on column public.tab_whatsapp_config.ritmo is
  'Ritmo das respostas automáticas: rapido | natural | calmo (espera para juntar mensagens e tempo de "digitando…").';
