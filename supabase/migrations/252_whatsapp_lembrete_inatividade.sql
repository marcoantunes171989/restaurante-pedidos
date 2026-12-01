-- ════════════════════════════════════════════════════════════
--  252 — WhatsApp: lembrete quando o cliente para de responder
--
--  O robô/IA perguntou algo e o cliente sumiu: depois de N minutos (padrão 5,
--  por loja em WhatsApp → Configurações → Robô e IA; 0 = desligado) a Edge
--  Function whatsapp-evolution manda UMA mensagem curta retomando de onde
--  parou ("Ainda está por aí? Podemos seguir com o seu pedido?").
--  Regras (quem lembra, quando e quantas vezes): supabase/functions/
--  whatsapp-evolution/lembrete.js. Aqui só ficam:
--    • tab_whatsapp_config.lembrete_inatividade_min (0, 3, 5, 10 ou 15);
--    • tab_whatsapp_conversa.lembrete_enviado_em (1 lembrete por pausa; a
--      função limpa quando o cliente volta a escrever);
--    • rotina pg_cron a cada minuto que só CHAMA a função (pg_net) quando há
--      conversa candidata — não escreve em tabela nenhuma.
--  Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- select cron.unschedule(jobid) from cron.job where jobname = 'pp-whatsapp-lembrete-inatividade';
-- drop function if exists public.whatsapp_disparar_lembretes();
-- alter table public.tab_whatsapp_conversa drop column if exists lembrete_enviado_em;
-- alter table public.tab_whatsapp_config drop constraint if exists tab_whatsapp_config_lembrete_min_chk;
-- alter table public.tab_whatsapp_config drop column if exists lembrete_inatividade_min;

alter table public.tab_whatsapp_config
  add column if not exists lembrete_inatividade_min integer not null default 5;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tab_whatsapp_config_lembrete_min_chk') then
    alter table public.tab_whatsapp_config add constraint tab_whatsapp_config_lembrete_min_chk
      check (lembrete_inatividade_min in (0, 3, 5, 10, 15));
  end if;
end $$;

comment on column public.tab_whatsapp_config.lembrete_inatividade_min is
  'Minutos sem resposta do cliente até o lembrete "ainda está por aí?" (0 = desligado). Padrão 5.';

alter table public.tab_whatsapp_conversa
  add column if not exists lembrete_enviado_em timestamptz;

comment on column public.tab_whatsapp_conversa.lembrete_enviado_em is
  'Quando o lembrete de inatividade foi enviado nesta pausa. Limpo quando o cliente volta a escrever.';

-- Chamada da função só quando há conversa candidata (evita invocar à toa).
create or replace function public.whatsapp_disparar_lembretes()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_url    text;
begin
  if not exists (
    select 1
      from public.tab_whatsapp_conversa c
      join public.tab_whatsapp_config f on f.loja_id = c.loja_id
     where f.status = 'conectado' and f.robo_ativo and f.lembrete_inatividade_min > 0
       and c.ultima_direcao = 'saida' and c.lembrete_enviado_em is null
       and c.ultima_msg_em <= now() - make_interval(mins => f.lembrete_inatividade_min)
       and c.ultima_msg_em >= now() - interval '60 minutes'
  ) then
    return;
  end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'whatsapp_webhook_secret';
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'whatsapp_function_url';
  if coalesce(v_secret, '') = '' or coalesce(v_url, '') = '' then
    return; -- Vault não configurado neste ambiente.
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body    := jsonb_build_object('evento', 'lembretes_inatividade')
  );
exception when others then
  return; -- lembrete nunca derruba nada
end;
$$;

revoke all on function public.whatsapp_disparar_lembretes() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-whatsapp-lembrete-inatividade';
    perform cron.schedule('pp-whatsapp-lembrete-inatividade', '* * * * *', 'select public.whatsapp_disparar_lembretes()');
  end if;
end $$;
