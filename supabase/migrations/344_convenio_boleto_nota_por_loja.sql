-- ════════════════════════════════════════════════════════════════════════
--  344 — Boleto e nota do convênio só na própria loja
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  O QUE FAZ
--    app_convenio_registrar_boleto (259) e app_convenio_titulo_vincular_nota
--    (261) não conferiam quem chamava: qualquer usuário logado mexia no
--    fechamento ou no título de outra loja. Passam a exigir quem pode receber
--    pagamento ou o gestor daquela loja (mesma regra da 341 para a baixa).
--    A nota vinculada também precisa ser da loja do título.
--
--  Depende de 118, 175, 222, 259 e 261. Idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regprocedure('public.app_convenio_registrar_boleto(bigint,text,text,text,text,date)') is null
     or to_regprocedure('public.app_convenio_titulo_vincular_nota(bigint,uuid)') is null
     or to_regclass('public.loja_fiscal_documento') is null
     or to_regprocedure('public.app_pode_receber_pagamento(bigint)') is null
     or to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null then
    raise exception 'precheck 344: falta migration anterior (118/175/222/259/261); nada foi alterado.';
  end if;
end $$;

create or replace function public.app_convenio_registrar_boleto(
  p_fechamento_id bigint, p_boleto_id text, p_boleto_url text,
  p_linha_digitavel text default null, p_codigo_barras text default null, p_vencimento date default null
) returns public.tab_fechamento_convenio
language plpgsql security definer set search_path = public as $$
declare
  v_fech public.tab_fechamento_convenio%rowtype;
  v_loja bigint;
begin
  select loja_id into v_loja from public.tab_fechamento_convenio where id = p_fechamento_id;
  if not found then raise exception 'fechamento_invalido'; end if;
  if not (coalesce(public.app_pode_receber_pagamento(v_loja), false)
          or coalesce(public.app_pp_gestor_da_loja(v_loja), false)) then
    raise exception 'forbidden';
  end if;

  update public.tab_fechamento_convenio
     set boleto_id = p_boleto_id, boleto_url = p_boleto_url, boleto_linha_digitavel = p_linha_digitavel,
         boleto_codigo_barras = p_codigo_barras, boleto_status = 'emitido', boleto_emitido_em = now(),
         vencimento = coalesce(p_vencimento, vencimento)
   where id = p_fechamento_id and status = 'faturado'
  returning * into v_fech;
  if v_fech.id is null then raise exception 'fechamento_invalido'; end if;
  return v_fech;
end;
$$;

create or replace function public.app_convenio_titulo_vincular_nota(p_titulo_id bigint, p_documento_fiscal_id uuid)
returns public.tab_lancamentos
language plpgsql security definer set search_path = public as $$
declare
  v_lanc public.tab_lancamentos%rowtype;
  v_loja bigint;
begin
  select loja_id into v_loja from public.tab_lancamentos where id = p_titulo_id and empresa_convenio_id is not null;
  if not found then raise exception 'titulo_invalido_ou_ja_vinculado'; end if;
  if not (coalesce(public.app_pode_receber_pagamento(v_loja), false)
          or coalesce(public.app_pp_gestor_da_loja(v_loja), false)) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.loja_fiscal_documento d where d.id = p_documento_fiscal_id and d.loja_id = v_loja) then
    raise exception 'documento_invalido';
  end if;

  update public.tab_lancamentos
     set nota_individual_id = p_documento_fiscal_id, atualizado_em = now()
   where id = p_titulo_id and empresa_convenio_id is not null and nota_individual_id is null
  returning * into v_lanc;
  if v_lanc.id is null then raise exception 'titulo_invalido_ou_ja_vinculado'; end if;
  return v_lanc;
end;
$$;

revoke all on function public.app_convenio_registrar_boleto(bigint, text, text, text, text, date) from public, anon;
grant execute on function public.app_convenio_registrar_boleto(bigint, text, text, text, text, date) to authenticated;
revoke all on function public.app_convenio_titulo_vincular_nota(bigint, uuid) from public, anon;
grant execute on function public.app_convenio_titulo_vincular_nota(bigint, uuid) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select
  (select p.prosrc like '%forbidden%' from pg_proc p where p.oid = 'public.app_convenio_registrar_boleto(bigint,text,text,text,text,date)'::regprocedure) as boleto_confere_loja,
  (select p.prosrc like '%documento_invalido%' from pg_proc p where p.oid = 'public.app_convenio_titulo_vincular_nota(bigint,uuid)'::regprocedure) as nota_confere_loja;

-- Rollback:
-- create or replace function public.app_convenio_registrar_boleto(
--   p_fechamento_id bigint, p_boleto_id text, p_boleto_url text,
--   p_linha_digitavel text default null, p_codigo_barras text default null, p_vencimento date default null
-- ) returns public.tab_fechamento_convenio
-- language plpgsql security definer set search_path = public as $$
-- declare
--   v_fech public.tab_fechamento_convenio%rowtype;
-- begin
--   update public.tab_fechamento_convenio
--      set boleto_id = p_boleto_id, boleto_url = p_boleto_url, boleto_linha_digitavel = p_linha_digitavel,
--          boleto_codigo_barras = p_codigo_barras, boleto_status = 'emitido', boleto_emitido_em = now(),
--          vencimento = coalesce(p_vencimento, vencimento)
--    where id = p_fechamento_id and status = 'faturado'
--   returning * into v_fech;
--   if v_fech.id is null then raise exception 'fechamento_invalido'; end if;
--   return v_fech;
-- end;
-- $$;
-- create or replace function public.app_convenio_titulo_vincular_nota(p_titulo_id bigint, p_documento_fiscal_id uuid)
-- returns public.tab_lancamentos
-- language plpgsql security definer set search_path = public as $$
-- declare
--   v_lanc public.tab_lancamentos%rowtype;
-- begin
--   update public.tab_lancamentos
--      set nota_individual_id = p_documento_fiscal_id, atualizado_em = now()
--    where id = p_titulo_id and empresa_convenio_id is not null and nota_individual_id is null
--   returning * into v_lanc;
--   if v_lanc.id is null then raise exception 'titulo_invalido_ou_ja_vinculado'; end if;
--   return v_lanc;
-- end;
-- $$;
