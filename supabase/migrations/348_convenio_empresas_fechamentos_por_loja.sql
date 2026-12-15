-- ════════════════════════════════════════════════════════════════════════
--  348 — Convênio: empresas e fechamentos só da própria loja, só com login
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  O QUE FAZ
--    1. tab_empresas_convenio e tab_fechamento_convenio (258) tinham política
--       "using (true)" e grant para anon: a chave pública bastava para ler e
--       alterar empresas conveniadas e fechamentos de qualquer loja. Passam a
--       valer só para usuário logado, na própria loja (ou super).
--    2. app_convenio_gerar_fechamento (259) e app_convenio_fechamentos_mesclar
--       (263) não conferiam quem chamava: qualquer usuário logado fechava ou
--       mesclava o convênio de outra loja. Passam a exigir quem pode receber
--       pagamento ou o gestor daquela loja (mesma regra da 344). Os títulos
--       e fechamentos informados precisam ser da loja da empresa.
--
--  JÁ COBERTO FORA DAQUI: tab_clientes_vinculos e app_convenio_dar_baixa (341);
--  boleto e nota (344). app_convenio_boleto_confirmar_pagamento (259) já é só
--  do servidor. Funções 258/259/282/283 restantes já estão fechadas para anon.
--
--  Quem lia sem login: nada. O servidor (api/fiscal-emitir.js) lê o
--  fechamento com o token do usuário logado; o front só lê no painel logado.
--
--  Depende de 097, 118, 222, 258, 259 e 263. Idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_empresas_convenio') is null
     or to_regclass('public.tab_fechamento_convenio') is null
     or to_regprocedure('public.app_convenio_gerar_fechamento(bigint,bigint[])') is null
     or to_regprocedure('public.app_convenio_fechamentos_mesclar(bigint,bigint[])') is null
     or to_regprocedure('public.app_pode_receber_pagamento(bigint)') is null
     or to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null then
    raise exception 'precheck 348: falta migration anterior (118/222/258/259/263); nada foi alterado.';
  end if;
end $$;

-- ── 1. Tabelas: só logado, só a própria loja ────────────────────────────
drop policy if exists "empresas_convenio_all" on public.tab_empresas_convenio;
drop policy if exists empresas_convenio_loja on public.tab_empresas_convenio;
create policy empresas_convenio_loja on public.tab_empresas_convenio for all to authenticated
  using ((select public.app_is_super()) or loja_id = (select public.app_loja_id()))
  with check ((select public.app_is_super()) or loja_id = (select public.app_loja_id()));

drop policy if exists "fechamento_convenio_all" on public.tab_fechamento_convenio;
drop policy if exists fechamento_convenio_loja on public.tab_fechamento_convenio;
create policy fechamento_convenio_loja on public.tab_fechamento_convenio for all to authenticated
  using ((select public.app_is_super()) or loja_id = (select public.app_loja_id()))
  with check (
    ((select public.app_is_super()) or loja_id = (select public.app_loja_id()))
    -- o fechamento só aponta para empresa da mesma loja
    and exists (select 1 from public.tab_empresas_convenio e
                 where e.id = empresa_convenio_id and e.loja_id = tab_fechamento_convenio.loja_id)
  );

revoke all on public.tab_empresas_convenio from anon, public;
revoke all on public.tab_fechamento_convenio from anon, public;

-- ── 2. Gerar fechamento: confere a loja de quem chama (corpo da 259 + conferência) ──
create or replace function public.app_convenio_gerar_fechamento(p_empresa_id bigint, p_titulo_ids bigint[])
returns public.tab_fechamento_convenio
language plpgsql security definer set search_path = public as $$
declare
  v_qtd_invalida integer;
  v_total  numeric;
  v_ini    date;
  v_fim    date;
  v_loja   bigint;
  v_fech   public.tab_fechamento_convenio%rowtype;
begin
  if p_titulo_ids is null or cardinality(p_titulo_ids) = 0 then raise exception 'sem_titulos'; end if;

  select loja_id into v_loja from public.tab_empresas_convenio where id = p_empresa_id;
  if not found then raise exception 'titulo_invalido_para_fechamento'; end if;
  if not (coalesce(public.app_pode_receber_pagamento(v_loja), false)
          or coalesce(public.app_pp_gestor_da_loja(v_loja), false)) then
    raise exception 'forbidden';
  end if;

  perform 1 from public.tab_lancamentos l where l.id = any(p_titulo_ids) order by l.id for update;

  select count(*) into v_qtd_invalida
    from public.tab_lancamentos l
   where l.id = any(p_titulo_ids)
     and (l.empresa_convenio_id is distinct from p_empresa_id or l.loja_id is distinct from v_loja
          or l.status <> 'pendente' or l.fechamento_convenio_id is not null);
  if v_qtd_invalida > 0 then raise exception 'titulo_invalido_para_fechamento'; end if;

  select sum(l.valor), min(l.data), max(l.data)
    into v_total, v_ini, v_fim
    from public.tab_lancamentos l
   where l.id = any(p_titulo_ids);
  if coalesce(v_total, 0) <= 0 then raise exception 'sem_titulos'; end if;

  insert into public.tab_fechamento_convenio (loja_id, empresa_convenio_id, periodo_inicio, periodo_fim, valor_total, vencimento, criado_por)
  values (v_loja, p_empresa_id, v_ini, v_fim, v_total, public.app_pp_vencimento_convenio(p_empresa_id, v_fim), auth.uid())
  returning * into v_fech;

  update public.tab_lancamentos set fechamento_convenio_id = v_fech.id, atualizado_em = now()
   where id = any(p_titulo_ids);

  return v_fech;
end;
$$;
revoke all on function public.app_convenio_gerar_fechamento(bigint, bigint[]) from public, anon;
grant execute on function public.app_convenio_gerar_fechamento(bigint, bigint[]) to authenticated;

-- ── 3. Mesclar fechamentos: mesma conferência (corpo da 263 + conferência) ──
create or replace function public.app_convenio_fechamentos_mesclar(p_empresa_id bigint, p_fechamento_ids bigint[])
returns public.tab_fechamento_convenio
language plpgsql security definer set search_path = public as $$
declare
  v_ids bigint[];
  v_qtd_pedida integer;
  v_qtd_encontrada integer;
  v_qtd_invalida integer;
  v_total numeric;
  v_ini date;
  v_fim date;
  v_venc date;
  v_loja bigint;
  v_novo public.tab_fechamento_convenio%rowtype;
begin
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_fechamento_ids, '{}'::bigint[])) x where x is not null;
  v_qtd_pedida := coalesce(cardinality(v_ids), 0);
  if v_qtd_pedida < 2 then
    raise exception 'selecione_pelo_menos_2_fechamentos';
  end if;

  select loja_id into v_loja from public.tab_empresas_convenio where id = p_empresa_id;
  if not found then raise exception 'fechamento_invalido_para_mesclar'; end if;
  if not (coalesce(public.app_pode_receber_pagamento(v_loja), false)
          or coalesce(public.app_pp_gestor_da_loja(v_loja), false)) then
    raise exception 'forbidden';
  end if;

  -- Trava os fechamentos até o fim: duas telas não mesclam o mesmo fechamento ao mesmo tempo.
  perform 1 from public.tab_fechamento_convenio f where f.id = any(v_ids) order by f.id for update;

  select count(*) into v_qtd_encontrada from public.tab_fechamento_convenio f where f.id = any(v_ids);
  if v_qtd_encontrada <> v_qtd_pedida then
    raise exception 'fechamento_nao_encontrado';
  end if;

  select count(*) into v_qtd_invalida
    from public.tab_fechamento_convenio f
   where f.id = any(v_ids)
     and (f.empresa_convenio_id is distinct from p_empresa_id
          or f.loja_id is distinct from v_loja
          or f.status <> 'faturado'
          or f.documento_fiscal_id is not null
          or f.boleto_status <> 'nao_emitido');
  if v_qtd_invalida > 0 then
    raise exception 'fechamento_invalido_para_mesclar';
  end if;

  select sum(f.valor_total), min(f.periodo_inicio), max(f.periodo_fim), min(f.vencimento)
    into v_total, v_ini, v_fim, v_venc
    from public.tab_fechamento_convenio f
   where f.id = any(v_ids);

  insert into public.tab_fechamento_convenio (loja_id, empresa_convenio_id, periodo_inicio, periodo_fim, valor_total, vencimento, criado_por)
  values (v_loja, p_empresa_id, v_ini, v_fim, v_total, v_venc, auth.uid())
  returning * into v_novo;

  update public.tab_lancamentos set fechamento_convenio_id = v_novo.id, atualizado_em = now()
   where fechamento_convenio_id = any(v_ids);

  delete from public.tab_fechamento_convenio where id = any(v_ids);

  return v_novo;
end;
$$;
revoke all on function public.app_convenio_fechamentos_mesclar(bigint, bigint[]) from public, anon;
grant execute on function public.app_convenio_fechamentos_mesclar(bigint, bigint[]) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true | true
select
  not has_table_privilege('anon', 'public.tab_empresas_convenio', 'select') as empresas_sem_visitante,
  not has_table_privilege('anon', 'public.tab_fechamento_convenio', 'select') as fechamento_sem_visitante,
  (select p.prosrc like '%forbidden%' from pg_proc p where p.oid = 'public.app_convenio_gerar_fechamento(bigint,bigint[])'::regprocedure) as gerar_confere_loja,
  (select p.prosrc like '%forbidden%' from pg_proc p where p.oid = 'public.app_convenio_fechamentos_mesclar(bigint,bigint[])'::regprocedure) as mesclar_confere_loja;

-- Rollback:
-- drop policy if exists empresas_convenio_loja on public.tab_empresas_convenio;
-- create policy "empresas_convenio_all" on public.tab_empresas_convenio for all using (true) with check (true);
-- drop policy if exists fechamento_convenio_loja on public.tab_fechamento_convenio;
-- create policy "fechamento_convenio_all" on public.tab_fechamento_convenio for all using (true) with check (true);
-- grant select, insert, update, delete on public.tab_empresas_convenio to anon;
-- grant select, insert, update, delete on public.tab_fechamento_convenio to anon;
-- create or replace function public.app_convenio_gerar_fechamento(p_empresa_id bigint, p_titulo_ids bigint[])
-- returns public.tab_fechamento_convenio
-- language plpgsql security definer set search_path = public as $$
-- declare
--   v_qtd_invalida integer;
--   v_total  numeric;
--   v_ini    date;
--   v_fim    date;
--   v_loja   bigint;
--   v_fech   public.tab_fechamento_convenio%rowtype;
-- begin
--   if p_titulo_ids is null or cardinality(p_titulo_ids) = 0 then raise exception 'sem_titulos'; end if;
--   perform 1 from public.tab_lancamentos l where l.id = any(p_titulo_ids) order by l.id for update;
--
--   select count(*) into v_qtd_invalida
--     from public.tab_lancamentos l
--    where l.id = any(p_titulo_ids)
--      and (l.empresa_convenio_id is distinct from p_empresa_id or l.status <> 'pendente' or l.fechamento_convenio_id is not null);
--   if v_qtd_invalida > 0 then raise exception 'titulo_invalido_para_fechamento'; end if;
--
--   select sum(l.valor), min(l.data), max(l.data), max(l.loja_id)
--     into v_total, v_ini, v_fim, v_loja
--     from public.tab_lancamentos l
--    where l.id = any(p_titulo_ids);
--   if coalesce(v_total, 0) <= 0 then raise exception 'sem_titulos'; end if;
--
--   insert into public.tab_fechamento_convenio (loja_id, empresa_convenio_id, periodo_inicio, periodo_fim, valor_total, vencimento, criado_por)
--   values (v_loja, p_empresa_id, v_ini, v_fim, v_total, public.app_pp_vencimento_convenio(p_empresa_id, v_fim), auth.uid())
--   returning * into v_fech;
--
--   update public.tab_lancamentos set fechamento_convenio_id = v_fech.id, atualizado_em = now()
--    where id = any(p_titulo_ids);
--
--   return v_fech;
-- end;
-- $$;
-- create or replace function public.app_convenio_fechamentos_mesclar(p_empresa_id bigint, p_fechamento_ids bigint[])
-- returns public.tab_fechamento_convenio
-- language plpgsql security definer set search_path = public as $$
-- declare
--   v_ids bigint[];
--   v_qtd_pedida integer;
--   v_qtd_encontrada integer;
--   v_qtd_invalida integer;
--   v_total numeric;
--   v_ini date;
--   v_fim date;
--   v_venc date;
--   v_loja bigint;
--   v_novo public.tab_fechamento_convenio%rowtype;
-- begin
--   select array_agg(distinct x) into v_ids from unnest(coalesce(p_fechamento_ids, '{}'::bigint[])) x where x is not null;
--   v_qtd_pedida := coalesce(cardinality(v_ids), 0);
--   if v_qtd_pedida < 2 then
--     raise exception 'selecione_pelo_menos_2_fechamentos';
--   end if;
--
--   perform 1 from public.tab_fechamento_convenio f where f.id = any(v_ids) order by f.id for update;
--
--   select count(*) into v_qtd_encontrada from public.tab_fechamento_convenio f where f.id = any(v_ids);
--   if v_qtd_encontrada <> v_qtd_pedida then
--     raise exception 'fechamento_nao_encontrado';
--   end if;
--
--   select count(*) into v_qtd_invalida
--     from public.tab_fechamento_convenio f
--    where f.id = any(v_ids)
--      and (f.empresa_convenio_id is distinct from p_empresa_id
--           or f.status <> 'faturado'
--           or f.documento_fiscal_id is not null
--           or f.boleto_status <> 'nao_emitido');
--   if v_qtd_invalida > 0 then
--     raise exception 'fechamento_invalido_para_mesclar';
--   end if;
--
--   select sum(f.valor_total), min(f.periodo_inicio), max(f.periodo_fim), min(f.vencimento), max(f.loja_id)
--     into v_total, v_ini, v_fim, v_venc, v_loja
--     from public.tab_fechamento_convenio f
--    where f.id = any(v_ids);
--
--   insert into public.tab_fechamento_convenio (loja_id, empresa_convenio_id, periodo_inicio, periodo_fim, valor_total, vencimento, criado_por)
--   values (v_loja, p_empresa_id, v_ini, v_fim, v_total, v_venc, auth.uid())
--   returning * into v_novo;
--
--   update public.tab_lancamentos set fechamento_convenio_id = v_novo.id, atualizado_em = now()
--    where fechamento_convenio_id = any(v_ids);
--
--   delete from public.tab_fechamento_convenio where id = any(v_ids);
--
--   return v_novo;
-- end;
-- $$;
-- grant execute on function public.app_convenio_gerar_fechamento(bigint, bigint[]) to authenticated;
-- grant execute on function public.app_convenio_fechamentos_mesclar(bigint, bigint[]) to authenticated;
