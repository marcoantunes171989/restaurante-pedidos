-- ════════════════════════════════════════════════════════════
--  313 — WhatsApp: HORÁRIO DE ATENDIMENTO (mensagem automática fora do expediente)
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    tab_whatsapp_config
--      horario_ativo           — liga o controle (padrão: DESLIGADO — nada muda
--                                para lojas que não configurarem).
--      horario_semana          — {"0":[["11:00","23:00"]], "1":[...], ...}
--                                chave = dia da semana (0 = domingo), valor =
--                                até 2 faixas [de, ate]; faixa que vira a
--                                madrugada ("18:00","02:00") vale. Dia ausente = fechado.
--      mensagem_fora_horario   — texto do aviso (vazio = padrão do sistema).
--                                Marcadores: {nome} {abre} {horarios}.
--    tab_whatsapp_conversa
--      fora_horario_avisado_em — evita repetir o aviso: no máximo 1 a cada 6 h
--                                por conversa.
--
--  Fuso fixo America/Sao_Paulo. O CRM passivo usa o mesmo horário para marcar
--  o que chegou fora do expediente.
--
--  SEGURANÇA: não muda ACL nem policies (leitura só do gestor da loja pela RLS
--  da 239; escrita só pela Edge Function whatsapp-evolution). Sem função nova.
--
--  Rollback:
--    alter table public.tab_whatsapp_config drop column if exists horario_ativo,
--      drop column if exists horario_semana, drop column if exists mensagem_fora_horario;
--    alter table public.tab_whatsapp_conversa drop column if exists fora_horario_avisado_em;
-- ════════════════════════════════════════════════════════════
--  Depende da 239. Idempotente.
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_whatsapp_config') is null or to_regclass('public.tab_whatsapp_conversa') is null then
    raise exception 'precheck 313: rode a migration 239 antes.';
  end if;
end $$;

alter table public.tab_whatsapp_config
  add column if not exists horario_ativo         boolean not null default false,
  add column if not exists horario_semana        jsonb   not null default '{}'::jsonb,
  add column if not exists mensagem_fora_horario text;

alter table public.tab_whatsapp_conversa
  add column if not exists fora_horario_avisado_em timestamptz;

comment on column public.tab_whatsapp_config.horario_semana is
  'Horário de atendimento: {"0".."6": [["HH:MM","HH:MM"], ...]} (0 = domingo, fuso America/Sao_Paulo). Dia ausente = fechado.';

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                  and table_name = 'tab_whatsapp_config' and column_name = 'horario_ativo') then
    raise exception 'validação 313: coluna horario_ativo não criada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                  and table_name = 'tab_whatsapp_conversa' and column_name = 'fora_horario_avisado_em') then
    raise exception 'validação 313: coluna fora_horario_avisado_em não criada.';
  end if;
  if has_table_privilege('anon', 'public.tab_whatsapp_config', 'select') then
    raise exception 'validação 313: anon NÃO deveria ler tab_whatsapp_config.';
  end if;
end $$;

notify pgrst, 'reload schema';
