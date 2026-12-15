-- ════════════════════════════════════════════════════════════
--  341 — Fecha dois acessos abertos demais no convênio
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    1. tab_clientes_vinculos (265) tinha política "using(true)" e grant para
--       anon: a chave pública bastava para ler, apagar ou criar vínculos de
--       qualquer loja. Passa a valer só para usuário logado, na própria loja.
--    2. app_convenio_dar_baixa (267) não conferia quem chamava: qualquer
--       usuário logado dava baixa no fechamento de outra loja. Passa a exigir
--       quem pode receber pagamento ou o gestor daquela loja.
--
--  Depende de 097, 118, 222, 265 e 267. Idempotente.
--
--  Rollback:
--    drop policy if exists clientes_vinculos_loja on public.tab_clientes_vinculos;
--    create policy "clientes_vinculos_all" on public.tab_clientes_vinculos for all using (true) with check (true);
--    grant select, insert, update, delete on public.tab_clientes_vinculos to anon;
--    create or replace function public.app_convenio_dar_baixa(p_fechamento_id bigint, p_data_baixa date default null)
--    returns void language plpgsql security definer set search_path = public as $$
--    declare v_data date := coalesce(p_data_baixa, current_date);
--    begin
--      update public.tab_fechamento_convenio set status = 'pago', pago_em = v_data::timestamptz
--       where id = p_fechamento_id and status = 'faturado';
--      if not found then raise exception 'fechamento_invalido'; end if;
--      update public.tab_lancamentos set status = 'pago', data_pagamento = v_data, atualizado_em = now()
--       where fechamento_convenio_id = p_fechamento_id;
--    end;
--    $$;
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_clientes_vinculos') is null
     or to_regprocedure('public.app_convenio_dar_baixa(bigint,date)') is null
     or to_regprocedure('public.app_pode_receber_pagamento(bigint)') is null
     or to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null then
    raise exception 'precheck 341: falta migration anterior (118/222/265/267); nada foi alterado.';
  end if;
end $$;

drop policy if exists "clientes_vinculos_all" on public.tab_clientes_vinculos;
drop policy if exists clientes_vinculos_loja on public.tab_clientes_vinculos;
create policy clientes_vinculos_loja on public.tab_clientes_vinculos for all to authenticated
  using ((select public.app_is_super()) or loja_id = (select public.app_loja_id()))
  with check (
    ((select public.app_is_super()) or loja_id = (select public.app_loja_id()))
    -- os dois clientes do vínculo precisam ser da mesma loja do vínculo
    and exists (select 1 from public.tab_clientes c where c.id = cliente_id and c.loja_id = tab_clientes_vinculos.loja_id)
    and exists (select 1 from public.tab_clientes c where c.id = parente_id and c.loja_id = tab_clientes_vinculos.loja_id)
  );
revoke all on public.tab_clientes_vinculos from anon, public;

create or replace function public.app_convenio_dar_baixa(p_fechamento_id bigint, p_data_baixa date default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_data date := coalesce(p_data_baixa, current_date);
  v_loja bigint;
begin
  select loja_id into v_loja from public.tab_fechamento_convenio where id = p_fechamento_id;
  if not found then raise exception 'fechamento_invalido'; end if;
  if not (coalesce(public.app_pode_receber_pagamento(v_loja), false)
          or coalesce(public.app_pp_gestor_da_loja(v_loja), false)) then
    raise exception 'forbidden';
  end if;

  update public.tab_fechamento_convenio
     set status = 'pago', pago_em = v_data::timestamptz
   where id = p_fechamento_id and status = 'faturado';
  if not found then raise exception 'fechamento_invalido'; end if;

  update public.tab_lancamentos
     set status = 'pago', data_pagamento = v_data, atualizado_em = now()
   where fechamento_convenio_id = p_fechamento_id;
end;
$$;

revoke all on function public.app_convenio_dar_baixa(bigint, date) from public, anon;
grant execute on function public.app_convenio_dar_baixa(bigint, date) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select
  not has_table_privilege('anon', 'public.tab_clientes_vinculos', 'select') as visitante_sem_acesso,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tab_clientes_vinculos' and policyname = 'clientes_vinculos_loja') as politica_por_loja;
