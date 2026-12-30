-- ════════════════════════════════════════════════════════════
--  410 — Integração com a tabela IBPT em "Sim" por padrão
--  Escopo-release: prod
--
--  Toda loja, atual ou nova, já aparece em "Sim" sem precisar marcar. Só fica em "Não" quem escolher "Não".
--  O token continua sendo de cada CNPJ: enquanto ele faltar, nada é consultado e a nota usa a tabela do estado.
--  Apagar o token deixa a loja em "Não" (antes a linha sumia e ela voltaria para o padrão).
--  Depende da 406. Não cria linha para as lojas, não altera produto nem nota. Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
--   returns jsonb language plpgsql stable security definer set search_path = public as $$
--   declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[];
--   begin
--     if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
--     select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
--     if not found or not i.integrar or i.vault_secret_id is null then
--       return jsonb_build_object('ok', true, 'ligado', false, 'integrar', coalesce(i.integrar, false), 'temToken', i.vault_secret_id is not null);
--     end if;
--     v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
--     v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
--     select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
--     return jsonb_build_object('ok', true, 'ligado', true, 'integrar', true, 'temToken', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
--       'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
--       'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim');
--   end;
--   $$;
--   create or replace function public.app_fiscal_ibpt_token_remover(p_loja_id bigint)
--   returns jsonb language plpgsql security definer set search_path = public, vault as $$
--   declare v_id uuid;
--   begin
--     delete from public.loja_fiscal_ibpt where loja_id = p_loja_id returning vault_secret_id into v_id;
--     if v_id is not null then delete from vault.secrets where id = v_id; end if;
--     return jsonb_build_object('ok', true);
--   end;
--   $$;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regprocedure('public.app_fiscal_ibpt_integrar(bigint, boolean)') is null then raise exception 'precheck 410: aplique a migration 406 antes.'; end if;
end $$;

create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[];
begin
  if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
  if not found or not i.integrar or i.vault_secret_id is null then
    return jsonb_build_object('ok', true, 'ligado', false, 'integrar', coalesce(i.integrar, true), 'temToken', i.vault_secret_id is not null);
  end if;
  v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
  v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
  select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
  return jsonb_build_object('ok', true, 'ligado', true, 'integrar', true, 'temToken', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
    'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
    'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim');
end;
$$;

create or replace function public.app_fiscal_ibpt_token_remover(p_loja_id bigint)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  select vault_secret_id into v_id from public.loja_fiscal_ibpt where loja_id = p_loja_id for update;
  if not found then return jsonb_build_object('ok', true); end if;
  delete from public.loja_fiscal_ibpt_ncm where loja_id = p_loja_id;
  update public.loja_fiscal_ibpt set integrar = false, vault_secret_id = null, tentativa_em = null, sucesso_em = null, erro = null, sem_aliquota = '{}' where loja_id = p_loja_id;
  if v_id is not null then delete from vault.secrets where id = v_id; end if;
  return jsonb_build_object('ok', true);
end;
$$;

notify pgrst, 'reload schema';
