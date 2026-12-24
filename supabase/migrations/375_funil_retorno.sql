-- ════════════════════════════════════════════════════════════
--  375 — Funil de vendas: retorno a quem parou de responder
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • whatsapp_disparar_agente (versão da 340) passa a acordar o agente também
--      quando o retorno está ligado e há cliente em silêncio há 2 dias ou mais.
--    • Não envia nada e não muda dados: a sequência, os limites e quem pode
--      receber ficam em retornoFunil.js. O retorno nasce desligado.
--
--  Depende de 340 e 374. Publicar a função whatsapp-evolution ANTES. Idempotente.
--
--  Rollback: rodar de novo o trecho de whatsapp_disparar_agente da 340.
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create or replace function public.whatsapp_disparar_agente()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
  v_url    text;
begin
  if not exists (
    select 1 from public.tab_agente_lead l
      join public.tab_agente_config a on a.loja_id = l.loja_id and a.ativo
     where l.proxima_acao_em <= now()
       and (not (l.origem = 'captacao' and l.estado = 'a_contatar') or a.config->>'frio_ativo' = 'true')
       and extract(hour from now() at time zone 'America/Sao_Paulo') between 9 and 18
       and extract(dow from now() at time zone 'America/Sao_Paulo') <> 0
  ) and not exists (
    select 1 from public.tab_agente_agendamento g
      join public.tab_agente_config a on a.loja_id = g.loja_id and a.ativo
     where g.status in ('marcado', 'confirmado') and g.inicio > now()
       and ((g.lembrete_hora_em is null and g.inicio <= now() + interval '60 minutes')
         or (g.lembrete_vespera_em is null and g.inicio <= now() + interval '24 hours'
             and g.inicio - g.criado_em > interval '30 hours'))
  ) and not exists (
    -- Retorno do funil (375): alguém está em silêncio há 2 dias ou mais. Confere a cada 5 minutos, das 9h às 17h.
    select 1 from public.tab_agente_lead l
      join public.tab_agente_config a on a.loja_id = l.loja_id and a.ativo and a.config->>'retorno_ativo' = 'true'
     where extract(minute from now())::int % 5 = 0
       and extract(hour from now() at time zone 'America/Sao_Paulo') between 9 and 16
       and extract(dow from now() at time zone 'America/Sao_Paulo') between 1 and 5
       and l.estado in ('contatado', 'apresentado', 'nome', 'cidade', 'segmento', 'mesas', 'canais', 'sistema', 'horario', 'parado')
       and greatest(l.contatado_em, l.ultima_resposta_em, l.apresentado_em) <= now() - interval '2 days'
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
    body    := jsonb_build_object('evento', 'agente_vendas')
  );
exception when others then
  return; -- o agente nunca derruba nada
end $$;

revoke all on function public.whatsapp_disparar_agente() from public, anon, authenticated;
