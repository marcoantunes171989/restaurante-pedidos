-- ════════════════════════════════════════════════════════════
--  309 — Entrega: link de acompanhamento no WhatsApp quando o pedido SAI
--
--  Requer a 239 (WhatsApp), 292 (entrega com código) e 306 (GPS).
--  Roda primeiro no HOMOLOGAÇÃO. NÃO grava em tab_pedidos nem em tabela
--  nenhuma: só funções de leitura e um gatilho que chama a função do WhatsApp.
--
--  • app_token_acompanhamento(pedido) — só o servidor (service_role, usado pela
--    função do WhatsApp): código secreto do link do pedido, calculado (nada é
--    guardado) a partir do pedido, do telefone do cliente e do segredo do Vault.
--  • pub_acompanhar_por_link(pedido, código) — cliente SEM login, pelo link do
--    WhatsApp: situação do pedido, entregador, código de entrega e a posição do
--    entregador (só entre a saída e a confirmação). Vale por 48 horas.
--  • Gatilho trg_whatsapp_pedido_saiu: quando o caixa despacha (saiu_entrega_em
--    muda), avisa a função do WhatsApp com o evento "saiu_entrega" — a mensagem
--    leva o link e o código. Sem WhatsApp conectado / Vault, não faz nada.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- begin;
-- drop trigger if exists trg_whatsapp_pedido_saiu on public.tab_pedidos;
-- drop function if exists public.fn_whatsapp_pedido_saiu();
-- drop function if exists public.pub_acompanhar_por_link(text, text);
-- drop function if exists public.app_token_acompanhamento(text);
-- notify pgrst, 'reload schema';
-- commit;

begin;

do $pre$
begin
  if to_regclass('public.tab_entregador_localizacao') is null then
    raise exception 'precheck 309: falta a migration 306 (GPS do entregador); nada foi alterado';
  end if;
  if to_regprocedure('public.fn_whatsapp_pedido_evento()') is null then
    raise exception 'precheck 309: falta a migration 239 (WhatsApp); nada foi alterado';
  end if;
  if to_regprocedure('public.app_limite_publico(text, bigint, text, integer, integer)') is null then
    raise exception 'precheck 309: falta app_limite_publico (proteção 216); nada foi alterado';
  end if;
end;
$pre$;

-- ── 1) Código secreto do link (só o servidor) ──
create or replace function public.app_token_acompanhamento(p_pedido_id text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pedido public.tab_pedidos%rowtype;
  v_segredo text;
begin
  select * into v_pedido from public.tab_pedidos p where p.id = p_pedido_id;
  if not found then
    return null;
  end if;
  begin
    select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'whatsapp_webhook_secret';
  exception when others then
    v_segredo := null;
  end;
  return substr(md5(v_pedido.id || '|' || coalesce(v_pedido.cliente_telefone, '') || '|' || v_pedido.criado_em::text
                    || '|' || coalesce(v_segredo, 'pp-acompanhar')), 1, 24);
end;
$$;
revoke all on function public.app_token_acompanhamento(text) from public, anon, authenticated;
grant execute on function public.app_token_acompanhamento(text) to service_role;
comment on function public.app_token_acompanhamento(text) is
  'Código secreto do link de acompanhamento do pedido (migration 309). Só o servidor (função do WhatsApp).';

-- ── 2) Cliente abre o link do WhatsApp ──
create or replace function public.pub_acompanhar_por_link(p_pedido_id text, p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_pedido public.tab_pedidos%rowtype;
  v_loja   public.tab_lojas%rowtype;
  v_pos    record;
  v_posicao jsonb;
  v_ativo  boolean;
begin
  if nullif(btrim(coalesce(p_pedido_id, '')), '') is null or length(coalesce(p_token, '')) <> 24 then
    return jsonb_build_object('ok', false, 'motivo', 'link_invalido');
  end if;
  select * into v_pedido from public.tab_pedidos p where p.id = p_pedido_id;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'link_invalido');
  end if;
  if not public.app_limite_publico('acompanhar_link', v_pedido.loja_id, v_pedido.id, 240, 10) then
    raise exception 'Muitas tentativas. Aguarde alguns minutos.' using errcode = 'PT429';
  end if;
  if p_token is distinct from public.app_token_acompanhamento(v_pedido.id) then
    return jsonb_build_object('ok', false, 'motivo', 'link_invalido');
  end if;
  if v_pedido.criado_em < now() - interval '48 hours' then
    return jsonb_build_object('ok', false, 'motivo', 'link_expirado');
  end if;

  select * into v_loja from public.tab_lojas l where l.id = v_pedido.loja_id;
  v_ativo := v_pedido.saiu_entrega_em is not null and v_pedido.entregue_cliente_em is null
             and v_pedido.status not in ('cancelado', 'entregue');
  if v_ativo then
    select l.lat, l.lng, l.precisao_m, l.registrado_em into v_pos
      from public.tab_entregador_localizacao l
     where l.entregador_id = v_pedido.entregador_id and l.registrado_em >= v_pedido.saiu_entrega_em
     order by l.registrado_em desc limit 1;
    -- Só lê v_pos quando o select achou um ponto (record sem linha não pode ser lido).
    if found then
      v_posicao := jsonb_build_object('lat', v_pos.lat, 'lng', v_pos.lng, 'precisao', v_pos.precisao_m, 'em', v_pos.registrado_em);
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'loja', jsonb_build_object('nome', v_loja.nome, 'prefixo', to_jsonb(v_loja)->'prefixo'),
    'pedidoId', v_pedido.id,
    'numero', to_jsonb(v_pedido)->'numero',
    'mesa', v_pedido.mesa,
    'status', v_pedido.status,
    'statusPagamento', v_pedido.status_pagamento,
    'pagamentoForma', to_jsonb(v_pedido)->'pagamento_forma',
    'itens', (select coalesce(jsonb_agg(jsonb_build_object('nome', i->>'name', 'qtd', i->'quantity', 'preco', i->'price')), '[]'::jsonb)
                from jsonb_array_elements(coalesce(v_pedido.itens, '[]'::jsonb)) i),
    'taxaEntrega', coalesce(to_jsonb(v_pedido)->'taxa_entrega', '0'::jsonb),
    'criadoEm', v_pedido.criado_em,
    'prontoEm', to_jsonb(v_pedido)->'pronto_em',
    'saiuEm', v_pedido.saiu_entrega_em,
    'entregueEm', v_pedido.entregue_cliente_em,
    'entregadorNome', v_pedido.entregador_nome,
    'codigoEntrega', case when v_ativo then v_pedido.codigo_entrega end,
    'motivoCancelamento', to_jsonb(v_pedido)->'motivo_cancelamento',
    'posicao', v_posicao);
end;
$$;
revoke all on function public.pub_acompanhar_por_link(text, text) from public;
grant execute on function public.pub_acompanhar_por_link(text, text) to anon, authenticated;
comment on function public.pub_acompanhar_por_link(text, text) is
  'Acompanhamento do pedido pelo link do WhatsApp (migration 309): situação, entregador, código e posição só durante a entrega.';

-- ── 3) Despacho avisa a função do WhatsApp ("saiu_entrega") ──
create or replace function public.fn_whatsapp_pedido_saiu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_url    text;
begin
  if new.saiu_entrega_em is null or old.saiu_entrega_em is not distinct from new.saiu_entrega_em then
    return new;
  end if;
  if new.loja_id is null or coalesce(regexp_replace(coalesce(new.cliente_telefone, ''), '\D', '', 'g'), '') = '' then
    return new;
  end if;
  begin
    if not exists (
      select 1 from public.tab_whatsapp_config c
       where c.loja_id = new.loja_id and c.status = 'conectado' and c.avisos_ativos
    ) then
      return new;
    end if;
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'whatsapp_webhook_secret';
    select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'whatsapp_function_url';
    if coalesce(v_secret, '') = '' or coalesce(v_url, '') = '' then
      return new;
    end if;
    perform net.http_post(
      url     := v_url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
      body    := jsonb_build_object('evento', 'status_pedido', 'pedido_id', new.id, 'loja_id', new.loja_id,
                                    'status', 'saiu_entrega', 'status_anterior', new.status)
    );
  exception when others then
    return new; -- aviso de WhatsApp nunca impede o despacho
  end;
  return new;
end;
$$;
revoke all on function public.fn_whatsapp_pedido_saiu() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_pedido_saiu on public.tab_pedidos;
create trigger trg_whatsapp_pedido_saiu
  after update of saiu_entrega_em on public.tab_pedidos
  for each row execute function public.fn_whatsapp_pedido_saiu();

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: false | true | true | false
select
  has_function_privilege('anon', 'public.app_token_acompanhamento(text)', 'execute') as anonimo_gera_codigo,
  has_function_privilege('service_role', 'public.app_token_acompanhamento(text)', 'execute') as servidor_gera_codigo,
  has_function_privilege('anon', 'public.pub_acompanhar_por_link(text, text)', 'execute') as cliente_abre_link,
  exists (select 1 from pg_trigger where tgname = 'trg_whatsapp_pedido_saiu' and tgenabled = 'D') as gatilho_desligado;
