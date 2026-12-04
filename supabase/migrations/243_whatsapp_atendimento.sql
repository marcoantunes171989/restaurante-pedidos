-- ════════════════════════════════════════════════════════════
--  243 — Atendimento WhatsApp (gerenciador) + QR estável
--
--  O QUE FAZ (só colunas novas nas tabelas da 239):
--    • tab_whatsapp_config
--        qr_base64 / qr_atualizado_em — último QR recebido pelo webhook
--          (QRCODE_UPDATED). O painel lê daqui em vez de chamar o
--          /instance/connect a cada consulta, o que derrubava o
--          pareamento no meio da leitura do QR.
--        modelos           — textos das mensagens automáticas de status
--          (recebido, em preparo, pronto, entregue, cancelado), com
--          marcadores {cliente} {pedido} {loja} {total} {itens} {motivo}.
--          Vazio = texto padrão do sistema.
--        respostas_rapidas — atalhos de resposta do atendente
--          ([{ "titulo": "...", "texto": "..." }]).
--    • tab_whatsapp_conversa
--        nao_lidas, ultima_previa, ultima_direcao — lista da caixa de
--          entrada do atendimento (sem varrer as mensagens).
--
--  SEGURANÇA: não muda ACL nem policies (as da 239 continuam: o
--  navegador só lê a própria loja via app_pp_gestor_da_loja; toda
--  escrita é da Edge Function whatsapp-evolution, service_role).
--
--  Rollback:
--    alter table public.tab_whatsapp_conversa
--      drop column if exists nao_lidas, drop column if exists ultima_previa,
--      drop column if exists ultima_direcao;
--    alter table public.tab_whatsapp_config
--      drop column if exists qr_base64, drop column if exists qr_atualizado_em,
--      drop column if exists modelos, drop column if exists respostas_rapidas;
--
--  Rode primeiro no HOMOLOGAÇÃO; depois, ao promover, no PRODUÇÃO
--  (sempre depois da 239). Idempotente (add column if not exists).
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_whatsapp_config') is null or to_regclass('public.tab_whatsapp_conversa') is null then
    raise exception 'precheck 243: rode a migration 239 antes (tabelas tab_whatsapp_* não encontradas).';
  end if;
end $$;

alter table public.tab_whatsapp_config
  add column if not exists qr_base64         text,
  add column if not exists qr_atualizado_em  timestamptz,
  add column if not exists modelos           jsonb not null default '{}'::jsonb,
  add column if not exists respostas_rapidas jsonb not null default '[]'::jsonb;

alter table public.tab_whatsapp_conversa
  add column if not exists nao_lidas      integer not null default 0,
  add column if not exists ultima_previa  text,
  add column if not exists ultima_direcao text;

create index if not exists idx_whatsapp_conversa_loja_ultima
  on public.tab_whatsapp_conversa (loja_id, ultima_msg_em desc);

create index if not exists idx_whatsapp_mensagem_conversa
  on public.tab_whatsapp_mensagem (conversa_id, criado_em desc);

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'tab_whatsapp_config' and column_name = 'qr_base64') then
    raise exception 'validação 243: coluna qr_base64 não criada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'tab_whatsapp_conversa' and column_name = 'nao_lidas') then
    raise exception 'validação 243: coluna nao_lidas não criada.';
  end if;
  if has_table_privilege('anon', 'public.tab_whatsapp_config', 'select') then
    raise exception 'validação 243: anon NÃO deveria ler tab_whatsapp_config.';
  end if;
end $$;

notify pgrst, 'reload schema';
