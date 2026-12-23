-- ════════════════════════════════════════════════════════════
--  365 — Aviso de saída da sessão (fechar a aba encerra a sessão em até ~10 min)
--
--  Escopo-release: hml
--  (só HML: depende de app_active_sessions, da migration 161, que PROD ainda não tem.)
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização humana
--  explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  Problema: o navegador só nos conta que a aba fechou por um evento (pagehide) que dispara
--  também no F5/recarregar. Encerrar a sessão na hora derrubaria o operador do caixa a cada
--  recarga. Por isso o aviso tem PRAZO DE GRAÇA de 5 minutos: se a página voltar e bater o
--  pulso (a cada 45 s), o aviso é ignorado; se não voltar, a rotina encerra a sessão.
--
--  O que faz:
--   1) tab_user_sessions.saida_avisada_em: quando o app avisou que a página estava saindo.
--   2) app_sessao_avisar_saida(p_session_token): grava o aviso (só da própria sessão do
--      usuário logado) e encurta a validade da sessão canônica para no máximo 5 minutos
--      (o pulso seguinte volta a estender para os 30 minutos normais).
--   3) A rotina pp-sessoes-abandonadas (migration 364) passa a rodar a cada 5 minutos e ganha um
--      3º passo: fecha a sessão legada cujo aviso tem mais de 5 minutos e que não deu sinal
--      depois dele, com logout_at = momento do aviso (a duração da sessão fica o tempo real).
--
--  O que NÃO muda: login, pulso, logout pelo botão Sair, regras de venda. Idempotente.
--  Dados fechados pela rotina não voltam com o rollback; o rollback restaura a rotina da 364,
--  apaga a função e a coluna.
-- ════════════════════════════════════════════════════════════
alter table public.tab_user_sessions
  add column if not exists saida_avisada_em timestamptz;

comment on column public.tab_user_sessions.saida_avisada_em is
  'Momento em que o app avisou que a página estava saindo (365). Cancelado na prática por qualquer atividade depois dele; a rotina pp-sessoes-abandonadas encerra a sessão se passar 5 min sem sinal.';

create or replace function public.app_sessao_avisar_saida(p_session_token uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid bigint := public.app_usuario_id();
  v_auth uuid := auth.uid();
  v_agora timestamptz := now();
  v_legada int := 0;
  v_canonica int := 0;
begin
  if p_session_token is null or (v_uid is null and v_auth is null) then
    return false;
  end if;

  if v_uid is not null then
    update public.tab_user_sessions
       set saida_avisada_em = v_agora
     where session_token = p_session_token
       and user_id = v_uid
       and status = 'active';
    get diagnostics v_legada = row_count;
  end if;

  update public.app_active_sessions
     set expires_at = least(expires_at, v_agora + interval '5 minutes')
   where client_instance_id = p_session_token
     and status = 'ACTIVE'
     and closed_at is null
     and expires_at > v_agora
     and (
       (v_auth is not null and auth_user_id is not distinct from v_auth)
       or (v_uid is not null and app_user_id is not distinct from v_uid)
     );
  get diagnostics v_canonica = row_count;

  return (v_legada + v_canonica) > 0;
end;
$function$;

revoke all on function public.app_sessao_avisar_saida(uuid) from public, anon;
grant execute on function public.app_sessao_avisar_saida(uuid) to authenticated;

-- Rotina: a cada 5 minutos, com o passo novo do aviso de saída.
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-sessoes-abandonadas';
    perform cron.schedule(
      'pp-sessoes-abandonadas',
      '*/5 * * * *',
      $cmd$
      update public.tab_user_sessions
         set status = 'closed', logout_at = last_activity_at
       where status = 'active' and logout_at is null
         and last_activity_at < now() - interval '2 hours';
      update public.tab_user_sessions
         set status = 'closed', logout_at = saida_avisada_em
       where status = 'active' and logout_at is null
         and saida_avisada_em is not null
         and saida_avisada_em < now() - interval '5 minutes'
         and last_activity_at <= saida_avisada_em;
      update public.app_active_sessions
         set status = 'EXPIRED', closed_at = expires_at
       where status = 'ACTIVE' and closed_at is null
         and expires_at <= now();
      $cmd$
    );
  end if;
end
$do$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_user_sessions' and column_name = 'saida_avisada_em') as coluna_existe,
  exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'app_sessao_avisar_saida') as funcao_existe,
  exists (select 1 from cron.job where jobname = 'pp-sessoes-abandonadas' and schedule = '*/5 * * * *') as rotina_a_cada_5_min;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- do $r$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule(jobid) from cron.job where jobname = 'pp-sessoes-abandonadas'; perform cron.schedule('pp-sessoes-abandonadas', '*/10 * * * *', $c$ update public.tab_user_sessions set status = 'closed', logout_at = last_activity_at where status = 'active' and logout_at is null and last_activity_at < now() - interval '2 hours'; update public.app_active_sessions set status = 'EXPIRED', closed_at = expires_at where status = 'ACTIVE' and closed_at is null and expires_at <= now(); $c$); end if; end $r$;
-- drop function if exists public.app_sessao_avisar_saida(uuid);
-- alter table public.tab_user_sessions drop column if exists saida_avisada_em;
