-- ════════════════════════════════════════════════════════════════════════
--  274_release_executor_cron.sql — liga o executor de "Agendar publicação"
--
--  Achado ao validar a funcionalidade "Agendar para depois" (tela Atualizar
--  Produção): o endpoint /api/releases-executor (RELEASE-AUTO-06B) já existe,
--  é seguro (Bearer RELEASE_EXECUTOR_SECRET, timingSafeEqual) e tem suíte de
--  testes completa (tests/api/releases-executor.test.js) — mas NADA o chama
--  de verdade. A tela avisa "Dispara automaticamente... sem precisar desta
--  tela aberta", só que, sem este cron, uma release SCHEDULED nunca sai do
--  lugar sozinha: alguém precisaria abrir a tela e clicar em "Publicar agora"
--  manualmente no horário — o oposto do que a funcionalidade promete.
--
--  Mesmo padrão das migrations 228/252/253 (cron.schedule + pg_net, segredo
--  fora do código): a cada minuto, chama o executor na HOMOLOGAÇÃO (único
--  site com os tokens do GitHub — ver src/lib/atualizarProducao.js), que por
--  sua vez decide sozinho se há release SCHEDULED vencida ou VALIDATING
--  travada; sem nenhuma candidata, responde 200 NO_DUE_RELEASE sem efeito.
--  Nunca roda em PROD (lá RELEASE_EXECUTOR_SECRET nem está configurado —
--  confirmado: /api/releases-executor em produção responde 503
--  EXECUTOR_CONFIG_UNAVAILABLE).
--
--  Pré-requisito manual (segredo nunca fica em migration/git): cadastrar no
--  Vault do Supabase de HOMOLOGAÇÃO (projeto zzixvyspwszewhxzusot) dois
--  segredos — Project Settings → Vault → New secret:
--    release_executor_url    = https://homologacao.pedidoprime.com.br/api/releases-executor
--    release_executor_secret = o MESMO valor de RELEASE_EXECUTOR_SECRET
--                               configurado no projeto Vercel de homologação
--  Sem os dois, a função abaixo simplesmente não chama nada (fail-safe).
--
--  Tudo aditivo e idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).
-- Esta migration em si só faz sentido em HOMOLOGAÇÃO (é lá que mora o segredo
-- e o site com os tokens do GitHub); em PROD ela aplica sem erro, mas o Vault
-- de PROD não terá os dois segredos acima e a função nunca chamará nada.

create or replace function public.pp_release_executor_tick()
returns void
language plpgsql
security definer
set search_path = public, vault
as $$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'release_executor_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'release_executor_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return; -- Vault não configurado neste ambiente (ex.: produção) — nada a fazer.
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    body    := '{}'::jsonb
  );
exception when others then
  return; -- o tick nunca derruba nada; o próximo minuto tenta de novo
end;
$$;

revoke all on function public.pp_release_executor_tick() from public, anon, authenticated;

comment on function public.pp_release_executor_tick() is
  'A cada minuto, chama /api/releases-executor em homologação (segredo no Vault: release_executor_url/release_executor_secret) para disparar releases agendadas vencidas. Sem Vault configurado, não faz nada.';

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-release-executor-tick';
    perform cron.schedule('pp-release-executor-tick', '* * * * *', 'select public.pp_release_executor_tick()');
  end if;
end $$;

-- Conferência (não altera nada). Esperado: true | true em HML; tem_pg_cron pode vir
-- false em ambientes sem a extensão (ex.: hoje em PROD) — nunca referencia `cron.job`
-- direto aqui: numa consulta estática isso quebra o parse (schema inexistente) mesmo
-- "protegido" por WHERE/CASE, porque o Postgres resolve os nomes antes de executar.
select
  exists (select 1 from pg_proc where proname = 'pp_release_executor_tick') as tem_funcao,
  exists (select 1 from pg_extension where extname = 'pg_cron') as tem_pg_cron;

-- Rollback:
-- select cron.unschedule(jobid) from cron.job where jobname = 'pp-release-executor-tick';
-- drop function if exists public.pp_release_executor_tick();

-- Os segredos do Vault, se cadastrados, ficam até serem removidos manualmente pelo painel.
