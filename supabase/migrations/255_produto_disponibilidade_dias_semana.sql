-- ════════════════════════════════════════════════════════════
-- 255 — Disponibilidade de produto por dia da semana
--
-- Permite marcar um produto como vendável só em certos dias da semana
-- (ex.: "Marmitex de Stogonoff" só terça e quinta), de forma genérica para
-- qualquer loja (multi-tenant) e refletida automaticamente em TODAS as
-- superfícies de venda (cardápio público, Tablet, PDV) e no atendente de
-- IA do WhatsApp — sem job/cron: calculado em tempo real no SQL a cada
-- leitura, seguindo o mesmo padrão (sem cron) já usado por
-- tab_lojas.funcionamento, tab_cupons e tab_promocoes.dias_semana.
--
-- Decisão arquitetural (ver docs/dev — plano desta tarefa): o cálculo é
-- feito no SERVIDOR (SQL), não client-side como o padrão de
-- `promocaoVigente()` em src/App.jsx. Motivo: o atendente de IA do
-- WhatsApp (supabase/functions/whatsapp-evolution/ia.js) roda como Edge
-- Function e só herda o que a RPC pública devolve — calculando no SQL,
-- a IA, o cardápio público, o Tablet e o PDV herdam a regra
-- automaticamente, sem duplicar o cálculo de dia/fuso em JS do app E em
-- JS da edge function. A "virada da meia-noite" é automática por
-- natureza (cada chamada recalcula com now() na timezone da loja).
--
-- `dias_disponibilidade`: mesma convenção de tab_promocoes.dias_semana —
-- jsonb, array de inteiros 0..6 (0=domingo..6=sábado). null ou [] = todos
-- os dias (comportamento atual, não quebra nenhum produto existente).
--
-- `app_listar_produtos` (Admin/Tablet/PDV, todos lendo do mesmo state
-- `products`) PRECISA manter `disponivel` CRU (só o toggle manual) para
-- não corromper a tela de edição do produto — por isso ganha um campo
-- NOVO `disponivel_hoje` (valor efetivo) ao lado dele.
-- `pub_produtos_publico` (cardápio público + IA do WhatsApp) sobrescreve
-- `disponivel` com o valor efetivo diretamente — ninguém edita produto a
-- partir dali, então não há risco de corromper nada.
-- ════════════════════════════════════════════════════════════

alter table public.tab_produtos
  add column if not exists dias_disponibilidade jsonb;

comment on column public.tab_produtos.dias_disponibilidade is
  'Dias da semana em que o produto pode ser vendido (jsonb array de inteiros '
  '0=domingo..6=sábado). null/[] = todos os dias (padrão).';

-- ────────────────────────────────────────────────────────────
-- 1) produto_disponivel_hoje — função pura, reutilizável, equivalente SQL
--    de promocaoVigente() mas usando o fuso da LOJA (nunca o do
--    dispositivo/servidor), corrigindo a mistura UTC/local que a versão
--    client-side de promoções tem hoje.
-- ────────────────────────────────────────────────────────────
create or replace function public.produto_disponivel_hoje(
  p_disponivel boolean,
  p_dias       jsonb,
  p_tz         text
) returns boolean
language plpgsql
stable
as $$
declare
  v_tz  text;
  v_dow int;
begin
  if coalesce(p_disponivel, true) is false then
    return false;
  end if;
  if p_dias is null or jsonb_typeof(p_dias) is distinct from 'array' or jsonb_array_length(p_dias) = 0 then
    return true;
  end if;
  v_tz := nullif(trim(coalesce(p_tz, '')), '');
  if v_tz is null then v_tz := 'America/Sao_Paulo'; end if;
  begin
    v_dow := extract(dow from (now() at time zone v_tz))::int;
  exception when others then
    v_dow := extract(dow from (now() at time zone 'America/Sao_Paulo'))::int;
  end;
  return exists (
    select 1 from jsonb_array_elements_text(p_dias) d where d.value::int = v_dow
  );
end;
$$;

comment on function public.produto_disponivel_hoje(boolean, jsonb, text) is
  'Disponibilidade efetiva de um produto agora: respeita o toggle manual '
  '(disponivel) e a regra de dia-da-semana (dias_disponibilidade), calculada '
  'na timezone da loja. Reaproveitável por qualquer RPC/tela.';

-- ────────────────────────────────────────────────────────────
-- 2) pub_produtos_publico — cardápio público + IA do WhatsApp.
--    Mesmo contrato de saída da migration 123: zero mudança em
--    ia.js/CardapioProdutoCard.jsx. `disponivel` passa a ser o valor
--    EFETIVO (manual AND dia permitido).
-- ────────────────────────────────────────────────────────────
create or replace function public.pub_produtos_publico(p_loja_id bigint)
returns table(
  id             bigint,
  loja_id        bigint,
  nome           text,
  categoria      text,
  categoria_id   bigint,
  ordem_exibicao integer,
  preco          numeric,
  tempo_preparo  text,
  descricao      text,
  destaque       text,
  url_imagem     text,
  ingredientes   text[],
  adicionais     jsonb,
  disponivel     boolean,
  is_featured    boolean,
  featured_label text,
  featured_order integer,
  visivel_qr     boolean,
  visivel_externo boolean,
  setor_id       bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz text;
begin
  if p_loja_id is null then
    raise exception 'Loja inválida.';
  end if;
  if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id and l.ativo = true) then
    raise exception 'Estabelecimento indisponível no momento.';
  end if;

  select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '')
    into v_tz
    from public.tab_lojas l
   where l.id = p_loja_id;
  if v_tz is null then v_tz := 'America/Sao_Paulo'; end if;

  return query
    select p.id, p.loja_id, p.nome, p.categoria, p.categoria_id,
           p.ordem_exibicao, p.preco, p.tempo_preparo, p.descricao,
           p.destaque, p.url_imagem,
           coalesce(p.ingredientes, '{}'::text[]),
           coalesce(p.adicionais, '[]'::jsonb),
           public.produto_disponivel_hoje(p.disponivel, p.dias_disponibilidade, v_tz),
           p.is_featured, p.featured_label, p.featured_order,
           p.visivel_qr, p.visivel_externo, p.setor_id
      from public.tab_produtos p
     where p.loja_id = p_loja_id
       and p.ativo = true
     order by p.id;
end;
$$;

revoke all on function public.pub_produtos_publico(bigint) from public;
revoke all on function public.pub_produtos_publico(bigint) from anon, authenticated;
grant execute on function public.pub_produtos_publico(bigint) to anon, authenticated;

-- ────────────────────────────────────────────────────────────
-- 3) app_listar_produtos — Admin/Tablet/PDV. `disponivel` continua CRU
--    (preserva a edição do toggle manual no admin); ganha `disponivel_hoje`
--    (efetivo) e `dias_disponibilidade` (cru, para a UI de edição) nos
--    3 ramos (super admin, admin/gestor da loja, operacional).
-- ────────────────────────────────────────────────────────────
create or replace function public.app_listar_produtos()
returns setof jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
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

  -- OPERACIONAL/não-admin: só produtos da própria loja; campos
  -- administrativos/fiscais nunca revelam o valor real.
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
      'custo', null, 'ncm_id', null, 'cfop_id', null, 'pis_id', null,
      'cofins_id', null, 'ipi_id', null, 'cest_id', null,
      'loja_fiscal_regra_id', null,
      'fiscal', '{}'::jsonb, 'operacao', '{}'::jsonb,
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
$$;

revoke all on function public.app_listar_produtos() from public;
revoke all on function public.app_listar_produtos() from anon, authenticated;
grant execute on function public.app_listar_produtos() to authenticated;

comment on function public.app_listar_produtos() is
  'Lista produtos visíveis ao caller (security definer; ignora RLS). '
  'Operacional recebe custo/campos fiscais nulos; admin/super recebem valores reais. '
  'disponivel é cru (toggle manual); disponivel_hoje é o valor efetivo (dia-da-semana).';


-- ────────────────────────────────────────────────────────────
-- 4) app_atualizar_disponibilidade_dias — RPC NOVA e dedicada, só para
--    dias_disponibilidade. Propositalmente FORA de app_atualizar_produto/
--    app_criar_produto: essas duas são rastreadas pelo write fence do PDB
--    (server/db-release-write-fence-manifest.js, família MIG146_PRODUTOS,
--    migration 146) — um pipeline de release do banco INTENCIONALMENTE
--    congelado (ver docs/dev/CURRENT_BASELINE.md e CLAUDE.md: "PDB
--    permanece congelado em 72.5%, salvo retomada explícita"). Mudar o
--    corpo de qualquer função dessa lista quebra o inventário/hash que o
--    pipeline usa para detectar drift, e isso só deve ser feito numa
--    retomada explícita do PDB, não de carona numa feature de produto.
--    Uma RPC nova, de escopo estreito (só esta coluna), não entra nessa
--    lista — mesmo nível de segurança (auth, admin, posse da loja), sem
--    tocar no inventário congelado.
-- ────────────────────────────────────────────────────────────
create or replace function public.app_atualizar_disponibilidade_dias(p_produto_id bigint, p_dias jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_admin  boolean;
  v_atual  public.tab_produtos%rowtype;
  v_dias_validados jsonb;
  p public.tab_produtos%rowtype;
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

  select * into v_atual from public.tab_produtos where id = p_produto_id;
  if not found then
    raise exception 'produto_nao_encontrado';
  end if;

  if not coalesce(v_caller.super_admin, false) then
    if v_caller.loja_id is null or v_atual.loja_id is distinct from v_caller.loja_id then
      raise exception 'forbidden';
    end if;
  end if;

  if p_dias is not null and jsonb_typeof(p_dias) = 'array' then
    select coalesce(jsonb_agg(d.value::int), 'null'::jsonb) into v_dias_validados
      from jsonb_array_elements_text(p_dias) d
     where d.value ~ '^[0-6]$';
  else
    v_dias_validados := null;
  end if;

  -- PROD ainda não tem o write fence (PDB-I2D1 congelado antes da migration
  -- 160/162) — chama o guard só onde ele existe (HML), pra esta migration
  -- funcionar idêntica nos dois ambientes sem quebrar em PROD.
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    perform public.app_assert_business_write_allowed(null, null);
  end if;

  update public.tab_produtos set dias_disponibilidade = v_dias_validados
  where id = p_produto_id
  returning * into p;

  return to_jsonb(p);
end;
$$;

revoke all on function public.app_atualizar_disponibilidade_dias(bigint, jsonb) from public;
revoke all on function public.app_atualizar_disponibilidade_dias(bigint, jsonb) from anon, authenticated;
grant execute on function public.app_atualizar_disponibilidade_dias(bigint, jsonb) to authenticated;

comment on function public.app_atualizar_disponibilidade_dias(bigint, jsonb) is
  'Grava os dias da semana em que um produto pode ser vendido (null/[] = '
  'todos os dias). RPC dedicada e estreita — propositalmente fora de '
  'app_atualizar_produto/app_criar_produto para não tocar no write fence '
  'do PDB (congelado). Ver comentário acima da definição.';

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- create or replace function public.pub_produtos_publico(p_loja_id bigint)
-- returns table(
--   id             bigint,
--   loja_id        bigint,
--   nome           text,
--   categoria      text,
--   categoria_id   bigint,
--   ordem_exibicao integer,
--   preco          numeric,
--   tempo_preparo  text,
--   descricao      text,
--   destaque       text,
--   url_imagem     text,
--   ingredientes   text[],
--   adicionais     jsonb,
--   disponivel     boolean,
--   is_featured    boolean,
--   featured_label text,
--   featured_order integer,
--   visivel_qr     boolean,
--   visivel_externo boolean,
--   setor_id       bigint
-- )
-- language plpgsql
-- stable
-- security definer
-- set search_path = public
-- as $$
-- begin
--   if p_loja_id is null then
--     raise exception 'Loja inválida.';
--   end if;
--   if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id and l.ativo = true) then
--     raise exception 'Estabelecimento indisponível no momento.';
--   end if;
--
--   return query
--     select p.id, p.loja_id, p.nome, p.categoria, p.categoria_id,
--            p.ordem_exibicao, p.preco, p.tempo_preparo, p.descricao,
--            p.destaque, p.url_imagem,
--            coalesce(p.ingredientes, '{}'::text[]),
--            coalesce(p.adicionais, '[]'::jsonb),
--            p.disponivel, p.is_featured, p.featured_label, p.featured_order,
--            p.visivel_qr, p.visivel_externo, p.setor_id
--       from public.tab_produtos p
--      where p.loja_id = p_loja_id
--        and p.ativo = true
--      order by p.id;
-- end;
-- $$;
-- revoke all on function public.pub_produtos_publico(bigint) from public;
-- revoke all on function public.pub_produtos_publico(bigint) from anon, authenticated;
-- grant execute on function public.pub_produtos_publico(bigint) to anon, authenticated;
-- create or replace function public.app_listar_produtos()
-- returns setof jsonb
-- language plpgsql
-- stable
-- security definer
-- set search_path = public
-- as $$
-- declare
--   v_email  text := public.app_caller_email();
--   v_caller public.tab_usuarios%rowtype;
--   v_admin  boolean;
-- begin
--   if v_email is null or v_email = '' then
--     return;
--   end if;
--
--   select * into v_caller
--   from public.tab_usuarios u
--   where lower(trim(u.email)) = v_email
--   limit 1;
--
--   if not found then
--     return;
--   end if;
--
--   if coalesce(v_caller.ativo, true) = false then
--     return;
--   end if;
--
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
--         'operacao', coalesce(p.operacao, '{}'::jsonb)
--       )
--       from public.tab_produtos p
--       order by p.id;
--     return;
--   end if;
--
--   if v_caller.loja_id is null then
--     return;
--   end if;
--
--   v_admin :=
--     lower(coalesce(v_caller.perfil, '')) in (
--       'admin', 'administrador', 'admin geral', 'administrador geral',
--       'gestor', 'gerente'
--     )
--     or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));
--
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
--         'operacao', coalesce(p.operacao, '{}'::jsonb)
--       )
--       from public.tab_produtos p
--       where p.loja_id = v_caller.loja_id
--       order by p.id;
--     return;
--   end if;
--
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
--       'fiscal', '{}'::jsonb, 'operacao', '{}'::jsonb
--     )
--     from public.tab_produtos p
--     where p.loja_id = v_caller.loja_id
--     order by p.id;
-- end;
-- $$;
-- revoke all on function public.app_listar_produtos() from public;
-- revoke all on function public.app_listar_produtos() from anon, authenticated;
-- grant execute on function public.app_listar_produtos() to authenticated;
-- comment on function public.app_listar_produtos() is
--   'Lista produtos visíveis ao caller (security definer; ignora RLS). '
--   'Operacional recebe custo/campos fiscais nulos; admin/super recebem valores reais.';
-- drop function if exists public.app_atualizar_disponibilidade_dias(bigint, jsonb);
-- drop function if exists public.produto_disponivel_hoje(boolean, jsonb, text);
-- alter table public.tab_produtos drop column if exists dias_disponibilidade;
-- ════════════════════════════════════════════════════════════
