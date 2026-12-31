-- ════════════════════════════════════════════════════════════
--  418 — IBPT automático: a última tabela do estado vale por mais 30 dias enquanto não chega outra
--  Escopo-release: prod
--
--  A fonte gratuita da 413 pode demorar a publicar a tabela nova. Sem tolerância a nota sai sem os tributos
--  aproximados e o lojista não tem o que fazer. Aqui a tabela automática vencida continua valendo por 30 dias,
--  marcada com 'toleradaAte'. Só vale para a automática: token próprio e tabela importada não mudam.
--  Decisão do dono do sistema (31/12/2026). Publicar o site antes de aplicar: sem ele o cálculo ignora a marca.
--  Depende da 413. Só redefine três funções; pode rodar de novo.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   create or replace function public.app_fiscal_ibpt_auto_situacao(p_loja_id bigint)
--   returns jsonb language sql stable security definer set search_path = public as $$
--     select jsonb_build_object('uf', u.uf, 'versao', t.versao, 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY'), 'vencida', t.vigencia_fim < (now() at time zone 'America/Sao_Paulo')::date,
--            'recente', coalesce(t.erro is null and t.tentativa_em > now() - interval '10 minutes', false))
--       from (select public.app_fiscal_ibpt_uf_da_loja(p_loja_id) as uf) u left join public.fiscal_ibpt_auto t on t.uf = u.uf;
--   $$;
--   create or replace function public.app_fiscal_ibpt_auto_da_loja(p_loja_id bigint, p_ncms text[])
--   returns jsonb language sql stable security definer set search_path = public as $$
--     select jsonb_build_object(
--       'meta', jsonb_build_object('uf', t.uf, 'versao', t.versao, 'chave', '', 'fonte', coalesce(t.fonte, ''), 'vigenciaInicio', to_char(t.vigencia_inicio, 'DD/MM/YYYY'), 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY')),
--       'ncm', coalesce((select jsonb_object_agg(c, t.dados -> c) from (select distinct c from unnest(p_ncms) c) d where t.dados ? c), '{}'::jsonb))
--       from public.fiscal_ibpt_auto t
--      where t.uf = public.app_fiscal_ibpt_uf_da_loja(p_loja_id) and t.dados is not null
--        and (now() at time zone 'America/Sao_Paulo')::date between t.vigencia_inicio and t.vigencia_fim
--        and not exists (select 1 from public.loja_fiscal_ibpt i where i.loja_id = p_loja_id and not i.integrar);
--   $$;
--   create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
--   returns jsonb language plpgsql stable security definer set search_path = public as $$
--   declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[]; v_auto jsonb;
--   begin
--     if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
--     select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
--     if coalesce(i.integrar, true) then
--       v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
--       select jsonb_build_object('uf', u.uf, 'versao', t.versao, 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY'), 'vencida', t.vigencia_fim < (now() at time zone 'America/Sao_Paulo')::date,
--                'atualizadoEm', t.atualizado_em, 'consultadoEm', t.tentativa_em, 'erro', t.erro, 'emUso', cardinality(v_uso),
--                'faltando', case when t.dados is null then '[]'::jsonb else coalesce((select jsonb_agg(c) from unnest(v_uso) c where not t.dados ? c), '[]'::jsonb) end)
--         into v_auto from (select public.app_fiscal_ibpt_uf_da_loja(p_loja_id) as uf) u left join public.fiscal_ibpt_auto t on t.uf = u.uf;
--     end if;
--     if i.loja_id is null or not i.integrar or i.vault_secret_id is null then
--       return jsonb_build_object('ok', true, 'ligado', false, 'integrar', coalesce(i.integrar, true), 'temToken', i.vault_secret_id is not null, 'automatica', v_auto);
--     end if;
--     v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
--     select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
--     return jsonb_build_object('ok', true, 'ligado', true, 'integrar', true, 'temToken', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
--       'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
--       'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim', 'automatica', v_auto);
--   end;
--   $$;
--   notify pgrst, 'reload schema';

do $$
begin
  if to_regclass('public.fiscal_ibpt_auto') is null then
    raise exception 'precheck 418: aplique a migration 413 antes.';
  end if;
end $$;

-- Para o botão "Atualizar agora".
create or replace function public.app_fiscal_ibpt_auto_situacao(p_loja_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('uf', u.uf, 'versao', t.versao, 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY'), 'vencida', t.vigencia_fim < h.hoje,
           'toleradaAte', case when h.hoje > t.vigencia_fim and h.hoje <= t.vigencia_fim + 30 then to_char(t.vigencia_fim + 30, 'DD/MM/YYYY') end,
           'recente', coalesce(t.erro is null and t.tentativa_em > now() - interval '10 minutes', false))
    from (select public.app_fiscal_ibpt_uf_da_loja(p_loja_id) as uf) u
   cross join (select (now() at time zone 'America/Sao_Paulo')::date as hoje) h
    left join public.fiscal_ibpt_auto t on t.uf = u.uf;
$$;

-- Alíquotas dos NCM da venda. Nulo = loja em "Não", sem tabela ou vencida há mais de 30 dias.
create or replace function public.app_fiscal_ibpt_auto_da_loja(p_loja_id bigint, p_ncms text[])
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'meta', jsonb_build_object('uf', t.uf, 'versao', t.versao, 'chave', '', 'fonte', coalesce(t.fonte, ''), 'vigenciaInicio', to_char(t.vigencia_inicio, 'DD/MM/YYYY'), 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY'),
              'toleradaAte', case when h.hoje > t.vigencia_fim then to_char(t.vigencia_fim + 30, 'DD/MM/YYYY') end),
    'ncm', coalesce((select jsonb_object_agg(c, t.dados -> c) from (select distinct c from unnest(p_ncms) c) d where t.dados ? c), '{}'::jsonb))
    from public.fiscal_ibpt_auto t
   cross join (select (now() at time zone 'America/Sao_Paulo')::date as hoje) h
   where t.uf = public.app_fiscal_ibpt_uf_da_loja(p_loja_id) and t.dados is not null
     and h.hoje between t.vigencia_inicio and t.vigencia_fim + 30
     and not exists (select 1 from public.loja_fiscal_ibpt i where i.loja_id = p_loja_id and not i.integrar);
$$;

-- Resumo da tela (413) com a data até quando a vencida ainda é usada.
create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[]; v_auto jsonb; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
  if coalesce(i.integrar, true) then
    v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
    select jsonb_build_object('uf', u.uf, 'versao', t.versao, 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY'), 'vencida', t.vigencia_fim < v_hoje,
             'toleradaAte', case when v_hoje > t.vigencia_fim and v_hoje <= t.vigencia_fim + 30 then to_char(t.vigencia_fim + 30, 'DD/MM/YYYY') end,
             'atualizadoEm', t.atualizado_em, 'consultadoEm', t.tentativa_em, 'erro', t.erro, 'emUso', cardinality(v_uso),
             'faltando', case when t.dados is null then '[]'::jsonb else coalesce((select jsonb_agg(c) from unnest(v_uso) c where not t.dados ? c), '[]'::jsonb) end)
      into v_auto from (select public.app_fiscal_ibpt_uf_da_loja(p_loja_id) as uf) u left join public.fiscal_ibpt_auto t on t.uf = u.uf;
  end if;
  if i.loja_id is null or not i.integrar or i.vault_secret_id is null then
    return jsonb_build_object('ok', true, 'ligado', false, 'integrar', coalesce(i.integrar, true), 'temToken', i.vault_secret_id is not null, 'automatica', v_auto);
  end if;
  v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
  select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
  return jsonb_build_object('ok', true, 'ligado', true, 'integrar', true, 'temToken', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
    'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
    'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim', 'automatica', v_auto);
end;
$$;

notify pgrst, 'reload schema';
