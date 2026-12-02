-- ════════════════════════════════════════════════════════════════════════
--  261_convenio_nota_individual_fix_coluna.sql — corrige a coluna usada
--  para vincular a nota individual ao título de convênio
--
--  BUG encontrado testando em HML (260): app_convenio_titulo_vincular_nota
--  tentava gravar o mesmo documento_fiscal_id da nota individual na linha do
--  TÍTULO de convênio — mas essa coluna já é usada, com índice único parcial
--  (uq_lancamentos_documento_fiscal, 258/197), pelo lançamento que o sistema
--  gera AUTOMATICAMENTE para toda nota fiscal autorizada (1 nota = 1
--  lançamento). A venda de convênio com NFC-e individual gera DOIS
--  lançamentos (o automático da nota + o título do convênio) — tentar marcar
--  o mesmo documento_fiscal_id nos dois sempre falha com 23505 (duplicate
--  key). Corrige usando uma coluna PRÓPRIA (nota_individual_id, sem
--  constraint de unicidade) só para o título referenciar a nota, sem
--  disputar o índice único da 197/258.
--
--  Requer a 260. Tudo aditivo e idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regprocedure('public.app_convenio_titulo_vincular_nota(bigint, uuid)') is null then
    raise exception 'precheck 261: falta a migration 260 (NF-e individual no Convênio); nada foi alterado.';
  end if;
end $$;

alter table public.tab_lancamentos
  add column if not exists nota_individual_id uuid;

create or replace function public.app_convenio_titulo_vincular_nota(p_titulo_id bigint, p_documento_fiscal_id uuid)
returns public.tab_lancamentos
language plpgsql security definer set search_path = public as $$
declare
  v_lanc public.tab_lancamentos%rowtype;
begin
  update public.tab_lancamentos
     set nota_individual_id = p_documento_fiscal_id, atualizado_em = now()
   where id = p_titulo_id and empresa_convenio_id is not null and nota_individual_id is null
  returning * into v_lanc;
  if v_lanc.id is null then raise exception 'titulo_invalido_ou_ja_vinculado'; end if;
  return v_lanc;
end;
$$;
revoke all on function public.app_convenio_titulo_vincular_nota(bigint, uuid) from public, anon;
grant execute on function public.app_convenio_titulo_vincular_nota(bigint, uuid) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select
  (select count(*) > 0 from information_schema.columns where table_schema = 'public' and table_name = 'tab_lancamentos' and column_name = 'nota_individual_id') as tem_coluna_propria,
  (select p.prosrc like '%nota_individual_id%' and p.prosrc not like '%set documento_fiscal_id = p_documento_fiscal_id%'
     from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'app_convenio_titulo_vincular_nota' limit 1) as usa_coluna_propria;

-- Rollback:
-- alter table public.tab_lancamentos drop column if exists nota_individual_id;

-- Restaura app_convenio_titulo_vincular_nota da 260 (grava em documento_fiscal_id) —
-- copiar o CREATE OR REPLACE FUNCTION da 260_convenio_nota_individual.sql e executar aqui, se precisar.
