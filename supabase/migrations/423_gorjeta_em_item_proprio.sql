-- ════════════════════════════════════════════════════════════
--  423 — Nota fiscal: gorjeta em item próprio
--
--  Escopo-release: prod
--
--  Acrescenta "item_separado" às escolhas da loja para a taxa de serviço na nota (antes: outras_despesas e
--  fora_da_nota). Nenhuma loja muda de escolha: a opção nova só vale para quem marcar em Parâmetros › Emissão.
--
--  Aditivo e idempotente. Requer a 175. Publicar o site ANTES de alguém marcar a opção. O desfazer está no fim do arquivo.
-- ════════════════════════════════════════════════════════════

do $$ begin
  if to_regclass('public.loja_fiscal_config_venda') is null
     or to_regprocedure('public.app_fiscal_salvar_config_venda(bigint, jsonb, text)') is null then
    raise exception 'precheck 423: falta a migration 175 (configuração fiscal de venda); nada foi alterado.';
  end if;
end $$;

alter table public.loja_fiscal_config_venda drop constraint if exists chk_lfcv_taxa;
alter table public.loja_fiscal_config_venda add constraint chk_lfcv_taxa check (taxa_servico_tratamento is null
  or taxa_servico_tratamento in ('outras_despesas', 'item_separado', 'fora_da_nota'));

-- Igual à 175, com a opção nova.
create or replace function public.app_fiscal_salvar_config_venda(
  p_loja_id bigint, p_mapa_meios jsonb, p_taxa_servico_tratamento text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare k text; v jsonb;
begin
  if not public.app_fiscal_pode_configurar(p_loja_id) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if p_mapa_meios is null or jsonb_typeof(p_mapa_meios) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'MAPA_INVALIDO');
  end if;
  for k, v in select * from jsonb_each(p_mapa_meios) loop
    if char_length(k) = 0 or char_length(k) > 60 or jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^[0-9]{2}$' then
      return jsonb_build_object('ok', false, 'code', 'MAPA_INVALIDO', 'chave', k);
    end if;
  end loop;
  if p_taxa_servico_tratamento is not null and p_taxa_servico_tratamento not in ('outras_despesas', 'item_separado', 'fora_da_nota') then
    return jsonb_build_object('ok', false, 'code', 'TAXA_INVALIDA');
  end if;
  insert into public.loja_fiscal_config_venda (loja_id, mapa_meios, taxa_servico_tratamento, atualizado_por, atualizado_em)
  values (p_loja_id, p_mapa_meios, p_taxa_servico_tratamento, public.app_fiscal_usuario_id(), now())
  on conflict (loja_id) do update
    set mapa_meios = excluded.mapa_meios,
        taxa_servico_tratamento = excluded.taxa_servico_tratamento,
        atualizado_por = excluded.atualizado_por,
        atualizado_em = now();
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.app_fiscal_salvar_config_venda(bigint, jsonb, text) from public, anon;
grant execute on function public.app_fiscal_salvar_config_venda(bigint, jsonb, text) to authenticated;

-- Conferência: as duas colunas devem vir "true".
select
  (select pg_get_constraintdef(oid) like '%item_separado%' from pg_constraint
    where conname = 'chk_lfcv_taxa' and conrelid = 'public.loja_fiscal_config_venda'::regclass)                              as regra_da_tabela,
  pg_get_functiondef('public.app_fiscal_salvar_config_venda(bigint, jsonb, text)'::regprocedure) like '%item_separado%'      as gravacao;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- update public.loja_fiscal_config_venda set taxa_servico_tratamento = 'outras_despesas' where taxa_servico_tratamento = 'item_separado';
-- alter table public.loja_fiscal_config_venda drop constraint if exists chk_lfcv_taxa;
-- alter table public.loja_fiscal_config_venda add constraint chk_lfcv_taxa check (taxa_servico_tratamento is null
--   or taxa_servico_tratamento in ('outras_despesas', 'fora_da_nota'));
-- create or replace function public.app_fiscal_salvar_config_venda(
--   p_loja_id bigint, p_mapa_meios jsonb, p_taxa_servico_tratamento text
-- ) returns jsonb language plpgsql security definer set search_path = public as $$
-- declare k text; v jsonb;
-- begin
--   if not public.app_fiscal_pode_configurar(p_loja_id) then
--     return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
--   end if;
--   if p_mapa_meios is null or jsonb_typeof(p_mapa_meios) <> 'object' then
--     return jsonb_build_object('ok', false, 'code', 'MAPA_INVALIDO');
--   end if;
--   for k, v in select * from jsonb_each(p_mapa_meios) loop
--     if char_length(k) = 0 or char_length(k) > 60 or jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^[0-9]{2}$' then
--       return jsonb_build_object('ok', false, 'code', 'MAPA_INVALIDO', 'chave', k);
--     end if;
--   end loop;
--   if p_taxa_servico_tratamento is not null and p_taxa_servico_tratamento not in ('outras_despesas', 'fora_da_nota') then
--     return jsonb_build_object('ok', false, 'code', 'TAXA_INVALIDA');
--   end if;
--   insert into public.loja_fiscal_config_venda (loja_id, mapa_meios, taxa_servico_tratamento, atualizado_por, atualizado_em)
--   values (p_loja_id, p_mapa_meios, p_taxa_servico_tratamento, public.app_fiscal_usuario_id(), now())
--   on conflict (loja_id) do update
--     set mapa_meios = excluded.mapa_meios,
--         taxa_servico_tratamento = excluded.taxa_servico_tratamento,
--         atualizado_por = excluded.atualizado_por,
--         atualizado_em = now();
--   return jsonb_build_object('ok', true);
-- end;
-- $$;
