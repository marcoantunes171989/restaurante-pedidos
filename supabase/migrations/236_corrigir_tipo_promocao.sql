-- Migration 236: corrige app_criar_promocao / app_atualizar_promocao
--
-- Bug (migration 124, hardening 124.4): a normalização de `tipo` só aceitava
-- 'valor' como alternativa a 'percentual' —
--   tipo = case when p_tipo = 'valor' then 'valor' else 'percentual' end
-- Qualquer promoção criada/editada com tipo 'combo', 'destaque' ou 'horario'
-- era silenciosamente gravada como 'percentual', sem erro.
--
-- Efeito colateral grave observado: uma promoção tipo Combo salva como
-- "percentual" (sem desconto_percent) faz o cardápio público aplicar o preço
-- do combo (desconto_valor) como desconto avulso em cada produto vinculado,
-- derrubando o preço para R$ 0,00.
--
-- Correção: aceitar os 5 tipos válidos de PROMO_TIPOS (App.jsx), mantendo
-- 'percentual' como fallback apenas para um valor realmente inválido/nulo.
-- Todo o resto das funções é idêntico ao que já está em produção/HML
-- (migration 124) — só a linha de normalização do tipo muda.
-- Rollback:
-- CREATE OR REPLACE FUNCTION public.app_criar_promocao(p_loja_id bigint, p_nome text, p_descricao text DEFAULT NULL::text, p_tipo text DEFAULT 'percentual'::text, p_desconto_percent numeric DEFAULT NULL::numeric, p_desconto_valor numeric DEFAULT NULL::numeric, p_produto_id bigint DEFAULT NULL::bigint, p_produto_ids jsonb DEFAULT '[]'::jsonb, p_categoria_id bigint DEFAULT NULL::bigint, p_data_inicio date DEFAULT NULL::date, p_data_fim date DEFAULT NULL::date, p_hora_inicio time without time zone DEFAULT NULL::time without time zone, p_hora_fim time without time zone DEFAULT NULL::time without time zone, p_dias_semana jsonb DEFAULT NULL::jsonb, p_mostrar_cardapio boolean DEFAULT true, p_mostrar_tablet boolean DEFAULT true, p_ativo boolean DEFAULT true)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public'
-- AS $function$
-- declare
--   v_email  text := public.app_caller_email();
--   v_caller public.tab_usuarios%rowtype;
--   v_admin  boolean;
--   v_loja   bigint;
--   v_nome   text;
--   v_produto_ids bigint[];
--   pr public.tab_promocoes%rowtype;
-- begin
--   if v_email is null or trim(v_email) = '' then
--     raise exception 'not_authenticated';
--   end if;
--   select * into v_caller
--   from public.tab_usuarios u
--   where lower(trim(u.email)) = lower(trim(v_email))
--   limit 1;
--   if not found then
--     raise exception 'not_authenticated';
--   end if;
--   if coalesce(v_caller.ativo, false) is not true then
--     raise exception 'forbidden';
--   end if;
--   v_admin :=
--     coalesce(v_caller.super_admin, false)
--     or lower(coalesce(v_caller.perfil, '')) in (
--       'admin', 'administrador', 'admin geral', 'administrador geral',
--       'gestor', 'gerente'
--     )
--     or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));
--   if not v_admin then
--     raise exception 'forbidden';
--   end if;
--   if coalesce(v_caller.super_admin, false) then
--     if p_loja_id is null then
--       raise exception 'loja_obrigatoria';
--     end if;
--     if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id) then
--       raise exception 'loja_invalida';
--     end if;
--     v_loja := p_loja_id;
--   else
--     if v_caller.loja_id is null then
--       raise exception 'forbidden';
--     end if;
--     v_loja := v_caller.loja_id;
--   end if;
--   v_nome := trim(coalesce(p_nome, ''));
--   if v_nome = '' then
--     raise exception 'promocao_nome_invalido';
--   end if;
--   if p_data_inicio is not null and p_data_fim is not null and p_data_fim < p_data_inicio then
--     raise exception 'periodo_invalido';
--   end if;
--   if p_produto_id is not null and not exists (
--     select 1 from public.tab_produtos p where p.id = p_produto_id and p.loja_id = v_loja
--   ) then
--     raise exception 'produto_invalido';
--   end if;
--   if p_categoria_id is not null and not exists (
--     select 1 from public.tab_categorias c where c.id = p_categoria_id and c.loja_id = v_loja
--   ) then
--     raise exception 'categoria_invalida';
--   end if;
--   if p_produto_ids is not null and jsonb_typeof(p_produto_ids) = 'array' and jsonb_array_length(p_produto_ids) > 0 then
--     select array_agg(distinct elem::bigint) into v_produto_ids
--     from jsonb_array_elements_text(p_produto_ids) as elem;
--     if exists (
--       select 1 from unnest(v_produto_ids) as pid
--       where not exists (select 1 from public.tab_produtos p where p.id = pid and p.loja_id = v_loja)
--     ) then
--       raise exception 'produto_invalido';
--     end if;
--   end if;
--   insert into public.tab_promocoes (
--     loja_id, nome, descricao, tipo, desconto_percent, desconto_valor, produto_id, produto_ids,
--     categoria_id, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
--     mostrar_cardapio, mostrar_tablet, ativo
--   ) values (
--     v_loja, v_nome, p_descricao, case when p_tipo = 'valor' then 'valor' else 'percentual' end,
--     p_desconto_percent, p_desconto_valor, p_produto_id, coalesce(p_produto_ids, '[]'::jsonb),
--     p_categoria_id, p_data_inicio, p_data_fim, p_hora_inicio, p_hora_fim, p_dias_semana,
--     coalesce(p_mostrar_cardapio, true), coalesce(p_mostrar_tablet, true), coalesce(p_ativo, true)
--   )
--   returning * into pr;
--   return jsonb_build_object(
--     'id', pr.id, 'loja_id', pr.loja_id, 'nome', pr.nome, 'descricao', pr.descricao, 'tipo', pr.tipo,
--     'desconto_percent', pr.desconto_percent, 'desconto_valor', pr.desconto_valor,
--     'produto_id', pr.produto_id, 'produto_ids', coalesce(pr.produto_ids, '[]'::jsonb), 'categoria_id', pr.categoria_id,
--     'data_inicio', pr.data_inicio, 'data_fim', pr.data_fim, 'hora_inicio', pr.hora_inicio, 'hora_fim', pr.hora_fim,
--     'dias_semana', coalesce(pr.dias_semana, '[]'::jsonb),
--     'mostrar_cardapio', pr.mostrar_cardapio, 'mostrar_tablet', pr.mostrar_tablet, 'ativo', pr.ativo
--   );
-- end;
-- $function$;
-- CREATE OR REPLACE FUNCTION public.app_atualizar_promocao(p_promocao_id bigint, p_nome text, p_descricao text DEFAULT NULL::text, p_tipo text DEFAULT 'percentual'::text, p_desconto_percent numeric DEFAULT NULL::numeric, p_desconto_valor numeric DEFAULT NULL::numeric, p_produto_id bigint DEFAULT NULL::bigint, p_produto_ids jsonb DEFAULT '[]'::jsonb, p_categoria_id bigint DEFAULT NULL::bigint, p_data_inicio date DEFAULT NULL::date, p_data_fim date DEFAULT NULL::date, p_hora_inicio time without time zone DEFAULT NULL::time without time zone, p_hora_fim time without time zone DEFAULT NULL::time without time zone, p_dias_semana jsonb DEFAULT NULL::jsonb, p_mostrar_cardapio boolean DEFAULT true, p_mostrar_tablet boolean DEFAULT true, p_ativo boolean DEFAULT true)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public'
-- AS $function$
-- declare
--   v_email  text := public.app_caller_email();
--   v_caller public.tab_usuarios%rowtype;
--   v_admin  boolean;
--   v_atual  public.tab_promocoes%rowtype;
--   v_nome   text;
--   v_produto_ids bigint[];
--   pr public.tab_promocoes%rowtype;
-- begin
--   if v_email is null or trim(v_email) = '' then
--     raise exception 'not_authenticated';
--   end if;
--   select * into v_caller
--   from public.tab_usuarios u
--   where lower(trim(u.email)) = lower(trim(v_email))
--   limit 1;
--   if not found then
--     raise exception 'not_authenticated';
--   end if;
--   if coalesce(v_caller.ativo, false) is not true then
--     raise exception 'forbidden';
--   end if;
--   v_admin :=
--     coalesce(v_caller.super_admin, false)
--     or lower(coalesce(v_caller.perfil, '')) in (
--       'admin', 'administrador', 'admin geral', 'administrador geral',
--       'gestor', 'gerente'
--     )
--     or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));
--   if not v_admin then
--     raise exception 'forbidden';
--   end if;
--   select * into v_atual from public.tab_promocoes where id = p_promocao_id;
--   if not found then
--     raise exception 'promocao_nao_encontrada';
--   end if;
--   if not coalesce(v_caller.super_admin, false) then
--     if v_caller.loja_id is null or v_atual.loja_id is distinct from v_caller.loja_id then
--       raise exception 'forbidden';
--     end if;
--   end if;
--   v_nome := trim(coalesce(p_nome, ''));
--   if v_nome = '' then
--     raise exception 'promocao_nome_invalido';
--   end if;
--   if p_data_inicio is not null and p_data_fim is not null and p_data_fim < p_data_inicio then
--     raise exception 'periodo_invalido';
--   end if;
--   if p_produto_id is not null and not exists (
--     select 1 from public.tab_produtos p where p.id = p_produto_id and p.loja_id = v_atual.loja_id
--   ) then
--     raise exception 'produto_invalido';
--   end if;
--   if p_categoria_id is not null and not exists (
--     select 1 from public.tab_categorias c where c.id = p_categoria_id and c.loja_id = v_atual.loja_id
--   ) then
--     raise exception 'categoria_invalida';
--   end if;
--   if p_produto_ids is not null and jsonb_typeof(p_produto_ids) = 'array' and jsonb_array_length(p_produto_ids) > 0 then
--     select array_agg(distinct elem::bigint) into v_produto_ids
--     from jsonb_array_elements_text(p_produto_ids) as elem;
--     if exists (
--       select 1 from unnest(v_produto_ids) as pid
--       where not exists (select 1 from public.tab_produtos p where p.id = pid and p.loja_id = v_atual.loja_id)
--     ) then
--       raise exception 'produto_invalido';
--     end if;
--   end if;
--   update public.tab_promocoes set
--     nome = v_nome, descricao = p_descricao, tipo = case when p_tipo = 'valor' then 'valor' else 'percentual' end,
--     desconto_percent = p_desconto_percent, desconto_valor = p_desconto_valor,
--     produto_id = p_produto_id, produto_ids = coalesce(p_produto_ids, '[]'::jsonb), categoria_id = p_categoria_id,
--     data_inicio = p_data_inicio, data_fim = p_data_fim, hora_inicio = p_hora_inicio, hora_fim = p_hora_fim,
--     dias_semana = p_dias_semana, mostrar_cardapio = coalesce(p_mostrar_cardapio, true),
--     mostrar_tablet = coalesce(p_mostrar_tablet, true), ativo = coalesce(p_ativo, true),
--     atualizado_em = now()
--   where id = p_promocao_id
--   returning * into pr;
--   return jsonb_build_object(
--     'id', pr.id, 'loja_id', pr.loja_id, 'nome', pr.nome, 'descricao', pr.descricao, 'tipo', pr.tipo,
--     'desconto_percent', pr.desconto_percent, 'desconto_valor', pr.desconto_valor,
--     'produto_id', pr.produto_id, 'produto_ids', coalesce(pr.produto_ids, '[]'::jsonb), 'categoria_id', pr.categoria_id,
--     'data_inicio', pr.data_inicio, 'data_fim', pr.data_fim, 'hora_inicio', pr.hora_inicio, 'hora_fim', pr.hora_fim,
--     'dias_semana', coalesce(pr.dias_semana, '[]'::jsonb),
--     'mostrar_cardapio', pr.mostrar_cardapio, 'mostrar_tablet', pr.mostrar_tablet, 'ativo', pr.ativo
--   );
-- end;
-- $function$;
-- ════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.app_criar_promocao(p_loja_id bigint, p_nome text, p_descricao text DEFAULT NULL::text, p_tipo text DEFAULT 'percentual'::text, p_desconto_percent numeric DEFAULT NULL::numeric, p_desconto_valor numeric DEFAULT NULL::numeric, p_produto_id bigint DEFAULT NULL::bigint, p_produto_ids jsonb DEFAULT '[]'::jsonb, p_categoria_id bigint DEFAULT NULL::bigint, p_data_inicio date DEFAULT NULL::date, p_data_fim date DEFAULT NULL::date, p_hora_inicio time without time zone DEFAULT NULL::time without time zone, p_hora_fim time without time zone DEFAULT NULL::time without time zone, p_dias_semana jsonb DEFAULT NULL::jsonb, p_mostrar_cardapio boolean DEFAULT true, p_mostrar_tablet boolean DEFAULT true, p_ativo boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_admin  boolean;
  v_loja   bigint;
  v_nome   text;
  v_produto_ids bigint[];
  pr public.tab_promocoes%rowtype;
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;

  select * into v_caller
  from public.tab_usuarios u
  where lower(trim(u.email)) = lower(trim(v_email))
  limit 1;

  if not found then
    raise exception 'not_authenticated';
  end if;

  if coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;

  v_admin :=
    coalesce(v_caller.super_admin, false)
    or lower(coalesce(v_caller.perfil, '')) in (
      'admin', 'administrador', 'admin geral', 'administrador geral',
      'gestor', 'gerente'
    )
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));

  if not v_admin then
    raise exception 'forbidden';
  end if;

  if coalesce(v_caller.super_admin, false) then
    if p_loja_id is null then
      raise exception 'loja_obrigatoria';
    end if;
    if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id) then
      raise exception 'loja_invalida';
    end if;
    v_loja := p_loja_id;
  else
    if v_caller.loja_id is null then
      raise exception 'forbidden';
    end if;
    v_loja := v_caller.loja_id; -- nunca confia em p_loja_id do cliente
  end if;

  v_nome := trim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception 'promocao_nome_invalido';
  end if;
  if p_data_inicio is not null and p_data_fim is not null and p_data_fim < p_data_inicio then
    raise exception 'periodo_invalido';
  end if;

  -- Hardening 124.4: produto_id/categoria_id/produto_ids são FKs
  -- tenant-specific (tab_produtos/tab_categorias têm loja_id) — sem esta
  -- checagem, uma promoção poderia referenciar produto/categoria de OUTRA
  -- loja. Um único id inválido/cross-tenant em produto_ids aborta a
  -- operação inteira (nunca aceita array parcialmente válido).
  if p_produto_id is not null and not exists (
    select 1 from public.tab_produtos p where p.id = p_produto_id and p.loja_id = v_loja
  ) then
    raise exception 'produto_invalido';
  end if;

  if p_categoria_id is not null and not exists (
    select 1 from public.tab_categorias c where c.id = p_categoria_id and c.loja_id = v_loja
  ) then
    raise exception 'categoria_invalida';
  end if;

  if p_produto_ids is not null and jsonb_typeof(p_produto_ids) = 'array' and jsonb_array_length(p_produto_ids) > 0 then
    select array_agg(distinct elem::bigint) into v_produto_ids
    from jsonb_array_elements_text(p_produto_ids) as elem;

    if exists (
      select 1 from unnest(v_produto_ids) as pid
      where not exists (select 1 from public.tab_produtos p where p.id = pid and p.loja_id = v_loja)
    ) then
      raise exception 'produto_invalido';
    end if;
  end if;

  insert into public.tab_promocoes (
    loja_id, nome, descricao, tipo, desconto_percent, desconto_valor, produto_id, produto_ids,
    categoria_id, data_inicio, data_fim, hora_inicio, hora_fim, dias_semana,
    mostrar_cardapio, mostrar_tablet, ativo
  ) values (
    v_loja, v_nome, p_descricao,
    case when p_tipo in ('percentual', 'valor', 'combo', 'destaque', 'horario') then p_tipo else 'percentual' end,
    p_desconto_percent, p_desconto_valor, p_produto_id, coalesce(p_produto_ids, '[]'::jsonb),
    p_categoria_id, p_data_inicio, p_data_fim, p_hora_inicio, p_hora_fim, p_dias_semana,
    coalesce(p_mostrar_cardapio, true), coalesce(p_mostrar_tablet, true), coalesce(p_ativo, true)
  )
  returning * into pr;

  return jsonb_build_object(
    'id', pr.id, 'loja_id', pr.loja_id, 'nome', pr.nome, 'descricao', pr.descricao, 'tipo', pr.tipo,
    'desconto_percent', pr.desconto_percent, 'desconto_valor', pr.desconto_valor,
    'produto_id', pr.produto_id, 'produto_ids', coalesce(pr.produto_ids, '[]'::jsonb), 'categoria_id', pr.categoria_id,
    'data_inicio', pr.data_inicio, 'data_fim', pr.data_fim, 'hora_inicio', pr.hora_inicio, 'hora_fim', pr.hora_fim,
    'dias_semana', coalesce(pr.dias_semana, '[]'::jsonb),
    'mostrar_cardapio', pr.mostrar_cardapio, 'mostrar_tablet', pr.mostrar_tablet, 'ativo', pr.ativo
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.app_atualizar_promocao(p_promocao_id bigint, p_nome text, p_descricao text DEFAULT NULL::text, p_tipo text DEFAULT 'percentual'::text, p_desconto_percent numeric DEFAULT NULL::numeric, p_desconto_valor numeric DEFAULT NULL::numeric, p_produto_id bigint DEFAULT NULL::bigint, p_produto_ids jsonb DEFAULT '[]'::jsonb, p_categoria_id bigint DEFAULT NULL::bigint, p_data_inicio date DEFAULT NULL::date, p_data_fim date DEFAULT NULL::date, p_hora_inicio time without time zone DEFAULT NULL::time without time zone, p_hora_fim time without time zone DEFAULT NULL::time without time zone, p_dias_semana jsonb DEFAULT NULL::jsonb, p_mostrar_cardapio boolean DEFAULT true, p_mostrar_tablet boolean DEFAULT true, p_ativo boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_admin  boolean;
  v_atual  public.tab_promocoes%rowtype;
  v_nome   text;
  v_produto_ids bigint[];
  pr public.tab_promocoes%rowtype;
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;

  select * into v_caller
  from public.tab_usuarios u
  where lower(trim(u.email)) = lower(trim(v_email))
  limit 1;

  if not found then
    raise exception 'not_authenticated';
  end if;

  if coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;

  v_admin :=
    coalesce(v_caller.super_admin, false)
    or lower(coalesce(v_caller.perfil, '')) in (
      'admin', 'administrador', 'admin geral', 'administrador geral',
      'gestor', 'gerente'
    )
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));

  if not v_admin then
    raise exception 'forbidden';
  end if;

  select * into v_atual from public.tab_promocoes where id = p_promocao_id;
  if not found then
    raise exception 'promocao_nao_encontrada';
  end if;

  if not coalesce(v_caller.super_admin, false) then
    if v_caller.loja_id is null or v_atual.loja_id is distinct from v_caller.loja_id then
      raise exception 'forbidden';
    end if;
  end if;

  v_nome := trim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception 'promocao_nome_invalido';
  end if;
  if p_data_inicio is not null and p_data_fim is not null and p_data_fim < p_data_inicio then
    raise exception 'periodo_invalido';
  end if;

  -- Hardening 124.4: mesma checagem de app_criar_promocao, mas contra
  -- v_atual.loja_id (loja REAL da promoção, imutável — esta RPC nem
  -- recebe p_loja_id).
  if p_produto_id is not null and not exists (
    select 1 from public.tab_produtos p where p.id = p_produto_id and p.loja_id = v_atual.loja_id
  ) then
    raise exception 'produto_invalido';
  end if;

  if p_categoria_id is not null and not exists (
    select 1 from public.tab_categorias c where c.id = p_categoria_id and c.loja_id = v_atual.loja_id
  ) then
    raise exception 'categoria_invalida';
  end if;

  if p_produto_ids is not null and jsonb_typeof(p_produto_ids) = 'array' and jsonb_array_length(p_produto_ids) > 0 then
    select array_agg(distinct elem::bigint) into v_produto_ids
    from jsonb_array_elements_text(p_produto_ids) as elem;

    if exists (
      select 1 from unnest(v_produto_ids) as pid
      where not exists (select 1 from public.tab_produtos p where p.id = pid and p.loja_id = v_atual.loja_id)
    ) then
      raise exception 'produto_invalido';
    end if;
  end if;

  update public.tab_promocoes set
    nome = v_nome, descricao = p_descricao,
    tipo = case when p_tipo in ('percentual', 'valor', 'combo', 'destaque', 'horario') then p_tipo else 'percentual' end,
    desconto_percent = p_desconto_percent, desconto_valor = p_desconto_valor,
    produto_id = p_produto_id, produto_ids = coalesce(p_produto_ids, '[]'::jsonb), categoria_id = p_categoria_id,
    data_inicio = p_data_inicio, data_fim = p_data_fim, hora_inicio = p_hora_inicio, hora_fim = p_hora_fim,
    dias_semana = p_dias_semana, mostrar_cardapio = coalesce(p_mostrar_cardapio, true),
    mostrar_tablet = coalesce(p_mostrar_tablet, true), ativo = coalesce(p_ativo, true),
    atualizado_em = now()
  where id = p_promocao_id
  returning * into pr;

  return jsonb_build_object(
    'id', pr.id, 'loja_id', pr.loja_id, 'nome', pr.nome, 'descricao', pr.descricao, 'tipo', pr.tipo,
    'desconto_percent', pr.desconto_percent, 'desconto_valor', pr.desconto_valor,
    'produto_id', pr.produto_id, 'produto_ids', coalesce(pr.produto_ids, '[]'::jsonb), 'categoria_id', pr.categoria_id,
    'data_inicio', pr.data_inicio, 'data_fim', pr.data_fim, 'hora_inicio', pr.hora_inicio, 'hora_fim', pr.hora_fim,
    'dias_semana', coalesce(pr.dias_semana, '[]'::jsonb),
    'mostrar_cardapio', pr.mostrar_cardapio, 'mostrar_tablet', pr.mostrar_tablet, 'ativo', pr.ativo
  );
end;
$function$;
