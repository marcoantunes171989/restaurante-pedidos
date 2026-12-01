-- ════════════════════════════════════════════════════════════
--  254 — WhatsApp: a IA aprende com cada cliente + aviso de pedido alterado
--
--  1) Memória por cliente (tab_whatsapp_cliente_memoria): preferências de
--     consumo que a IA anota durante a conversa ("gosta de bacon", "sem
--     cebola", "prefere retirada"), usadas para sugerir produtos e atender
--     melhor nas próximas conversas. Só preferências de consumo — nada de
--     saúde, religião ou outros dados sensíveis (regra no prompt da IA).
--     Só o servidor (service_role) lê e grava; RLS ligado sem política.
--  2) Vocabulário da loja (tab_whatsapp_config.vocabulario): apelidos e
--     termos que os clientes usam ("xis tudo" = X-Tudo), aprendidos pela IA
--     e válidos para todos os clientes da loja.
--  3) Aviso de pedido alterado: quando a loja muda os itens de um pedido
--     (troca/inclusão/remoção pelo PDV), o cliente recebe pelo WhatsApp o que
--     mudou e o novo total. Trigger só CHAMA a Edge Function (pg_net).
--  4) Recuperação (253) também roda quando o painel ficou "desconectado"
--     mas o número continua vinculado (ex.: depois de uma queda do servidor).
--  Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop trigger if exists trg_whatsapp_pedido_itens on public.tab_pedidos;
-- drop function if exists public.fn_whatsapp_pedido_itens();
-- alter table public.tab_whatsapp_config drop column if exists vocabulario;
-- drop table if exists public.tab_whatsapp_cliente_memoria;

-- ── 1) memória por cliente ───────────────────────────────────
create table if not exists public.tab_whatsapp_cliente_memoria (
  loja_id       bigint      not null references public.tab_lojas(id) on delete cascade,
  telefone      text        not null,
  preferencias  jsonb       not null default '[]'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (loja_id, telefone)
);

comment on table public.tab_whatsapp_cliente_memoria is
  'Preferências de consumo que o atendimento por IA aprendeu de cada cliente (por loja). Sem dados sensíveis.';

alter table public.tab_whatsapp_cliente_memoria enable row level security;
revoke all on public.tab_whatsapp_cliente_memoria from anon, authenticated;

-- ── 2) vocabulário da loja ───────────────────────────────────
alter table public.tab_whatsapp_config
  add column if not exists vocabulario jsonb not null default '[]'::jsonb;

comment on column public.tab_whatsapp_config.vocabulario is
  'Termos/apelidos que os clientes usam e o que significam no cardápio, aprendidos pela IA: [{termo, significado}].';

-- ── 3) aviso de pedido alterado ──────────────────────────────
create or replace function public.fn_whatsapp_pedido_itens()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_url    text;
begin
  if new.loja_id is null or coalesce(regexp_replace(coalesce(new.cliente_telefone, ''), '\D', '', 'g'), '') = '' then
    return new;
  end if;
  if old.itens is not distinct from new.itens or new.status = 'cancelado' then
    return new;
  end if;

  begin
    if not exists (
      select 1 from public.tab_whatsapp_config c
       where c.loja_id = new.loja_id and c.avisos_ativos
         and (c.status = 'conectado' or c.numero_conectado is not null)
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
      body    := jsonb_build_object(
        'evento', 'itens_pedido',
        'pedido_id', new.id,
        'loja_id', new.loja_id,
        'itens_antes', old.itens
      )
    );
  exception when others then
    return new; -- aviso nunca impede a alteração do pedido
  end;
  return new;
end;
$$;
revoke all on function public.fn_whatsapp_pedido_itens() from public, anon, authenticated;

drop trigger if exists trg_whatsapp_pedido_itens on public.tab_pedidos;
create trigger trg_whatsapp_pedido_itens
  after update of itens on public.tab_pedidos
  for each row execute function public.fn_whatsapp_pedido_itens();

-- ── 4) recuperação também com o painel "desconectado" ────────
create or replace function public.whatsapp_disparar_recuperacao()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_url    text;
begin
  if not exists (
    select 1 from public.tab_whatsapp_config f
     where f.robo_ativo and (f.status = 'conectado' or f.numero_conectado is not null)
  ) then
    return;
  end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'whatsapp_webhook_secret';
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'whatsapp_function_url';
  if coalesce(v_secret, '') = '' or coalesce(v_url, '') = '' then
    return;
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body    := jsonb_build_object('evento', 'recuperar_mensagens'),
    timeout_milliseconds := 120000
  );
exception when others then
  return;
end;
$$;
revoke all on function public.whatsapp_disparar_recuperacao() from public, anon, authenticated;
