-- ════════════════════════════════════════════════════════════
--  235 — Métricas do banco para o Monitoramento do Banco (admin).
--
--  Roda em AMBOS os bancos (HML e PROD) — cada ambiente só mostra os
--  próprios dados (mais simples e mais seguro que um ambiente ler o
--  outro): o servidor de cada site chama esta função no PRÓPRIO projeto,
--  com a própria service_role. Nenhum cliente, nem autenticado, alcança
--  esta função — só o servidor (SUPABASE_SERVICE_ROLE_KEY).
--
--  Só leitura: tamanho do banco, conexões, nº de tabelas, uptime do
--  Postgres e usuários online (mesma regra já usada em 172/173/174 —
--  sessão ativa nos últimos 2 min, sem contar super admin).
--
--  Idempotente.
--
--  Rollback:
--    drop function if exists public.app_db_metricas();
-- ════════════════════════════════════════════════════════════

create or replace function public.app_db_metricas()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tamanho_bytes bigint;
  v_conexoes_ativas integer;
  v_conexoes_max integer;
  v_tabelas integer;
  v_uptime_segundos numeric;
  v_usuarios_online integer;
begin
  select pg_database_size(current_database()) into v_tamanho_bytes;
  select count(*) into v_conexoes_ativas from pg_stat_activity where datname = current_database();
  select setting::integer into v_conexoes_max from pg_settings where name = 'max_connections';
  select count(*) into v_tabelas from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE';
  select extract(epoch from (now() - pg_postmaster_start_time())) into v_uptime_segundos;
  select count(*) into v_usuarios_online
    from public.tab_user_sessions
    where status = 'active' and last_activity_at >= now() - interval '2 minutes';

  return jsonb_build_object(
    'ok', true,
    'tamanhoBytes', v_tamanho_bytes,
    'conexoesAtivas', v_conexoes_ativas,
    'conexoesMax', v_conexoes_max,
    'tabelas', v_tabelas,
    'uptimeSegundos', round(v_uptime_segundos),
    'usuariosOnline', v_usuarios_online,
    'medidoEm', now()
  );
end;
$$;

revoke all on function public.app_db_metricas() from public, anon, authenticated;
grant execute on function public.app_db_metricas() to service_role;
