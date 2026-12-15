-- ════════════════════════════════════════════════════════════════════════
--  345 — iFood: pedidos pela API (cozinha, pagamento e nota).
--
--  Escopo-release: hml
--
--  Depende da 242 (loja_integracao_ifood, produto_canal_externo), da 247
--  (tab_pedidos.origem), da 291 (taxa de entrega) e da 207 (endereço).
--
--  O que cria:
--    • tab_ifood_pedido  — situação de cada pedido do iFood (antes e depois da cozinha);
--    • tab_ifood_evento  — eventos já tratados (o iFood reenvia);
--    • tab_ifood_token   — token da API guardado entre chamadas;
--    • configuração por loja em loja_integracao_ifood (aceite, nota, formas de pagamento);
--    • funções para criar o pedido na cozinha, dar baixa, cancelar e vincular item;
--    • tela 'ifood' no módulo Delivery e agendamento da busca a cada 30 segundos.
--
--  As tabelas novas só são acessíveis pela service_role (servidor). O navegador
--  nunca lê nem grava direto: passa por /api/ifood-webhook ou pelas funções abaixo.
--
--  Agendamento (opcional, por ambiente): criar no Vault os segredos
--  "ifood_sync_url" (URL completa de /api/ifood-webhook) e "ifood_sync_secret"
--  (igual à variável IFOOD_SYNC_SECRET do servidor). Sem eles, a busca só
--  acontece com a tela iFood aberta.
--
--  Rollback:
--   do $r$
--   begin
--     if to_regclass('cron.job') is not null then
--       execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'pp-ifood-sync'$q$;
--     end if;
--   end $r$;
-- drop function if exists public.ifood_disparar_sync();
-- drop function if exists public.app_ifood_contexto(bigint);
-- drop function if exists public.app_ifood_novos(bigint);
-- drop function if exists public.app_ifood_baixar(bigint);
-- drop function if exists public.app_ifood_criar_pedido(bigint);
-- drop function if exists public.app_ifood_cancelar(bigint, text);
-- drop function if exists public.app_ifood_vincular(bigint, integer, bigint);
-- drop table if exists public.tab_ifood_evento, public.tab_ifood_pedido, public.tab_ifood_token;
-- ════════════════════════════════════════════════════════════════════════

do $$
begin
  if to_regclass('public.loja_integracao_ifood') is null or to_regclass('public.produto_canal_externo') is null then
    raise exception 'precheck 345: rode antes a migration 242; nada foi alterado.';
  end if;
  if to_regclass('public.tab_pedido_endereco') is null then
    raise exception 'precheck 345: rode antes a migration 207; nada foi alterado.';
  end if;
  if to_regprocedure('public.app_pp_quem_chama()') is null then
    raise exception 'precheck 345: rode antes a migration 218; nada foi alterado.';
  end if;
end $$;

-- ── 1) Configuração da loja ─────────────────────────────────
alter table public.loja_integracao_ifood
  add column if not exists aceitar_automatico boolean not null default false,
  add column if not exists nfce_automatica    boolean not null default false,
  add column if not exists forma_online_id    bigint,
  add column if not exists forma_dinheiro_id  bigint,
  add column if not exists forma_cartao_id    bigint,
  add column if not exists ultima_sincronizacao timestamptz,
  add column if not exists ultimo_erro        text;

-- ── 2) Tabelas ──────────────────────────────────────────────
create table if not exists public.tab_ifood_pedido (
  id                bigint generated always as identity primary key,
  loja_id           bigint not null references public.tab_lojas(id),
  ifood_id          text not null unique,
  numero_ifood      text,
  status            text not null default 'novo'
                    check (status in ('novo','aceito','preparando','pronto','despachado','concluido','cancelado')),
  tipo              text not null default 'DELIVERY' check (tipo in ('DELIVERY','TAKEOUT','DINE_IN')),
  entregue_por      text check (entregue_por in ('IFOOD','MERCHANT')),
  agendado_para     timestamptz,
  preparar_em       timestamptz,
  confirmar_ate     timestamptz,
  cliente           text not null default 'Cliente iFood',
  telefone          text,
  documento         text,
  codigo_retirada   text,
  observacao        text,
  itens             jsonb not null default '[]'::jsonb,
  endereco          jsonb,
  subtotal          numeric(12,2) not null default 0,
  taxa_entrega      numeric(12,2) not null default 0,
  desconto_loja     numeric(12,2) not null default 0,
  total             numeric(12,2) not null default 0,
  total_cliente     numeric(12,2) not null default 0,
  pagamento_tipo    text not null default 'online' check (pagamento_tipo in ('online','dinheiro','cartao')),
  troco_para        numeric(12,2),
  pedido_id         text references public.tab_pedidos(id) on delete set null,
  pago_em           timestamptz,
  aviso             text,
  estorno_pendente  boolean not null default false,
  teste             boolean not null default false,
  detalhes          jsonb not null default '{}'::jsonb,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);
create index if not exists tab_ifood_pedido_loja_idx on public.tab_ifood_pedido (loja_id, status, criado_em desc);
create unique index if not exists tab_ifood_pedido_pedido_uk on public.tab_ifood_pedido (pedido_id) where pedido_id is not null;

create table if not exists public.tab_ifood_evento (
  id          text primary key,
  ifood_id    text,
  codigo      text,
  recebido_em timestamptz not null default now()
);

create table if not exists public.tab_ifood_token (
  id        integer primary key default 1 check (id = 1),
  token     text not null,
  expira_em timestamptz not null
);

do $$
declare t text;
begin
  foreach t in array array['tab_ifood_pedido','tab_ifood_evento','tab_ifood_token'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Trava de manutenção nas tabelas da integração.
do $$
begin
  if to_regprocedure('public.app_maintenance_business_write_trigger()') is not null then
    drop trigger if exists aaa_maintenance_guard_tab_ifood_pedido on public.tab_ifood_pedido;
    create trigger aaa_maintenance_guard_tab_ifood_pedido
      before insert or update or delete on public.tab_ifood_pedido
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_ifood_evento on public.tab_ifood_evento;
    create trigger aaa_maintenance_guard_tab_ifood_evento
      before insert or update or delete on public.tab_ifood_evento
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_ifood_token on public.tab_ifood_token;
    create trigger aaa_maintenance_guard_tab_ifood_token
      before insert or update or delete on public.tab_ifood_token
      for each statement
      execute function public.app_maintenance_business_write_trigger();
  end if;
end $$;

-- ── 3) Taxa de entrega: a do iFood é a cobrada pelo iFood ───
-- Mesmo corpo da 291; só o pedido criado pelo servidor com origem 'ifood'
-- mantém o valor informado (a taxa da loja não se aplica a ele).
create or replace function public.app_pp_pedido_taxa_entrega()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_itens numeric;
begin
  if tg_op = 'UPDATE' then
    new.taxa_entrega := old.taxa_entrega;   -- valor guardado na criação não muda
    return new;
  end if;

  if new.origem = 'ifood' and coalesce(auth.role(), '') = 'service_role' then
    new.taxa_entrega := greatest(0, coalesce(new.taxa_entrega, 0));
    return new;
  end if;

  if coalesce(new.mesa, '') ~* '^\s*Externo · Entrega\y' and new.loja_id is not null then
    new.taxa_entrega := public.app_pp_taxa_entrega_da_loja(new.loja_id);
  else
    new.taxa_entrega := 0;
  end if;

  -- "Troco para" precisa cobrir itens + taxa (a pub_criar_pedido_v2 só confere os itens).
  if new.taxa_entrega > 0 and new.pagamento_troco_para is not null then
    select coalesce(sum(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0)), 0)
      into v_itens
      from jsonb_array_elements(case when jsonb_typeof(new.itens) = 'array' then new.itens else '[]'::jsonb end) e;
    if new.pagamento_troco_para < round(v_itens, 2) + new.taxa_entrega then
      raise exception 'PPV2: O valor deve ser de pelo menos % (total do pedido com a taxa de entrega).',
        ('R$ ' || replace(trim(to_char(round(v_itens, 2) + new.taxa_entrega, '999999990.00')), '.', ','));
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.app_pp_pedido_taxa_entrega() from public, anon, authenticated;

-- ── 4) Pedido aceito vai para a cozinha ─────────────────────
create or replace function public.app_ifood_criar_pedido(p_ifood_pedido_id bigint)
returns text language plpgsql security definer set search_path = public as $$
declare
  r       public.tab_ifood_pedido%rowtype;
  v_id    text;
  v_itens jsonb;
  v_obs   text;
begin
  perform public.app_assert_business_write_allowed(null, null);

  select * into r from public.tab_ifood_pedido where id = p_ifood_pedido_id for update;
  if not found then raise exception 'ifood_pedido_nao_encontrado'; end if;
  if r.pedido_id is not null then return r.pedido_id; end if;
  if r.status = 'cancelado' then raise exception 'ifood_pedido_cancelado'; end if;
  if jsonb_typeof(r.itens) is distinct from 'array' or jsonb_array_length(r.itens) = 0 then
    raise exception 'ifood_pedido_sem_itens';
  end if;

  v_obs := 'iFood ' || coalesce('#' || r.numero_ifood, '')
           || coalesce(' · Retirada ' || nullif(btrim(r.codigo_retirada), ''), '')
           || coalesce(' · ' || nullif(btrim(r.observacao), ''), '');
  v_itens := jsonb_set(r.itens, '{0,orderObservation}', to_jsonb(v_obs), true);

  for v_try in 1 .. 5 loop
    v_id := 'PED-'
      || lpad((floor(extract(epoch from clock_timestamp()) * 1000)::bigint % 10000000)::text, 7, '0')
      || lpad((floor(random() * 90) + 10)::text, 2, '0');
    begin
      insert into public.tab_pedidos (
        id, mesa, comanda, cliente, cliente_telefone, status, status_pagamento,
        itens, loja_id, origem, taxa_entrega, pagamento_troco_para
      ) values (
        v_id,
        case r.tipo when 'TAKEOUT' then 'Externo · Retirada' when 'DINE_IN' then 'Externo · Consumo no local' else 'Externo · Entrega' end,
        'IFOOD-' || coalesce(nullif(r.numero_ifood, ''), r.id::text),
        r.cliente, r.telefone, 'recebido', 'aberto',
        v_itens, r.loja_id, 'ifood', r.taxa_entrega, r.troco_para
      );
      exit;
    exception when unique_violation then
      if v_try = 5 then raise; end if;
    end;
  end loop;

  if r.endereco is not null and jsonb_typeof(r.endereco) = 'object' then
    insert into public.tab_pedido_endereco (pedido_id, loja_id, endereco)
    values (v_id, r.loja_id, r.endereco)
    on conflict (pedido_id) do nothing;
  end if;

  update public.tab_ifood_pedido set pedido_id = v_id, atualizado_em = now() where id = r.id;
  return v_id;
end;
$$;
revoke all on function public.app_ifood_criar_pedido(bigint) from public, anon, authenticated;
grant execute on function public.app_ifood_criar_pedido(bigint) to service_role;

-- ── 5) Cancelamento vindo do iFood ──────────────────────────
create or replace function public.app_ifood_cancelar(p_ifood_pedido_id bigint, p_motivo text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  r      public.tab_ifood_pedido%rowtype;
  v_pago boolean := false;
begin
  perform public.app_assert_business_write_allowed(null, null);

  select * into r from public.tab_ifood_pedido where id = p_ifood_pedido_id for update;
  if not found then raise exception 'ifood_pedido_nao_encontrado'; end if;

  if r.pedido_id is not null then
    select p.status_pagamento = 'pago' into v_pago from public.tab_pedidos p where p.id = r.pedido_id for update;
    if not coalesce(v_pago, false) then
      update public.tab_pedidos
         set status = 'cancelado', motivo_cancelamento = left(coalesce(nullif(btrim(p_motivo), ''), 'Cancelado no iFood'), 300)
       where id = r.pedido_id and status <> 'cancelado';
    end if;
  end if;

  update public.tab_ifood_pedido
     set status = 'cancelado',
         aviso = left(coalesce(nullif(btrim(p_motivo), ''), 'Cancelado no iFood'), 300),
         -- venda já fechada: o valor precisa ser estornado por quem tem permissão.
         estorno_pendente = coalesce(v_pago, false),
         atualizado_em = now()
   where id = r.id;
  return coalesce(v_pago, false);
end;
$$;
revoke all on function public.app_ifood_cancelar(bigint, text) from public, anon, authenticated;
grant execute on function public.app_ifood_cancelar(bigint, text) to service_role;

-- ── 6) Vincular um item do iFood a um produto da loja ───────
create or replace function public.app_ifood_vincular(p_ifood_pedido_id bigint, p_indice integer, p_produto_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  r        public.tab_ifood_pedido%rowtype;
  v_nome   text;
  v_item   jsonb;
  v_codigo text;
  v_path   text[];
begin
  perform public.app_assert_business_write_allowed(null, null);

  select * into r from public.tab_ifood_pedido where id = p_ifood_pedido_id for update;
  if not found then raise exception 'ifood_pedido_nao_encontrado'; end if;
  select nome into v_nome from public.tab_produtos where id = p_produto_id and loja_id = r.loja_id;
  if v_nome is null then raise exception 'produto_nao_encontrado'; end if;
  v_item := r.itens -> p_indice;
  if v_item is null then raise exception 'item_nao_encontrado'; end if;

  v_path := array[p_indice::text];
  v_item := v_item || jsonb_build_object('productId', p_produto_id, 'name', v_nome, 'semVinculo', false);
  update public.tab_ifood_pedido set itens = jsonb_set(itens, v_path, v_item), atualizado_em = now() where id = r.id;

  -- Na cozinha/caixa só enquanto a venda não foi fechada.
  if r.pedido_id is not null then
    update public.tab_pedidos p
       set itens = jsonb_set(p.itens, v_path,
             (p.itens -> p_indice) || jsonb_build_object('productId', p_produto_id, 'name', v_nome, 'semVinculo', false))
     where p.id = r.pedido_id and p.status_pagamento <> 'pago' and p.itens -> p_indice is not null;
  end if;

  v_codigo := nullif(btrim(coalesce(v_item ->> 'codigoIfood', '')), '');
  if v_codigo is not null then
    insert into public.produto_canal_externo (loja_id, produto_id, canal, codigo_externo, ativo)
    values (r.loja_id, p_produto_id, 'ifood', left(v_codigo, 120), true)
    on conflict (loja_id, canal, codigo_externo) do update set produto_id = excluded.produto_id, ativo = true;
  end if;
end;
$$;
revoke all on function public.app_ifood_vincular(bigint, integer, bigint) from public, anon, authenticated;
grant execute on function public.app_ifood_vincular(bigint, integer, bigint) to service_role;

-- ── 7) Baixa: fecha a venda pelo mesmo caminho do caixa ─────
-- Os valores vêm do que o iFood enviou (guardado no servidor), nunca do navegador.
create or replace function public.app_ifood_baixar(p_ifood_pedido_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u      public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  r        public.tab_ifood_pedido%rowtype;
  p        public.tab_pedidos%rowtype;
  c        public.loja_integracao_ifood%rowtype;
  v_forma  text;
  v_itens  numeric;
  v_desc   numeric;
  v_taxa   numeric;
  v_total  numeric;
  v_parc   jsonb;
  v_comp   jsonb;
  v_pag    bigint;
  v_caixa  bigint;
begin
  perform public.app_assert_business_write_allowed(null, null);

  select * into r from public.tab_ifood_pedido where id = p_ifood_pedido_id for update;
  if not found then raise exception 'ifood_pedido_nao_encontrado'; end if;
  if not coalesce(v_u.super_admin, false)
     and (v_u.loja_id is distinct from r.loja_id or not ('cashier' = any(coalesce(v_u.ids_acesso, '{}'::text[])))) then
    raise exception 'forbidden';
  end if;
  if r.pedido_id is null then raise exception 'ifood_pedido_nao_aceito'; end if;
  if r.status = 'cancelado' then raise exception 'ifood_pedido_cancelado'; end if;

  select * into p from public.tab_pedidos where id = r.pedido_id for update;
  if not found then raise exception 'pedido_nao_encontrado'; end if;
  if p.status = 'cancelado' then raise exception 'pedido_cancelado_nao_pode_ser_pago'; end if;

  select coalesce(sum(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0)), 0)
    into v_itens
    from jsonb_array_elements(case when jsonb_typeof(p.itens) = 'array' then p.itens else '[]'::jsonb end) e;
  v_desc  := least(greatest(0, r.desconto_loja), round(v_itens, 2));
  v_taxa  := greatest(0, coalesce(p.taxa_entrega, 0));
  v_total := round(v_itens - v_desc + v_taxa, 2);

  select * into c from public.loja_integracao_ifood where loja_id = r.loja_id;
  select f.nome into v_forma from public.tab_formas_pagamento f
   where f.id = case r.pagamento_tipo when 'dinheiro' then c.forma_dinheiro_id when 'cartao' then c.forma_cartao_id else c.forma_online_id end
     and (f.loja_id = r.loja_id or f.loja_id is null);
  v_comp := jsonb_build_object(
    'subtotal', round(v_itens, 2), 'taxaServico', 0, 'taxaEntrega', v_taxa, 'acrescimo', 0, 'descontoManual', v_desc,
    'descontoCupom', 0, 'total', v_total, 'motivoAjuste', case when v_desc > 0 then 'Desconto da loja no iFood' end,
    'taxaRemovida', false, 'pedidos', jsonb_build_array(p.id));

  -- Reenvio do mesmo clique: devolve o que já foi fechado.
  if p.status_pagamento = 'pago' then
    return jsonb_build_object('ok', true, 'repetido', true, 'pedidoId', p.id, 'total', v_total,
      'forma', coalesce(p.pagamento_forma, v_forma), 'composicao', v_comp);
  end if;

  if v_forma is null then raise exception 'ifood_forma_nao_configurada'; end if;
  if v_total <= 0 then raise exception 'venda_nao_pode_zerar'; end if;
  v_parc := jsonb_build_array(jsonb_build_object('forma', v_forma, 'valor', v_total));

  perform public.app_pedido_marcar_pago(p.id, v_forma, 'entregue');

  insert into public.tab_pagamentos (mesa, comandas, total, troco, detalhes, loja_id, composicao, usuario_id)
  values (p.mesa, array[p.comanda], v_total, 0, v_parc, r.loja_id, v_comp, v_u.id)
  returning id into v_pag;

  select id into v_caixa from public.tab_caixas where loja_id = r.loja_id and status = 'aberto' order by id limit 1;
  if v_caixa is not null then
    insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
    values (r.loja_id, v_caixa, 'venda', v_total, 'Venda ' || v_forma || ' · iFood ' || coalesce('#' || r.numero_ifood, ''), v_u.id);
  end if;

  update public.tab_ifood_pedido set pago_em = now(), atualizado_em = now() where id = r.id;
  return jsonb_build_object('ok', true, 'repetido', false, 'pedidoId', p.id, 'pagamentoId', v_pag,
    'total', v_total, 'forma', v_forma, 'composicao', v_comp);
end;
$$;
revoke all on function public.app_ifood_baixar(bigint) from public, anon;
grant execute on function public.app_ifood_baixar(bigint) to authenticated, service_role;

-- ── 8) Quem pode usar a tela ────────────────────────────────
create or replace function public.app_ifood_contexto(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_super boolean := coalesce(v_u.super_admin, false);
  v_ids text[] := coalesce(v_u.ids_acesso, '{}'::text[]);
begin
  if p_loja_id is null or (not v_super and (v_u.loja_id is distinct from p_loja_id
     or not (v_ids && array['cashier','admin','kitchen','ifood']))) then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'lojaId', p_loja_id,
    'podeConfigurar', v_super or 'admin' = any(v_ids),
    'podeReceber', v_super or 'cashier' = any(v_ids));
end;
$$;
revoke all on function public.app_ifood_contexto(bigint) from public, anon;
grant execute on function public.app_ifood_contexto(bigint) to authenticated, service_role;

-- Aviso no painel: quantos pedidos esperam aceite. Só o número.
create or replace function public.app_ifood_novos(p_loja_id bigint)
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce((public.app_ifood_contexto(p_loja_id) ->> 'ok')::boolean, false) is not true then return 0; end if;
  return (select count(*)::integer from public.tab_ifood_pedido
           where loja_id = p_loja_id and status = 'novo' and criado_em > now() - interval '12 hours');
end;
$$;
revoke all on function public.app_ifood_novos(bigint) from public, anon;
grant execute on function public.app_ifood_novos(bigint) to authenticated, service_role;

-- ── 9) Tela no catálogo de módulos (Delivery) ───────────────
create or replace function public.app_catalogo_telas()
returns table (tela text, modulo text)
language sql immutable
set search_path = public
as $$
  values
    ('dashboard', 'visao'), ('relatorios', 'visao'), ('copiloto', 'visao'),
    ('whatsapp', 'whatsapp'), ('whatsapp-crm', 'whatsapp'), ('whatsapp-config', 'whatsapp'),
    ('mesas', 'salao'), ('comandas-gestao', 'salao'), ('comandas', 'salao'), ('tablet', 'salao'), ('chamados', 'salao'),
    ('kitchen', 'cozinha'), ('panel', 'cozinha'), ('setores', 'cozinha'), ('setor-impressoras', 'cozinha'), ('impressoes', 'cozinha'),
    ('cashier', 'vendas'), ('caixa', 'vendas'), ('pagamento', 'vendas'), ('fiscal-caixa', 'vendas'),
    ('products', 'cardapio'), ('categorias', 'cardapio'), ('destaque', 'cardapio'),
    ('cardapioext', 'delivery'), ('entregadores', 'delivery'), ('ifood', 'delivery'),
    ('crm', 'clientes'), ('fidelidade', 'clientes'), ('promocoes', 'clientes'), ('cupons', 'clientes'),
    ('financeiro', 'financeiro'), ('lancamentos', 'financeiro'), ('contas-receber', 'financeiro'), ('contas-pagar', 'financeiro'), ('convenio', 'financeiro'),
    ('painel-fiscal', 'fiscal'), ('monitor-sefaz', 'fiscal'), ('notas-fiscais', 'fiscal'), ('vendas-sem-nota', 'fiscal'), ('cancelamento-nfce', 'fiscal'), ('cancelamento-nfe', 'fiscal'),
    ('xmls-fiscais', 'fiscal'), ('dados-fiscais-empresa', 'fiscal'), ('emissao-fiscal', 'fiscal'), ('config-fiscal', 'fiscal'), ('tributos-ibpt', 'fiscal'),
    ('testes-fiscais', 'fiscal'), ('fiscal', 'fiscal'), ('como-funciona-fiscal', 'fiscal'),
    ('users', 'administracao'), ('cargos', 'administracao'), ('access', 'administracao'), ('link', 'administracao'),
    ('auditoria', 'administracao'), ('versoes', 'administracao')
$$;

-- ── 10) Busca automática a cada 30 segundos ─────────────────
create or replace function public.ifood_disparar_sync()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (select 1 from public.loja_integracao_ifood where ativo) then return; end if;
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'ifood_sync_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'ifood_sync_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return; -- Vault não configurado neste ambiente.
  end if;
  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-ifood-sync-secret', v_secret),
    body    := jsonb_build_object('acao', 'sincronizar'),
    timeout_milliseconds := 25000
  );
exception when others then
  return; -- a busca nunca derruba nada
end $$;

revoke all on function public.ifood_disparar_sync() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-ifood-sync';
    begin
      perform cron.schedule('pp-ifood-sync', '30 seconds', 'select public.ifood_disparar_sync()');
    exception when others then
      perform cron.schedule('pp-ifood-sync', '* * * * *', 'select public.ifood_disparar_sync()');
    end;
  end if;
end $$;

notify pgrst, 'reload schema';
