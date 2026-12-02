-- ════════════════════════════════════════════════════════════
--  263 — Mescla fechamentos de Convênio num só (uma NF-e p/ vários cupons)
--
--  Motivo: um fechamento, depois de gerado, é uma unidade fechada — a NF-e
--  consolidada (emitirNfeFechamento) sempre soma todos os títulos DAQUELE
--  fechamento, nunca de fechamentos diferentes. Se o lojista fechar títulos
--  separadamente (1 por 1, antes de perceber que podia juntar todos numa
--  seleção só em "Títulos em aberto"), fica preso com N fechamentos
--  pequenos, cada um exigindo uma NF-e própria — sem forma de juntá-los
--  depois. Esta migration cria a RPC que resolve isso.
--
--  app_convenio_fechamentos_mesclar(p_empresa_id, p_fechamento_ids):
--  junta 2+ fechamentos "faturado" (ainda sem NF-e) da MESMA empresa num
--  fechamento novo — soma os valores, usa o período mais abrangente (min
--  período_inicio / max período_fim) e o vencimento mais cedo, reaponta
--  TODOS os títulos dos fechamentos antigos pro novo, e apaga os antigos.
--  Mescla o fechamento INTEIRO (nunca título a título) — mais simples e
--  seguro: não precisa decidir o que fazer com um título "deixado de fora"
--  de um fechamento que tinha mais de um.
--
--  Trava (fail-closed): recusa qualquer fechamento que não seja da empresa
--  informada, que já tenha NF-e (documento_fiscal_id) ou boleto emitido
--  (boleto_status <> 'nao_emitido'), ou que já esteja pago/cancelado — só
--  mescla fechamentos "faturado", sem NF-e e sem boleto, exatamente o
--  estado que a tela mostra como "NF-e pendente de emissão".
--
--  Requer a 259 (boleto_status existe). Tudo aditivo e idempotente.
--  Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).
-- ════════════════════════════════════════════════════════════

do $$ begin
  if to_regprocedure('public.app_convenio_dar_baixa(bigint)') is null
     or to_regprocedure('public.app_convenio_registrar_boleto(bigint, text, text, text, text, date)') is null then
    raise exception 'precheck 263: falta a migration 258/259 (Convênio); nada foi alterado.';
  end if;
end $$;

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
          or f.status <> 'faturado'
          or f.documento_fiscal_id is not null
          or f.boleto_status <> 'nao_emitido');
  if v_qtd_invalida > 0 then
    raise exception 'fechamento_invalido_para_mesclar';
  end if;

  select sum(f.valor_total), min(f.periodo_inicio), max(f.periodo_fim), min(f.vencimento), max(f.loja_id)
    into v_total, v_ini, v_fim, v_venc, v_loja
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

-- Conferência (não altera nada). Esperado: true
select has_function_privilege('authenticated', 'public.app_convenio_fechamentos_mesclar(bigint, bigint[])', 'execute') as navegador_pode_mesclar;

-- Rollback:
-- drop function if exists public.app_convenio_fechamentos_mesclar(bigint, bigint[]);
