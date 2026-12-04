-- 273_app_listar_produtos_fiscal_para_caixa.sql
--
-- Bug achado testando emissão de NFC-e/NF-e no PDV (04/12/2026): o PDV, operado
-- por um usuário sem perfil admin/gestor/gerente (o caso normal do dia a dia —
-- o CAIXA fecha as vendas), SEMPRE recusava a nota com "Sem configuração
-- fiscal", mesmo com o produto 100% configurado (NCM, CFOP, CEST, PIS, COFINS,
-- loja_fiscal_regra_id todos preenchidos em tab_produtos).
--
-- Causa raiz: o ramo "OPERACIONAL/não-admin" de app_listar_produtos (criado
-- para esconder dado administrativo sensível, como o CUSTO/margem, de quem
-- não é admin) also zera os campos de CLASSIFICAÇÃO FISCAL
-- (ncm_id/cfop_id/cest_id/pis_id/cofins_id/ipi_id/loja_fiscal_regra_id/fiscal).
-- Esses campos não são dado sensível de negócio (não revelam custo nem
-- margem) — são a configuração tributária do produto, exigida pelo PRÓPRIO
-- caixa para montar e emitir a nota fiscal ao fechar a venda. Zerá-los pro
-- caixa quebra a emissão fiscal em qualquer loja cujo operador do dia a dia
-- não seja admin/gestor/gerente — ou seja, a operação normal da maioria das
-- lojas.
--
-- Fix: o ramo não-admin passa a devolver os campos fiscais de verdade
-- (como o ramo admin), e continua escondendo só o que de fato é sensível
-- (`custo`, que fica null como já era).
--
-- Rollback:
-- create or replace function public.app_listar_produtos()
-- returns setof jsonb
-- language plpgsql
-- stable security definer
-- set search_path to 'public'
-- as $function$
-- declare
--   v_email  text := public.app_caller_email();
--   v_caller public.tab_usuarios%rowtype;
--   v_admin  boolean;
-- begin
--   if v_email is null or v_email = '' then
--     return;
--   end if;
--   select * into v_caller
--   from public.tab_usuarios u
--   where lower(trim(u.email)) = v_email
--   limit 1;
--   if not found then
--     return;
--   end if;
--   if coalesce(v_caller.ativo, true) = false then
--     return;
--   end if;
--   if coalesce(v_caller.super_admin, false) then
--     return query
--       select jsonb_build_object(
--         'id', p.id, 'nome', p.nome, 'categoria', p.categoria,
--         'categoria_id', p.categoria_id, 'ordem_exibicao', p.ordem_exibicao,
--         'preco', p.preco, 'custo', p.custo, 'ativo', p.ativo,
--         'tempo_preparo', p.tempo_preparo, 'descricao', p.descricao,
--         'destaque', p.destaque, 'url_imagem', p.url_imagem,
--         'ingredientes', to_jsonb(coalesce(p.ingredientes, '{}'::text[])),
--         'adicionais', coalesce(p.adicionais, '[]'::jsonb),
--         'estoque', p.estoque, 'loja_id', p.loja_id,
--         'controla_estoque', p.controla_estoque, 'estoque_minimo', p.estoque_minimo,
--         'preco_promocional', p.preco_promocional,
--         'visivel_tablet', p.visivel_tablet, 'visivel_qr', p.visivel_qr,
--         'visivel_externo', p.visivel_externo,
--         'is_featured', p.is_featured, 'featured_label', p.featured_label,
--         'featured_order', p.featured_order, 'show_on_home', p.show_on_home,
--         'disponivel', p.disponivel, 'setor_id', p.setor_id,
--         'impressora_id', p.impressora_id,
--         'ncm_id', p.ncm_id, 'cfop_id', p.cfop_id, 'pis_id', p.pis_id,
--         'cofins_id', p.cofins_id, 'ipi_id', p.ipi_id, 'cest_id', p.cest_id,
--         'loja_fiscal_regra_id', p.loja_fiscal_regra_id,
--         'fiscal', coalesce(p.fiscal, '{}'::jsonb),
--         'operacao', coalesce(p.operacao, '{}'::jsonb),
--         'dias_disponibilidade', coalesce(p.dias_disponibilidade, 'null'::jsonb),
--         'disponivel_hoje', public.produto_disponivel_hoje(
--           p.disponivel, p.dias_disponibilidade,
--           (select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '') from public.tab_lojas l where l.id = p.loja_id)
--         )
--       )
--       from public.tab_produtos p
--       order by p.id;
--     return;
--   end if;
--   if v_caller.loja_id is null then
--     return;
--   end if;
--   v_admin :=
--     lower(coalesce(v_caller.perfil, '')) in (
--       'admin', 'administrador', 'admin geral', 'administrador geral',
--       'gestor', 'gerente'
--     )
--     or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));
--   if v_admin then
--     return query
--       select jsonb_build_object(
--         'id', p.id, 'nome', p.nome, 'categoria', p.categoria,
--         'categoria_id', p.categoria_id, 'ordem_exibicao', p.ordem_exibicao,
--         'preco', p.preco, 'custo', p.custo, 'ativo', p.ativo,
--         'tempo_preparo', p.tempo_preparo, 'descricao', p.descricao,
--         'destaque', p.destaque, 'url_imagem', p.url_imagem,
--         'ingredientes', to_jsonb(coalesce(p.ingredientes, '{}'::text[])),
--         'adicionais', coalesce(p.adicionais, '[]'::jsonb),
--         'estoque', p.estoque, 'loja_id', p.loja_id,
--         'controla_estoque', p.controla_estoque, 'estoque_minimo', p.estoque_minimo,
--         'preco_promocional', p.preco_promocional,
--         'visivel_tablet', p.visivel_tablet, 'visivel_qr', p.visivel_qr,
--         'visivel_externo', p.visivel_externo,
--         'is_featured', p.is_featured, 'featured_label', p.featured_label,
--         'featured_order', p.featured_order, 'show_on_home', p.show_on_home,
--         'disponivel', p.disponivel, 'setor_id', p.setor_id,
--         'impressora_id', p.impressora_id,
--         'ncm_id', p.ncm_id, 'cfop_id', p.cfop_id, 'pis_id', p.pis_id,
--         'cofins_id', p.cofins_id, 'ipi_id', p.ipi_id, 'cest_id', p.cest_id,
--         'loja_fiscal_regra_id', p.loja_fiscal_regra_id,
--         'fiscal', coalesce(p.fiscal, '{}'::jsonb),
--         'operacao', coalesce(p.operacao, '{}'::jsonb),
--         'dias_disponibilidade', coalesce(p.dias_disponibilidade, 'null'::jsonb),
--         'disponivel_hoje', public.produto_disponivel_hoje(
--           p.disponivel, p.dias_disponibilidade,
--           (select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '') from public.tab_lojas l where l.id = p.loja_id)
--         )
--       )
--       from public.tab_produtos p
--       where p.loja_id = v_caller.loja_id
--       order by p.id;
--     return;
--   end if;
--   return query
--     select jsonb_build_object(
--       'id', p.id, 'nome', p.nome, 'categoria', p.categoria,
--       'categoria_id', p.categoria_id, 'ordem_exibicao', p.ordem_exibicao,
--       'preco', p.preco, 'ativo', p.ativo,
--       'tempo_preparo', p.tempo_preparo, 'descricao', p.descricao,
--       'destaque', p.destaque, 'url_imagem', p.url_imagem,
--       'ingredientes', to_jsonb(coalesce(p.ingredientes, '{}'::text[])),
--       'adicionais', coalesce(p.adicionais, '[]'::jsonb),
--       'estoque', p.estoque, 'loja_id', p.loja_id,
--       'controla_estoque', p.controla_estoque, 'estoque_minimo', p.estoque_minimo,
--       'preco_promocional', p.preco_promocional,
--       'visivel_tablet', p.visivel_tablet, 'visivel_qr', p.visivel_qr,
--       'visivel_externo', p.visivel_externo,
--       'is_featured', p.is_featured, 'featured_label', p.featured_label,
--       'featured_order', p.featured_order, 'show_on_home', p.show_on_home,
--       'disponivel', p.disponivel, 'setor_id', p.setor_id,
--       'impressora_id', p.impressora_id,
--       'custo', null, 'ncm_id', null, 'cfop_id', null, 'pis_id', null,
--       'cofins_id', null, 'ipi_id', null, 'cest_id', null,
--       'loja_fiscal_regra_id', null,
--       'fiscal', '{}'::jsonb, 'operacao', '{}'::jsonb,
--       'dias_disponibilidade', coalesce(p.dias_disponibilidade, 'null'::jsonb),
--       'disponivel_hoje', public.produto_disponivel_hoje(
--         p.disponivel, p.dias_disponibilidade,
--         (select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '') from public.tab_lojas l where l.id = p.loja_id)
--       )
--     )
--     from public.tab_produtos p
--     where p.loja_id = v_caller.loja_id
--     order by p.id;
-- end;
-- $function$;

create or replace function public.app_listar_produtos()
returns setof jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_admin  boolean;
begin
  if v_email is null or v_email = '' then
    return;
  end if;

  select * into v_caller
  from public.tab_usuarios u
  where lower(trim(u.email)) = v_email
  limit 1;

  if not found then
    return;
  end if;

  if coalesce(v_caller.ativo, true) = false then
    return;
  end if;

  -- SUPER ADMIN: todas as lojas, campos completos.
  if coalesce(v_caller.super_admin, false) then
    return query
      select jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'categoria', p.categoria,
        'categoria_id', p.categoria_id, 'ordem_exibicao', p.ordem_exibicao,
        'preco', p.preco, 'custo', p.custo, 'ativo', p.ativo,
        'tempo_preparo', p.tempo_preparo, 'descricao', p.descricao,
        'destaque', p.destaque, 'url_imagem', p.url_imagem,
        'ingredientes', to_jsonb(coalesce(p.ingredientes, '{}'::text[])),
        'adicionais', coalesce(p.adicionais, '[]'::jsonb),
        'estoque', p.estoque, 'loja_id', p.loja_id,
        'controla_estoque', p.controla_estoque, 'estoque_minimo', p.estoque_minimo,
        'preco_promocional', p.preco_promocional,
        'visivel_tablet', p.visivel_tablet, 'visivel_qr', p.visivel_qr,
        'visivel_externo', p.visivel_externo,
        'is_featured', p.is_featured, 'featured_label', p.featured_label,
        'featured_order', p.featured_order, 'show_on_home', p.show_on_home,
        'disponivel', p.disponivel, 'setor_id', p.setor_id,
        'impressora_id', p.impressora_id,
        'ncm_id', p.ncm_id, 'cfop_id', p.cfop_id, 'pis_id', p.pis_id,
        'cofins_id', p.cofins_id, 'ipi_id', p.ipi_id, 'cest_id', p.cest_id,
        'loja_fiscal_regra_id', p.loja_fiscal_regra_id,
        'fiscal', coalesce(p.fiscal, '{}'::jsonb),
        'operacao', coalesce(p.operacao, '{}'::jsonb),
        'dias_disponibilidade', coalesce(p.dias_disponibilidade, 'null'::jsonb),
        'disponivel_hoje', public.produto_disponivel_hoje(
          p.disponivel, p.dias_disponibilidade,
          (select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '') from public.tab_lojas l where l.id = p.loja_id)
        )
      )
      from public.tab_produtos p
      order by p.id;
    return;
  end if;

  -- Não-super sem loja cadastrada: zero produtos (nunca aceita loja do cliente).
  if v_caller.loja_id is null then
    return;
  end if;

  v_admin :=
    lower(coalesce(v_caller.perfil, '')) in (
      'admin', 'administrador', 'admin geral', 'administrador geral',
      'gestor', 'gerente'
    )
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));

  -- ADMIN/GESTOR/GERENTE da própria loja: campos completos, só da loja.
  if v_admin then
    return query
      select jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'categoria', p.categoria,
        'categoria_id', p.categoria_id, 'ordem_exibicao', p.ordem_exibicao,
        'preco', p.preco, 'custo', p.custo, 'ativo', p.ativo,
        'tempo_preparo', p.tempo_preparo, 'descricao', p.descricao,
        'destaque', p.destaque, 'url_imagem', p.url_imagem,
        'ingredientes', to_jsonb(coalesce(p.ingredientes, '{}'::text[])),
        'adicionais', coalesce(p.adicionais, '[]'::jsonb),
        'estoque', p.estoque, 'loja_id', p.loja_id,
        'controla_estoque', p.controla_estoque, 'estoque_minimo', p.estoque_minimo,
        'preco_promocional', p.preco_promocional,
        'visivel_tablet', p.visivel_tablet, 'visivel_qr', p.visivel_qr,
        'visivel_externo', p.visivel_externo,
        'is_featured', p.is_featured, 'featured_label', p.featured_label,
        'featured_order', p.featured_order, 'show_on_home', p.show_on_home,
        'disponivel', p.disponivel, 'setor_id', p.setor_id,
        'impressora_id', p.impressora_id,
        'ncm_id', p.ncm_id, 'cfop_id', p.cfop_id, 'pis_id', p.pis_id,
        'cofins_id', p.cofins_id, 'ipi_id', p.ipi_id, 'cest_id', p.cest_id,
        'loja_fiscal_regra_id', p.loja_fiscal_regra_id,
        'fiscal', coalesce(p.fiscal, '{}'::jsonb),
        'operacao', coalesce(p.operacao, '{}'::jsonb),
        'dias_disponibilidade', coalesce(p.dias_disponibilidade, 'null'::jsonb),
        'disponivel_hoje', public.produto_disponivel_hoje(
          p.disponivel, p.dias_disponibilidade,
          (select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '') from public.tab_lojas l where l.id = p.loja_id)
        )
      )
      from public.tab_produtos p
      where p.loja_id = v_caller.loja_id
      order by p.id;
    return;
  end if;

  -- OPERACIONAL/não-admin (ex.: caixa, cozinha): só produtos da própria loja.
  -- Esconde só o que é de fato sensível (custo/margem) — os campos de
  -- CLASSIFICAÇÃO FISCAL vão de verdade: o PRÓPRIO caixa precisa deles para
  -- montar e emitir a nota fiscal ao fechar a venda (ver comentário no topo
  -- do arquivo — migration 273).
  return query
    select jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'categoria', p.categoria,
      'categoria_id', p.categoria_id, 'ordem_exibicao', p.ordem_exibicao,
      'preco', p.preco, 'ativo', p.ativo,
      'tempo_preparo', p.tempo_preparo, 'descricao', p.descricao,
      'destaque', p.destaque, 'url_imagem', p.url_imagem,
      'ingredientes', to_jsonb(coalesce(p.ingredientes, '{}'::text[])),
      'adicionais', coalesce(p.adicionais, '[]'::jsonb),
      'estoque', p.estoque, 'loja_id', p.loja_id,
      'controla_estoque', p.controla_estoque, 'estoque_minimo', p.estoque_minimo,
      'preco_promocional', p.preco_promocional,
      'visivel_tablet', p.visivel_tablet, 'visivel_qr', p.visivel_qr,
      'visivel_externo', p.visivel_externo,
      'is_featured', p.is_featured, 'featured_label', p.featured_label,
      'featured_order', p.featured_order, 'show_on_home', p.show_on_home,
      'disponivel', p.disponivel, 'setor_id', p.setor_id,
      'impressora_id', p.impressora_id,
      'custo', null,
      'ncm_id', p.ncm_id, 'cfop_id', p.cfop_id, 'pis_id', p.pis_id,
      'cofins_id', p.cofins_id, 'ipi_id', p.ipi_id, 'cest_id', p.cest_id,
      'loja_fiscal_regra_id', p.loja_fiscal_regra_id,
      'fiscal', coalesce(p.fiscal, '{}'::jsonb),
      'operacao', '{}'::jsonb,
      'dias_disponibilidade', coalesce(p.dias_disponibilidade, 'null'::jsonb),
      'disponivel_hoje', public.produto_disponivel_hoje(
        p.disponivel, p.dias_disponibilidade,
        (select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '') from public.tab_lojas l where l.id = p.loja_id)
      )
    )
    from public.tab_produtos p
    where p.loja_id = v_caller.loja_id
    order by p.id;
end;
$function$;
