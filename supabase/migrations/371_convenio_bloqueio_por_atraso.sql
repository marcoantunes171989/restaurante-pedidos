-- ════════════════════════════════════════════════════════════
--  371 — Convênio: todo lote vencido bloqueia novas vendas
--
--  Antes (259/282) só bloqueava o lote com boleto emitido. Cobrando por Pix ou
--  manualmente, a empresa continuava comprando. Agora basta o lote estar
--  faturado e vencido além da carência da empresa. Dar baixa libera.
--  "Hoje" no fuso de São Paulo. Idempotente. Não altera dados.
-- ════════════════════════════════════════════════════════════

create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.tab_fechamento_convenio f
      join public.tab_empresas_convenio e on e.id = f.empresa_convenio_id
     where f.empresa_convenio_id = p_empresa_id
       and f.status = 'faturado'
       and f.vencimento is not null
       and f.vencimento + coalesce(e.bloquear_apos_dias_vencido, 0) < (now() at time zone 'America/Sao_Paulo')::date
  );
$$;
revoke all on function public.app_convenio_empresa_bloqueada(bigint) from public, anon;
grant execute on function public.app_convenio_empresa_bloqueada(bigint) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true
select (select p.prosrc not like '%boleto_status%' from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname = 'app_convenio_empresa_bloqueada' limit 1) as bloqueia_sem_boleto;

-- Rollback:
-- create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
-- returns boolean language sql stable security definer set search_path = public as $$
--   select exists (select 1 from public.tab_fechamento_convenio f
--     join public.tab_empresas_convenio e on e.id = f.empresa_convenio_id
--    where f.empresa_convenio_id = p_empresa_id and f.status = 'faturado' and f.boleto_status in ('emitido', 'vencido')
--      and f.vencimento is not null and f.vencimento + coalesce(e.bloquear_apos_dias_vencido, 0) < current_date);
-- $$;
