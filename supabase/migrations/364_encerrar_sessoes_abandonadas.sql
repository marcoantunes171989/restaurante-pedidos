-- ════════════════════════════════════════════════════════════
--  364 — Encerra sessões abandonadas e corrige "sessões hoje"
--
--  Escopo-release: hml
--  (só HML: PROD ainda não tem app_active_sessions, da migration 161; o executor de PROD
--  não deve rodar esta. Para PROD, adaptar a parte canônica antes de publicar.)
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização humana
--  explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  Problema (investigado em 22/12/2026 na HML): o app só avisa o servidor que a sessão acabou
--  quando o usuário clica em Sair. Quem fecha a aba, desliga o aparelho ou perde a conexão deixa a
--  linha "ativa" para sempre — 858 linhas em tab_user_sessions e 475 em app_active_sessions
--  (467 delas já vencidas). A sessão canônica só vira EXPIRED se o mesmo aparelho voltar e fizer o
--  heartbeat, e uma sessão abandonada nunca volta.
--
--  O que isto faz:
--   1) Rotina do pg_cron "pp-sessoes-abandonadas" (a cada 10 minutos), só SQL, sem função nova:
--      • tab_user_sessions: 'active' sem atividade há mais de 2 horas vira 'closed', com
--        logout_at = last_activity_at (a duração da sessão fica o tempo real de uso; o gatilho
--        trg_user_sessions_close_page_stays usa esse logout_at para fechar as permanências);
--      • app_active_sessions: 'ACTIVE' com expires_at vencido vira 'EXPIRED', com
--        closed_at = expires_at. É exatamente o que o heartbeat já faria sozinho
--        (app_canonical_session_heartbeat, migration 161), só que sem depender de o aparelho voltar.
--   2) Faz a mesma limpeza uma vez agora, para o passivo antigo.
--   3) app_sessoes_metricas: "sessões hoje" deixa de contar a linha de login por senha que fecha
--      em menos de 5 segundos (a passagem para a sessão da empresa). Cada login contava 2.
--
--  O que NÃO muda: usuários online (já exigem atividade nos últimos 2 min), a presença na lista de
--  sessões (calculada por tempo sem atividade), a prova de zero sessões da publicação
--  (app_canonical_session_zero_proof já separa vivas de vencidas), nenhuma regra de login, nenhuma
--  venda. Não cria função nova (não entra no inventário do write fence). Idempotente.
--
--  Dados fechados pela limpeza NÃO voltam com o rollback (eram sessões mortas); o rollback
--  desliga a rotina e restaura a versão anterior de app_sessoes_metricas.
-- ════════════════════════════════════════════════════════════

-- 1) Limpeza única do passivo (mesmo SQL da rotina).
update public.tab_user_sessions
   set status = 'closed',
       logout_at = last_activity_at
 where status = 'active'
   and logout_at is null
   and last_activity_at < now() - interval '2 hours';

update public.app_active_sessions
   set status = 'EXPIRED',
       closed_at = expires_at
 where status = 'ACTIVE'
   and closed_at is null
   and expires_at <= now();

-- 2) Rotina recorrente (só onde existe pg_cron).
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-sessoes-abandonadas';
    perform cron.schedule(
      'pp-sessoes-abandonadas',
      '*/10 * * * *',
      $cmd$
      update public.tab_user_sessions
         set status = 'closed', logout_at = last_activity_at
       where status = 'active' and logout_at is null
         and last_activity_at < now() - interval '2 hours';
      update public.app_active_sessions
         set status = 'EXPIRED', closed_at = expires_at
       where status = 'ACTIVE' and closed_at is null
         and expires_at <= now();
      $cmd$
    );
  end if;
end
$do$;

-- 3) "Sessões hoje" sem a linha de passagem do login por senha.
create or replace function public.app_sessoes_metricas(
  p_desde timestamp with time zone default null,
  p_ate timestamp with time zone default null,
  p_loja_id bigint default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_loja bigint := public.app_loja_id();
  v_super boolean := public.app_is_super();
  v_online int;
  v_hoje int;
  v_media_seg numeric;
  v_devices int;
  v_negados int;
  v_ini timestamptz := coalesce(p_desde, date_trunc('day', now()));
  v_fim timestamptz := coalesce(p_ate, now());
begin
  if not public.app_pode_controle_acessos() then
    raise exception 'forbidden';
  end if;

  select count(*)::int into v_online
  from public.tab_user_sessions s
  where s.status = 'active'
    and s.last_activity_at >= now() - interval '2 minutes'
    and (v_super or s.loja_id is not distinct from v_loja)
    and (p_loja_id is null or s.loja_id = p_loja_id);

  -- Cada login gravava 2 linhas: a de senha, fechada na hora, e a da empresa. Conta só a que fica.
  select count(*)::int into v_hoje
  from public.tab_user_sessions s
  where s.login_at >= date_trunc('day', now())
    and not (s.login_method = 'password' and s.status = 'closed' and s.logout_at is not null
             and s.logout_at - s.login_at < interval '5 seconds')
    and (v_super or s.loja_id is not distinct from v_loja)
    and (p_loja_id is null or s.loja_id = p_loja_id);

  select coalesce(avg(
    extract(epoch from (coalesce(s.logout_at, s.last_activity_at) - s.login_at))
  ), 0) into v_media_seg
  from public.tab_user_sessions s
  where s.login_at >= v_ini and s.login_at <= v_fim
    and (v_super or s.loja_id is not distinct from v_loja)
    and (p_loja_id is null or s.loja_id = p_loja_id);

  select count(distinct coalesce(s.device_type, '') || '|' || coalesce(s.os, '') || '|' || coalesce(s.browser, ''))::int
    into v_devices
  from public.tab_user_sessions s
  where s.login_at >= v_ini and s.login_at <= v_fim
    and (v_super or s.loja_id is not distinct from v_loja)
    and (p_loja_id is null or s.loja_id = p_loja_id);

  select count(*)::int into v_negados
  from public.tab_access_events e
  where e.event_type = 'LOGIN_DENIED'
    and e.created_at >= v_ini and e.created_at <= v_fim
    and (v_super or e.loja_id is not distinct from v_loja or e.loja_id is null)
    and (p_loja_id is null or e.loja_id = p_loja_id or e.loja_id is null);

  return jsonb_build_object(
    'online', v_online,
    'sessoes_hoje', v_hoje,
    'tempo_medio_seg', round(v_media_seg)::bigint,
    'dispositivos', v_devices,
    'acessos_negados', v_negados
  );
end;
$function$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado depois de aplicar: 0 | 0 | true.
select
  (select count(*) from public.tab_user_sessions where status = 'active' and last_activity_at < now() - interval '2 hours') as legado_abandonadas,
  (select count(*) from public.app_active_sessions where status = 'ACTIVE' and expires_at <= now()) as canonicas_vencidas,
  exists (select 1 from pg_extension where extname = 'pg_cron') as rotina_disponivel;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- do $r$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule(jobid) from cron.job where jobname = 'pp-sessoes-abandonadas'; end if; end $r$;
-- create or replace function public.app_sessoes_metricas(p_desde timestamp with time zone default null, p_ate timestamp with time zone default null, p_loja_id bigint default null) returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$ declare v_loja bigint := public.app_loja_id(); v_super boolean := public.app_is_super(); v_online int; v_hoje int; v_media_seg numeric; v_devices int; v_negados int; v_ini timestamptz := coalesce(p_desde, date_trunc('day', now())); v_fim timestamptz := coalesce(p_ate, now()); begin if not public.app_pode_controle_acessos() then raise exception 'forbidden'; end if; select count(*)::int into v_online from public.tab_user_sessions s where s.status = 'active' and s.last_activity_at >= now() - interval '2 minutes' and (v_super or s.loja_id is not distinct from v_loja) and (p_loja_id is null or s.loja_id = p_loja_id); select count(*)::int into v_hoje from public.tab_user_sessions s where s.login_at >= date_trunc('day', now()) and (v_super or s.loja_id is not distinct from v_loja) and (p_loja_id is null or s.loja_id = p_loja_id); select coalesce(avg(extract(epoch from (coalesce(s.logout_at, s.last_activity_at) - s.login_at))), 0) into v_media_seg from public.tab_user_sessions s where s.login_at >= v_ini and s.login_at <= v_fim and (v_super or s.loja_id is not distinct from v_loja) and (p_loja_id is null or s.loja_id = p_loja_id); select count(distinct coalesce(s.device_type, '') || '|' || coalesce(s.os, '') || '|' || coalesce(s.browser, ''))::int into v_devices from public.tab_user_sessions s where s.login_at >= v_ini and s.login_at <= v_fim and (v_super or s.loja_id is not distinct from v_loja) and (p_loja_id is null or s.loja_id = p_loja_id); select count(*)::int into v_negados from public.tab_access_events e where e.event_type = 'LOGIN_DENIED' and e.created_at >= v_ini and e.created_at <= v_fim and (v_super or e.loja_id is not distinct from v_loja or e.loja_id is null) and (p_loja_id is null or e.loja_id = p_loja_id or e.loja_id is null); return jsonb_build_object('online', v_online, 'sessoes_hoje', v_hoje, 'tempo_medio_seg', round(v_media_seg)::bigint, 'dispositivos', v_devices, 'acessos_negados', v_negados); end; $function$;
