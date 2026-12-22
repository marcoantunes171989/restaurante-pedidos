-- ════════════════════════════════════════════════════════════════════════
--  SÓ HOMOLOGAÇÃO (zzixvyspwszewhxzusot) — desfaz a regra de bloqueio do ajuste 1
--  As 10 colunas ficam (são inofensivas e apagá-las perderia o que foi cadastrado).
-- ════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '5s';

do $amb$
begin
  if not exists (select 1 from pg_proc where proname = 'app_assert_business_write_allowed' and pronamespace = 'public'::regnamespace) then
    raise exception 'Este script é só para a HOMOLOGAÇÃO. Este banco não é o de homologação. Nada foi alterado.';
  end if;
end $amb$;

do $pre$
declare v text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into v from pg_proc p where p.oid = to_regprocedure('public.app_convenio_empresa_bloqueada(bigint)');
  if v is null or v not in ('12b7452ac265da9de5164508a3f6eccb', '8cc7ef89cdb690058845a8efdd8f905b') then
    raise exception 'A função public.app_convenio_empresa_bloqueada mudou desde a conferência (%). Nada foi alterado.', coalesce(v, 'ausente');
  end if;
end $pre$;

CREATE OR REPLACE FUNCTION public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.tab_fechamento_convenio f
     where f.empresa_convenio_id = p_empresa_id
       and f.status = 'faturado'
       and f.boleto_status in ('emitido', 'vencido')
       and f.vencimento is not null
       and f.vencimento < current_date
  );
$function$;
revoke all on function public.app_convenio_empresa_bloqueada(bigint) from public, anon;
grant execute on function public.app_convenio_empresa_bloqueada(bigint) to authenticated;

notify pgrst, 'reload schema';
commit;

-- Conferência. Esperado: 10 | false
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'tab_empresas_convenio'
          and column_name in ('email_nfe','natureza_cfop_padrao','limite_cliente_padrao','forma_cobranca','desconto_percentual',
                              'bloquear_apos_dias_vencido','identificacao_pdv','imprimir_comprovante','enviar_extrato_mensal','aceitar_taxa_servico')) as campos,
       (select prosrc like '%bloquear_apos_dias_vencido%' from pg_proc where oid = 'public.app_convenio_empresa_bloqueada(bigint)'::regprocedure) as usa_carencia;
