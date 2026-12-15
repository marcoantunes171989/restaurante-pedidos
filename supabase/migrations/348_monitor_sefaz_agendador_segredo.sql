-- ════════════════════════════════════════════════════════════
--  348 — Monitor SEFAZ: coleta agendada sem segredo novo
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  A função da 339 só chamava a API se o Vault tivesse "sefaz_monitor_secret".
--  Agora, sem ele, usa "release_executor_secret": o mesmo valor que a Vercel
--  já tem em RELEASE_EXECUTOR_SECRET (migration 274), então a coleta de minuto
--  em minuto funciona sem cadastrar nada. Quem quiser um segredo só do monitor
--  cria "sefaz_monitor_secret" no Vault e SEFAZ_MONITOR_SECRET na Vercel: tem
--  preferência. A URL continua sendo "sefaz_monitor_url".
--  Desfazer = parar a coleta agendada (o rollback abaixo).
--  O segredo só autoriza a leitura/atualização do status público das SEFAZ.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   do $r$
--   begin
--     if to_regclass('cron.job') is not null then
--       execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'pp-sefaz-monitor'$q$;
--     end if;
--   end $r$;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create or replace function public.sefaz_disparar_monitor()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'sefaz_monitor_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'sefaz_monitor_secret';
  if coalesce(v_secret, '') = '' then
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'release_executor_secret';
  end if;
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return; -- Vault não configurado neste ambiente.
  end if;
  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sefaz-monitor-secret', v_secret),
    body    := jsonb_build_object('acao', 'sefaz_monitor'),
    timeout_milliseconds := 30000
  );
exception when others then
  return; -- o monitor nunca derruba nada
end $$;

revoke all on function public.sefaz_disparar_monitor() from public, anon, authenticated;
