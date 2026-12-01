-- ════════════════════════════════════════════════════════════
--  251 — WhatsApp: "de onde o cliente está falando" (liberação por loja)
--
--  No Atendimento WhatsApp a equipe pode ver, por conversa:
--    • o tipo de aparelho (iPhone, Android, WhatsApp Web, Desktop), deduzido
--      do id da mensagem que a Evolution API já entrega (Baileys getDevice);
--    • a região pelo DDD do telefone;
--    • a localização exata SÓ quando o cliente compartilha no chat.
--  Marca e modelo do aparelho NÃO são enviados pelo WhatsApp.
--
--  LGPD: bloqueado por padrão. Só o super admin libera, loja a loja
--  (WhatsApp → Configurações → Privacidade), pela Edge Function
--  whatsapp-evolution (ação exibir_origem). A loja só LÊ (RLS da 239).
--  A coordenada compartilhada só é guardada com a loja liberada e é apagada
--  quando o super admin bloqueia. Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- alter table public.tab_whatsapp_conversa drop column if exists localizacao;
-- alter table public.tab_whatsapp_config drop column if exists exibir_origem_cliente;

alter table public.tab_whatsapp_config
  add column if not exists exibir_origem_cliente boolean not null default false;

comment on column public.tab_whatsapp_config.exibir_origem_cliente is
  'Liberado pelo super admin: mostra no atendimento o tipo de aparelho, a região (DDD) e a localização compartilhada pelo cliente. Padrão: bloqueado.';

alter table public.tab_whatsapp_conversa
  add column if not exists localizacao jsonb;

comment on column public.tab_whatsapp_conversa.localizacao is
  'Última localização que o próprio cliente compartilhou no chat: {lat, lng, nome, endereco, em}. Só gravada com exibir_origem_cliente ligado.';
