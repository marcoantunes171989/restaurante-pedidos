-- ════════════════════════════════════════════════════════════
--  385 — Fiscal: lote seguro, reversão com conflito, histórico e cadastro lido pelo servidor
--
--  Escopo-release: prod
--
--  Antes: o navegador gravava os produtos e, depois, o histórico do lote (se este falhasse, não havia volta);
--  reverter apagava em silêncio uma mudança mais nova; a edição do produto e da regra não guardava antes e depois;
--  e o servidor de emissão usava o NCM/CFOP/CST enviados pelo navegador.
--
--  Agora:
--   * app_fiscal_lote_aplicar: grava produtos e histórico juntos, com justificativa;
--   * app_fiscal_lote_reverter: prévia (p_confirmar = false) e reversão tudo-ou-nada; com conflito, nada muda;
--   * tab_fiscal_historico: antes e depois dos campos fiscais do produto e da regra da loja (gatilho; só leitura);
--   * app_fiscal_cadastro_do_documento: cadastro fiscal dos itens da nota, só para o servidor.
--
--  A gravação dos produtos continua em app_atualizar_produtos_fiscal_lote (mesmas permissões e trava de manutenção).
--  Ordem: pode ser aplicada antes ou depois do app; sem ela o app segue como antes. Requer 084, 124, 210 e 222.
--  Não altera nenhum dado existente. Idempotente.
--
--  Desfazer: bloco "Rollback" no fim do arquivo (o histórico gravado fica).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_atualizar_produtos_fiscal_lote(bigint,bigint[],jsonb)') is null
     or to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null
     or to_regclass('public.tab_fiscal_lote_log') is null then
    raise exception 'precheck 385: aplique antes as migrations 084, 124 e 222.';
  end if;
end;
$pre$;

alter table public.tab_fiscal_lote_log add column if not exists justificativa text;
alter table public.tab_fiscal_lote_log add column if not exists revertido_por text;

-- ── 1) Aplicar em lote: produtos e histórico na mesma transação ──
create or replace function public.app_fiscal_lote_aplicar(p_loja_id bigint, p_produto_ids bigint[], p_patch jsonb, p_justificativa text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(coalesce(public.app_caller_email(), '')));
  v_lote  text := 'L' || replace(gen_random_uuid()::text, '-', '');
  v_id    bigint;
  v_nome  text;
  v_antes jsonb;
  v_qtd   integer;
  v_logs  jsonb;
begin
  if not public.app_pp_gestor_da_loja(p_loja_id) then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_justificativa, ''))) < 5 then return jsonb_build_object('ok', false, 'code', 'SEM_JUSTIFICATIVA'); end if;
  if coalesce(array_length(p_produto_ids, 1), 0) = 0 or coalesce(p_patch, '{}'::jsonb) = '{}'::jsonb then
    return jsonb_build_object('ok', false, 'code', 'NADA_A_ALTERAR');
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k
              where k not in ('ncm_id', 'cfop_id', 'pis_id', 'cofins_id', 'ipi_id', 'cest_id', 'loja_fiscal_regra_id')) then
    return jsonb_build_object('ok', false, 'code', 'CAMPO_INVALIDO');
  end if;
  select u.id, u.nome into v_id, v_nome from public.tab_usuarios u where lower(trim(u.email)) = v_email limit 1;

  -- Trava as linhas antes de ler o estado anterior: ninguém muda entre a leitura e a gravação.
  perform 1 from public.tab_produtos p where p.id = any (p_produto_ids) and p.loja_id = p_loja_id order by p.id for update;
  select jsonb_object_agg(p.id::text, to_jsonb(p)) into v_antes
    from public.tab_produtos p where p.id = any (p_produto_ids) and p.loja_id = p_loja_id;
  if v_antes is null then return jsonb_build_object('ok', false, 'code', 'NADA_A_ALTERAR'); end if;

  v_qtd := public.app_atualizar_produtos_fiscal_lote(p_loja_id, p_produto_ids, p_patch);

  with gravados as (
    insert into public.tab_fiscal_lote_log (loja_id, lote_id, produto_id, produto_nome, campo, valor_anterior, valor_posterior, usuario_id, usuario_nome, justificativa)
    select p_loja_id, v_lote, a.key::bigint, a.value ->> 'nome',
           case c.coluna when 'ncm_id' then 'ncmId' when 'cfop_id' then 'cfopId' when 'pis_id' then 'pisId' when 'cofins_id' then 'cofinsId'
                         when 'ipi_id' then 'ipiId' when 'cest_id' then 'cestId' else 'lojaFiscalRegraId' end,
           nullif(a.value ->> c.coluna, '')::bigint, nullif(p_patch ->> c.coluna, '')::bigint,
           v_id, coalesce(nullif(trim(v_nome), ''), v_email), trim(p_justificativa)
      from jsonb_each(v_antes) a cross join (select jsonb_object_keys(p_patch) as coluna) c
     where nullif(a.value ->> c.coluna, '') is distinct from nullif(p_patch ->> c.coluna, '')
    returning *
  )
  select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) into v_logs from gravados g;

  return jsonb_build_object('ok', true, 'lote_id', v_lote, 'produtos', v_qtd, 'registros', v_logs);
end;
$$;

-- ── 2) Reverter: prévia ou tudo-ou-nada; conflito interrompe ──
create or replace function public.app_fiscal_lote_reverter(p_loja_id bigint, p_log_ids bigint[], p_confirmar boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_itens     jsonb;
  v_conflitos integer;
  v_total     integer;
  r           record;
begin
  if not public.app_pp_gestor_da_loja(p_loja_id) then raise exception 'forbidden'; end if;
  if coalesce(array_length(p_log_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'code', 'NADA_A_REVERTER'); end if;

  perform 1 from public.tab_fiscal_lote_log l where l.id = any (p_log_ids) and l.loja_id = p_loja_id order by l.id for update;
  perform 1 from public.tab_produtos p
    where p.loja_id = p_loja_id
      and p.id in (select l.produto_id from public.tab_fiscal_lote_log l where l.id = any (p_log_ids) and l.loja_id = p_loja_id)
    order by p.id for update;

  select jsonb_agg(x order by x ->> 'produto_nome', x ->> 'campo'), count(*) filter (where (x ->> 'conflito')::boolean), count(*)
    into v_itens, v_conflitos, v_total
    from (
      select jsonb_build_object('log_id', l.id, 'produto_id', l.produto_id, 'produto_nome', coalesce(p.nome, l.produto_nome), 'campo', l.campo,
               'valor_atual', a.atual, 'volta_para', l.valor_anterior, 'produto_existe', p.id is not null,
               -- Conflito: o produto sumiu ou o valor de hoje não é mais o que este lote gravou.
               'conflito', p.id is null or a.atual is distinct from l.valor_posterior) as x
        from public.tab_fiscal_lote_log l
        left join public.tab_produtos p on p.id = l.produto_id and p.loja_id = p_loja_id
        cross join lateral (select case l.campo when 'ncmId' then p.ncm_id when 'cfopId' then p.cfop_id when 'pisId' then p.pis_id
                                   when 'cofinsId' then p.cofins_id when 'ipiId' then p.ipi_id when 'cestId' then p.cest_id
                                   when 'lojaFiscalRegraId' then p.loja_fiscal_regra_id end as atual) a
       where l.id = any (p_log_ids) and l.loja_id = p_loja_id and l.revertido is not true
    ) s;
  if coalesce(v_total, 0) = 0 then return jsonb_build_object('ok', false, 'code', 'NADA_A_REVERTER'); end if;
  if p_confirmar is not true then
    return jsonb_build_object('ok', true, 'previa', true, 'itens', v_itens, 'conflitos', v_conflitos);
  end if;
  if v_conflitos > 0 then
    return jsonb_build_object('ok', false, 'code', 'CONFLITO', 'itens', v_itens, 'conflitos', v_conflitos);
  end if;

  for r in
    select l.produto_id,
           jsonb_object_agg(case l.campo when 'ncmId' then 'ncm_id' when 'cfopId' then 'cfop_id' when 'pisId' then 'pis_id' when 'cofinsId' then 'cofins_id'
                                         when 'ipiId' then 'ipi_id' when 'cestId' then 'cest_id' else 'loja_fiscal_regra_id' end, l.valor_anterior) as patch
      from public.tab_fiscal_lote_log l
     where l.id = any (p_log_ids) and l.loja_id = p_loja_id and l.revertido is not true
     group by l.produto_id
  loop
    -- Se o cadastro antigo foi excluído, esta função levanta erro e a reversão inteira é desfeita.
    perform public.app_atualizar_produtos_fiscal_lote(p_loja_id, array[r.produto_id], r.patch);
  end loop;

  update public.tab_fiscal_lote_log l
     set revertido = true, revertido_em = now(), revertido_por = public.app_caller_email()
   where l.id = any (p_log_ids) and l.loja_id = p_loja_id and l.revertido is not true;
  return jsonb_build_object('ok', true, 'revertidos', v_total, 'itens', v_itens);
end;
$$;

-- ── 3) Histórico com antes e depois (produto e regra da loja) ──
create table if not exists public.tab_fiscal_historico (
  id            bigint generated always as identity primary key,
  loja_id       bigint,
  entidade      text not null check (entidade in ('produto', 'regra')),
  entidade_id   bigint not null,
  nome          text,
  antes         jsonb not null,
  depois        jsonb not null,
  usuario_email text,
  criado_em     timestamptz not null default now()
);
create index if not exists idx_tab_fiscal_historico_loja on public.tab_fiscal_historico (loja_id, criado_em desc);
create index if not exists idx_tab_fiscal_historico_entidade on public.tab_fiscal_historico (entidade, entidade_id, criado_em desc);
alter table public.tab_fiscal_historico enable row level security;
drop policy if exists tab_fiscal_historico_ler on public.tab_fiscal_historico;
create policy tab_fiscal_historico_ler on public.tab_fiscal_historico for select to authenticated
  using ((select public.app_is_super()) or loja_id = (select public.app_loja_id()));
revoke all on public.tab_fiscal_historico from public, anon, authenticated;
grant select on public.tab_fiscal_historico to authenticated;

create or replace function public.app_trg_fiscal_historico()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old    jsonb := to_jsonb(old);
  v_new    jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  v_antes  jsonb;
  v_depois jsonb;
begin
  if tg_table_name = 'tab_produtos' then
    v_old := (select jsonb_object_agg(k, v_old -> k) from unnest(array['fiscal','ncm_id','cfop_id','pis_id','cofins_id','ipi_id','cest_id','loja_fiscal_regra_id']) k);
    v_new := (select jsonb_object_agg(k, v_new -> k) from unnest(array['fiscal','ncm_id','cfop_id','pis_id','cofins_id','ipi_id','cest_id','loja_fiscal_regra_id']) k);
  else
    v_old := v_old - array['atualizado_em', 'ultima_versao_checada'];
    v_new := v_new - array['atualizado_em', 'ultima_versao_checada'];
  end if;
  select jsonb_object_agg(e.key, e.value), jsonb_object_agg(e.key, v_new -> e.key) into v_antes, v_depois
    from jsonb_each(v_old) e where e.value is distinct from (v_new -> e.key);
  if v_antes is not null then
    insert into public.tab_fiscal_historico (loja_id, entidade, entidade_id, nome, antes, depois, usuario_email)
    values (old.loja_id, case when tg_table_name = 'tab_produtos' then 'produto' else 'regra' end, old.id,
            case when tg_table_name = 'tab_produtos' then to_jsonb(old) ->> 'nome' else to_jsonb(old) ->> 'regra_nome' end,
            v_antes, coalesce(v_depois, '{}'::jsonb), nullif(public.app_caller_email(), ''));
  end if;
  return null;
end;
$$;

drop trigger if exists zz_fiscal_historico on public.tab_produtos;
create trigger zz_fiscal_historico after update of fiscal, ncm_id, cfop_id, pis_id, cofins_id, ipi_id, cest_id, loja_fiscal_regra_id
  on public.tab_produtos for each row execute function public.app_trg_fiscal_historico();
drop trigger if exists zz_fiscal_historico on public.loja_fiscal_regra;
create trigger zz_fiscal_historico after update or delete on public.loja_fiscal_regra
  for each row execute function public.app_trg_fiscal_historico();

-- ── 4) Cadastro fiscal dos itens da nota, lido pelo servidor de emissão ──
-- Os nomes já saem no formato de resolverFiscalProduto (src/lib/fiscalService.js).
create or replace function public.app_fiscal_cadastro_do_documento(p_documento_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  d     public.loja_fiscal_documento%rowtype;
  v_ids text[];
begin
  select * into d from public.loja_fiscal_documento where id = p_documento_id;
  if not found then return jsonb_build_object('ok', false, 'code', 'NAO_ENCONTRADO'); end if;
  select array_agg(distinct i ->> 'produtoId') into v_ids
    from jsonb_array_elements(case when jsonb_typeof(d.rascunho -> 'venda' -> 'itens') = 'array' then d.rascunho -> 'venda' -> 'itens' else '[]'::jsonb end) i;
  return jsonb_build_object('ok', true,
    'produtos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.nome, 'lojaId', p.loja_id, 'fiscal', coalesce(p.fiscal, '{}'::jsonb),
        'ncmId', p.ncm_id, 'cfopId', p.cfop_id, 'pisId', p.pis_id, 'cofinsId', p.cofins_id, 'ipiId', p.ipi_id, 'cestId', p.cest_id,
        'lojaFiscalRegraId', p.loja_fiscal_regra_id))
      from public.tab_produtos p where p.loja_id = d.loja_id and p.id::text = any (v_ids)), '[]'::jsonb),
    'ctx', jsonb_build_object(
      'lojaFiscalRegras', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'regraNome', r.regra_nome, 'versaoImportada', r.versao_importada,
          'customizada', r.customizada, 'ncmCodigo', r.ncm_codigo, 'cestCodigo', r.cest_codigo, 'cfopCodigo', r.cfop_codigo, 'cstIcms', r.cst_icms,
          'csosn', r.csosn, 'icmsAliquota', r.icms_aliquota, 'icmsReducao', r.icms_reducao, 'fcpAliquota', r.fcp_aliquota, 'icmsSt', r.icms_st, 'mva', r.mva,
          'cstPis', r.cst_pis, 'pisAliquota', r.pis_aliquota, 'cstCofins', r.cst_cofins, 'cofinsAliquota', r.cofins_aliquota,
          'ipiCst', r.ipi_cst, 'ipiAliquota', r.ipi_aliquota, 'ibsAliquota', r.ibs_aliquota, 'cbsAliquota', r.cbs_aliquota,
          'impostoSeletivo', r.imposto_seletivo, 'beneficioCbenef', r.beneficio_cbenef))
        from public.loja_fiscal_regra r where r.loja_id = d.loja_id), '[]'::jsonb),
      'fiscalNcm', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'codigo', n.codigo, 'cest', n.cest, 'icmsId', n.icms_id))
        from public.tab_fiscal_ncm n where n.id in (select p.ncm_id from public.tab_produtos p where p.loja_id = d.loja_id and p.id::text = any (v_ids))), '[]'::jsonb),
      'fiscalIcms', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'cst', i.cst, 'csosn', i.csosn, 'aliquota', i.aliquota,
          'reducaoBase', i.reducao_base, 'fcp', i.fcp, 'icmsSt', i.icms_st, 'mva', i.mva))
        from public.tab_fiscal_icms i where i.loja_id = d.loja_id or i.loja_id is null), '[]'::jsonb),
      'fiscalCfop', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo))
        from public.tab_fiscal_cfop c where c.loja_id = d.loja_id or c.loja_id is null), '[]'::jsonb),
      'fiscalPis', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'cst', x.cst, 'aliquota', x.aliquota))
        from public.tab_fiscal_pis x where x.loja_id = d.loja_id or x.loja_id is null), '[]'::jsonb),
      'fiscalCofins', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'cst', x.cst, 'aliquota', x.aliquota))
        from public.tab_fiscal_cofins x where x.loja_id = d.loja_id or x.loja_id is null), '[]'::jsonb),
      'fiscalIpi', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'cst', x.cst, 'aliquota', x.aliquota))
        from public.tab_fiscal_ipi x where x.loja_id = d.loja_id or x.loja_id is null), '[]'::jsonb),
      'fiscalCest', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'codigo', x.codigo))
        from public.tab_fiscal_cest x where x.loja_id = d.loja_id or x.loja_id is null), '[]'::jsonb)));
end;
$$;

revoke all on function public.app_fiscal_lote_aplicar(bigint, bigint[], jsonb, text) from public, anon;
revoke all on function public.app_fiscal_lote_reverter(bigint, bigint[], boolean) from public, anon;
revoke all on function public.app_trg_fiscal_historico() from public, anon, authenticated;
revoke all on function public.app_fiscal_cadastro_do_documento(uuid) from public, anon, authenticated;
grant execute on function public.app_fiscal_lote_aplicar(bigint, bigint[], jsonb, text) to authenticated;
grant execute on function public.app_fiscal_lote_reverter(bigint, bigint[], boolean) to authenticated;
grant execute on function public.app_fiscal_cadastro_do_documento(uuid) to service_role;

notify pgrst, 'reload schema';
commit;

-- Rollback:
-- begin;
-- drop trigger if exists zz_fiscal_historico on public.tab_produtos;
-- drop trigger if exists zz_fiscal_historico on public.loja_fiscal_regra;
-- drop function if exists public.app_trg_fiscal_historico();
-- drop function if exists public.app_fiscal_lote_aplicar(bigint, bigint[], jsonb, text);
-- drop function if exists public.app_fiscal_lote_reverter(bigint, bigint[], boolean);
-- drop function if exists public.app_fiscal_cadastro_do_documento(uuid);
-- notify pgrst, 'reload schema';
-- commit;
