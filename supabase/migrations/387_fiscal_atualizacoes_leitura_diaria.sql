-- ════════════════════════════════════════════════════════════
--  387 — Central de atualizações fiscais: leitura diária às 8h (etapa 7B)
--  Escopo-release: hml
--
--  Depende da 386 e da API publicada. Usa a URL e o segredo que o Monitor SEFAZ
--  já tem no Vault (339/348): não cria segredo novo. Roda às 8h de Brasília e
--  tenta de novo às 9h e às 10h só se alguma fonte ainda não foi lida no dia.
--  Não envia mensagem a ninguém e não altera regra fiscal.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   do $r$
--   begin
--     if to_regclass('cron.job') is not null then
--       execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'pp-fiscal-atualizacoes'$q$;
--     end if;
--   end $r$;
--   drop function if exists public.fiscal_disparar_publicacoes();

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create or replace function public.fiscal_disparar_publicacoes()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_url    text;
  v_secret text;
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  -- Todas as fontes conhecidas já lidas hoje: não repete.
  if exists (select 1 from public.tab_fiscal_publicacao_leitura)
     and not exists (select 1 from public.tab_fiscal_publicacao_leitura l
                      where l.sucesso_em is null or (l.sucesso_em at time zone 'America/Sao_Paulo')::date < v_hoje) then
    return;
  end if;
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
    body    := jsonb_build_object('acao', 'fiscal_publicacoes_ler'),
    timeout_milliseconds := 50000
  );
exception when others then
  return; -- a leitura nunca derruba nada
end $$;

revoke all on function public.fiscal_disparar_publicacoes() from public, anon, authenticated;

-- 11, 12 e 13 UTC = 8, 9 e 10 de Brasília.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-fiscal-atualizacoes';
    perform cron.schedule('pp-fiscal-atualizacoes', '0 11-13 * * *', 'select public.fiscal_disparar_publicacoes()');
  end if;
end $$;
