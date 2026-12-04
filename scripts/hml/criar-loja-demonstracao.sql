-- ════════════════════════════════════════════════════════════
--  HML — Loja de demonstração "Prime Burger Demo" (prefixo PBD)
--
--  Só para HOMOLOGAÇÃO (projeto zzixvyspwszewhxzusot). NÃO rodar em PROD.
--  Copia da Burger Station (loja 9): configuração do cardápio externo e
--  horários, categorias, produtos (com fotos, adicionais e opções),
--  promoções, formas de pagamento e o plano. Não copia pedidos, clientes,
--  usuários, fiscal nem WhatsApp (o número é conectado pela tela).
--  Idempotente: se a loja PBD já existir, não faz nada.
-- ════════════════════════════════════════════════════════════
do $$
declare
  v_origem   bigint := 9;
  v_loja     bigint;
  v_novo     bigint;
  r          record;
  m_cat      jsonb := '{}'::jsonb;
  m_prod     jsonb := '{}'::jsonb;
  m_grp      jsonb := '{}'::jsonb;
begin
  if exists (select 1 from public.tab_lojas where upper(prefixo) = 'PBD') then
    raise notice 'Loja de demonstração (PBD) já existe — nada a fazer.';
    return;
  end if;
  if not exists (select 1 from public.tab_lojas where id = v_origem) then
    raise exception 'Loja de origem % não encontrada.', v_origem;
  end if;

  -- Loja (sem o WhatsApp do "pedido pelo link" da Burger Station)
  insert into public.tab_lojas (nome, prefixo, plano, modo_uso, logo_url, config_externo, config_taxa_servico, funcionamento, config_crm, config_caixa)
  select 'Prime Burger Demo', 'PBD', plano, modo_uso, logo_url,
         (coalesce(config_externo, '{}'::jsonb) - 'whatsappNumero') || jsonb_build_object('pedidoViaWhatsapp', false),
         config_taxa_servico, funcionamento, config_crm, config_caixa
    from public.tab_lojas where id = v_origem
  returning id into v_loja;

  -- Categorias
  for r in select * from public.tab_categorias where loja_id = v_origem order by ordem, id loop
    insert into public.tab_categorias (nome, ativo, ordem, loja_id)
    values (r.nome, r.ativo, r.ordem, v_loja) returning id into v_novo;
    m_cat := m_cat || jsonb_build_object(r.id::text, v_novo);
  end loop;

  -- Produtos (sem setor/impressora/fiscal da loja de origem)
  for r in select * from public.tab_produtos where loja_id = v_origem order by id loop
    insert into public.tab_produtos (
      nome, categoria, preco, custo, ativo, tempo_preparo, descricao, destaque, url_imagem, ingredientes,
      estoque, adicionais, controla_estoque, estoque_minimo, estoque_maximo, unidade, preco_promocional,
      visivel_tablet, visivel_qr, visivel_externo, obs_interna, obs_cozinha, ordem_exibicao,
      is_featured, featured_label, featured_order, show_on_home, disponivel, categoria_id, operacao, loja_id)
    values (
      r.nome, r.categoria, r.preco, r.custo, r.ativo, r.tempo_preparo, r.descricao, r.destaque, r.url_imagem, r.ingredientes,
      r.estoque, r.adicionais, r.controla_estoque, r.estoque_minimo, r.estoque_maximo, r.unidade, r.preco_promocional,
      r.visivel_tablet, r.visivel_qr, r.visivel_externo, r.obs_interna, r.obs_cozinha, r.ordem_exibicao,
      r.is_featured, r.featured_label, r.featured_order, r.show_on_home, r.disponivel,
      (m_cat ->> r.categoria_id::text)::bigint, r.operacao, v_loja)
    returning id into v_novo;
    m_prod := m_prod || jsonb_build_object(r.id::text, v_novo);
  end loop;

  -- Grupos de opções e opções
  for r in select * from public.tab_grupos_opcoes where loja_id = v_origem order by id loop
    continue when not (m_prod ? r.produto_id::text);
    insert into public.tab_grupos_opcoes (loja_id, produto_id, nome, min_select, max_select, obrigatorio, ordem, ativo)
    values (v_loja, (m_prod ->> r.produto_id::text)::bigint, r.nome, r.min_select, r.max_select, r.obrigatorio, r.ordem, r.ativo)
    returning id into v_novo;
    m_grp := m_grp || jsonb_build_object(r.id::text, v_novo);
  end loop;
  for r in select * from public.tab_opcoes where loja_id = v_origem order by id loop
    continue when not (m_grp ? r.grupo_id::text);
    insert into public.tab_opcoes (loja_id, grupo_id, nome, descricao, preco_delta, ordem, ativo)
    values (v_loja, (m_grp ->> r.grupo_id::text)::bigint, r.nome, r.descricao, r.preco_delta, r.ordem, r.ativo);
  end loop;

  -- Promoções (ids de produto/categoria trocados pelos da loja nova)
  for r in select * from public.tab_promocoes where loja_id = v_origem order by id loop
    insert into public.tab_promocoes (loja_id, nome, descricao, tipo, desconto_percent, desconto_valor, produto_id, categoria_id,
      data_inicio, data_fim, hora_inicio, hora_fim, dias_semana, mostrar_cardapio, mostrar_tablet, ativo, produto_ids)
    values (v_loja, r.nome, r.descricao, r.tipo, r.desconto_percent, r.desconto_valor,
      (m_prod ->> r.produto_id::text)::bigint, (m_cat ->> r.categoria_id::text)::bigint,
      r.data_inicio, r.data_fim, r.hora_inicio, r.hora_fim, r.dias_semana, r.mostrar_cardapio, r.mostrar_tablet, r.ativo,
      coalesce((select jsonb_agg((m_prod ->> x)::bigint) from jsonb_array_elements_text(coalesce(r.produto_ids, '[]'::jsonb)) x where m_prod ? x), '[]'::jsonb));
  end loop;

  -- Formas de pagamento
  insert into public.tab_formas_pagamento (nome, tipo, permite_troco, ativo, loja_id)
  select nome, tipo, permite_troco, ativo, v_loja from public.tab_formas_pagamento where loja_id = v_origem order by id;

  -- Plano (mesmo da Burger Station, para liberar os mesmos módulos)
  insert into public.tab_assinaturas (loja_id, plano_id, status, data_inicio, data_fim, data_trial_fim, preco_mensal, observacoes)
  select v_loja, plano_id, status, data_inicio, data_fim, data_trial_fim, preco_mensal, 'Loja de demonstração (HML)'
    from public.tab_assinaturas where loja_id = v_origem order by id desc limit 1;

  raise notice 'Loja de demonstração criada: id %', v_loja;
end $$;

-- Resumo
select l.id, l.nome, l.prefixo,
       (select count(*) from public.tab_categorias c where c.loja_id = l.id) categorias,
       (select count(*) from public.tab_produtos p where p.loja_id = l.id) produtos,
       (select count(*) from public.tab_grupos_opcoes g where g.loja_id = l.id) grupos,
       (select count(*) from public.tab_opcoes o where o.loja_id = l.id) opcoes,
       (select count(*) from public.tab_promocoes pr where pr.loja_id = l.id) promocoes,
       (select count(*) from public.tab_formas_pagamento f where f.loja_id = l.id) formas,
       (select count(*) from public.tab_assinaturas a where a.loja_id = l.id) assinaturas
  from public.tab_lojas l where upper(l.prefixo) = 'PBD';
