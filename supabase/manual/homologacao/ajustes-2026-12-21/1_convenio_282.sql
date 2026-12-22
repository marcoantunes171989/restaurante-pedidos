-- ════════════════════════════════════════════════════════════════════════
--  SÓ HOMOLOGAÇÃO (zzixvyspwszewhxzusot) — Convênio: campos e carência por empresa (migration 282)
--  Só acrescenta colunas e troca uma função de leitura. Pode rodar de novo.
--  Desfazer: 1_desfazer.sql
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

do $$ begin
  if to_regclass('public.tab_empresas_convenio') is null
     or to_regprocedure('public.app_convenio_empresa_bloqueada(bigint)') is null then
    raise exception 'precheck 282: falta a migration 258/259 (Convênio); nada foi alterado.';
  end if;
end $$;

alter table public.tab_empresas_convenio
  add column if not exists email_nfe                  text,
  add column if not exists natureza_cfop_padrao        text,
  add column if not exists limite_cliente_padrao       numeric,
  add column if not exists forma_cobranca              text not null default 'boleto'
    check (forma_cobranca in ('boleto', 'pix', 'manual')),
  add column if not exists desconto_percentual         numeric not null default 0
    check (desconto_percentual >= 0 and desconto_percentual <= 100),
  add column if not exists bloquear_apos_dias_vencido  int not null default 0
    check (bloquear_apos_dias_vencido >= 0),
  add column if not exists identificacao_pdv           text not null default 'telefone'
    check (identificacao_pdv in ('telefone', 'cpf_pin')),
  add column if not exists imprimir_comprovante        boolean not null default true,
  add column if not exists enviar_extrato_mensal       boolean not null default false,
  add column if not exists aceitar_taxa_servico        boolean not null default false;

-- ── Bloqueio de inadimplência com carência configurável por empresa ────
-- Mesma ideia da 259 (boleto faturado + vencido bloqueia Convênio), só que
-- agora "vencido" considera a carência da própria empresa, não mais 0 dias fixos.
create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.tab_fechamento_convenio f
      join public.tab_empresas_convenio e on e.id = f.empresa_convenio_id
     where f.empresa_convenio_id = p_empresa_id
       and f.status = 'faturado'
       and f.boleto_status in ('emitido', 'vencido')
       and f.vencimento is not null
       and f.vencimento + coalesce(e.bloquear_apos_dias_vencido, 0) < current_date
  );
$$;
revoke all on function public.app_convenio_empresa_bloqueada(bigint) from public, anon;
grant execute on function public.app_convenio_empresa_bloqueada(bigint) to authenticated;

notify pgrst, 'reload schema';
commit;

-- Conferência. Esperado: 10 | true
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'tab_empresas_convenio'
          and column_name in ('email_nfe','natureza_cfop_padrao','limite_cliente_padrao','forma_cobranca','desconto_percentual',
                              'bloquear_apos_dias_vencido','identificacao_pdv','imprimir_comprovante','enviar_extrato_mensal','aceitar_taxa_servico')) as campos,
       (select prosrc like '%bloquear_apos_dias_vencido%' from pg_proc where oid = 'public.app_convenio_empresa_bloqueada(bigint)'::regprocedure) as usa_carencia;
