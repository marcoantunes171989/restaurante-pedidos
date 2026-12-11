-- ════════════════════════════════════════════════════════════
--  321 — Captação: colunas da integração com o PIPEDRIVE (CRM de vendas)
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    1) tab_captacao_lead: pipedrive_person_id, pipedrive_deal_id, pipedrive_sync_em
--       (preenchidos pela Edge Function pipedrive-sync; guardam só os ids, nunca o token).
--    2) app_captacao_listar passa a devolver os ids do Pipedrive (mesma função da 319).
--    Escritas: só pela Edge Function (service role). Nenhuma função nova grava em tabela.
--
--  Depende da 319. Idempotente.
--  Rollback: alter table public.tab_captacao_lead drop column if exists pipedrive_person_id,
--            drop column if exists pipedrive_deal_id, drop column if exists pipedrive_sync_em;
--            (e reaplicar app_captacao_listar da 319)
-- ════════════════════════════════════════════════════════════

do $$
begin
  if to_regclass('public.tab_captacao_lead') is null then
    raise exception 'precheck 321: rode a migration 319 antes.';
  end if;
end $$;

alter table public.tab_captacao_lead
  add column if not exists pipedrive_person_id bigint,
  add column if not exists pipedrive_deal_id   bigint,
  add column if not exists pipedrive_sync_em   timestamptz;

create index if not exists idx_captacao_lead_pipedrive_deal on public.tab_captacao_lead (pipedrive_deal_id) where pipedrive_deal_id is not null;

create or replace function public.app_captacao_listar(p_loja_id bigint, p_segmento text default null, p_status text default null,
                                                       p_uf text default null, p_busca text default null, p_limite integer default 200)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) into v from (
    select id, cnpj, nome_fantasia, segmento, uf, municipio, telefone, status, fonte_data, importado_em, enviado_em, ultima_resposta_em, observacao,
           pipedrive_deal_id, pipedrive_sync_em
      from public.tab_captacao_lead
     where loja_id = p_loja_id
       and (nullif(p_segmento, '') is null or segmento = p_segmento)
       and (nullif(p_status, '') is null or status = p_status)
       and (nullif(p_uf, '') is null or uf = upper(p_uf))
       and (nullif(trim(p_busca), '') is null or nome_fantasia ilike '%' || trim(p_busca) || '%' or municipio ilike '%' || trim(p_busca) || '%' or cnpj like trim(p_busca) || '%')
     order by id desc limit least(greatest(coalesce(p_limite, 200), 1), 500)) l;
  return v;
end $$;

revoke all on function public.app_captacao_listar(bigint, text, text, text, text, integer) from public, anon;
grant execute on function public.app_captacao_listar(bigint, text, text, text, text, integer) to authenticated, service_role;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_captacao_lead' and column_name = 'pipedrive_deal_id') then
    raise exception 'validação 321: coluna pipedrive_deal_id não criada.';
  end if;
end $$;

notify pgrst, 'reload schema';
