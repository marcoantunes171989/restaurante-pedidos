-- ════════════════════════════════════════════════════════════
--  064 — Notificações push operacionais (Web Push + VAPID)
--  CÓPIA DE ENSAIO — DEV-LOCAL-DB-07-B — NÃO É O ARQUIVO ORIGINAL.
--  Gerada a partir de 064_push_notificacoes.sql (SHA-256
--  812058153a20ea2dc465f216a3cd3fae6d58d91532781a28c0036c2fe0b835e5)
--  exclusivamente para ensaio isolado, sem efeitos externos.
--
--  NEUTRALIZAÇÕES APLICADAS NESTA CÓPIA (ver relatório do microgate
--  DEV-LOCAL-DB-07-B para o diff completo e a justificativa de cada uma):
--    1) CREATE EXTENSION pg_net — REMOVIDA. Não é necessária porque
--       nenhuma chamada net.* permanece nesta cópia.
--    2) Bloco vault.create_secret(...) — REMOVIDO. Nenhum segredo é
--       criado ou lido por esta cópia.
--    3) fn_notificar_pedido_evento() — corpo reescrito: mantém
--       assinatura, SECURITY DEFINER, search_path, lógica de detecção
--       de evento (INSERT/UPDATE) e valor de retorno (`return new`)
--       idênticos ao original. REMOVIDOS: leitura de
--       vault.decrypted_secrets, montagem de payload e a chamada
--       net.http_post(). Substituídos por um RAISE NOTICE local,
--       sem rede e sem segredos.
--
--  Todos os demais objetos (tabelas, índices, RLS, policies, grants,
--  triggers de timestamp) são idênticos ao original.
-- ════════════════════════════════════════════════════════════

-- ── [NEUTRALIZADO] create extension if not exists pg_net with schema extensions;
--    Motivo: nenhuma chamada net.* permanece nesta cópia (ver item 3 acima).

-- ── Helper: resolve o id em tab_usuarios do usuário autenticado atual,
--    pelo e-mail do JWT (mesmo padrão de app_loja_id()/app_is_super(),
--    migration 047 — não duplica lógica, só resolve o "quem sou eu"
--    para as tabelas novas). Puramente aditivo, não mexe no hook. ──
create or replace function public.app_usuario_id()
returns bigint
language sql
stable
as $$
  select id from public.tab_usuarios
   where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
   limit 1
$$;

-- ════════════════════════════════════════════════════════════
--  tab_push_subscriptions — uma linha por dispositivo/navegador
--  inscrito. usuario_id/loja_id vêm do JWT por padrão (o cliente
--  nunca precisa enviá-los, RLS + default cuidam disso).
-- ════════════════════════════════════════════════════════════
create table if not exists public.tab_push_subscriptions (
  id            bigint       primary key generated always as identity,
  usuario_id    bigint       not null default public.app_usuario_id() references public.tab_usuarios(id) on delete cascade,
  loja_id       bigint       not null default public.app_loja_id(),
  device_id     text,
  endpoint      text         not null unique,
  p256dh        text         not null,
  auth_chave    text         not null,
  plataforma    text,
  ativo         boolean      not null default true,
  criado_em     timestamptz  not null default now(),
  atualizado_em timestamptz  not null default now(),
  last_seen_at  timestamptz  not null default now()
);
create index if not exists idx_push_subs_usuario on public.tab_push_subscriptions (usuario_id, ativo);
create index if not exists idx_push_subs_loja    on public.tab_push_subscriptions (loja_id, ativo);

-- Reaproveita fn_atualizar_timestamp() (migration 001, já usada por
-- tab_produtos/tab_pedidos) em vez de criar uma função equivalente nova.
drop trigger if exists trg_push_subs_atualizado_em on public.tab_push_subscriptions;
create trigger trg_push_subs_atualizado_em
  before update on public.tab_push_subscriptions
  for each row execute function public.fn_atualizar_timestamp();

alter table public.tab_push_subscriptions enable row level security;
drop policy if exists "push_subs_dono" on public.tab_push_subscriptions;
create policy "push_subs_dono" on public.tab_push_subscriptions for all
  using (public.app_is_super() or usuario_id = public.app_usuario_id())
  with check (public.app_is_super() or usuario_id = public.app_usuario_id());

-- Service role (Edge Function) precisa ler/atualizar todas as assinaturas
-- para enviar push e desativar assinaturas expiradas — já tem bypass de
-- RLS nativo por padrão, este grant só documenta a intenção.
grant select, insert, update, delete on public.tab_push_subscriptions to service_role;

-- ════════════════════════════════════════════════════════════
--  tab_notificacoes — uma linha por (evento, destinatário). O
--  event_id identifica o EVENTO de origem (ex.: "pedido_criado:PED-123");
--  a dupla (event_id, usuario_id) é única → idempotência natural entre
--  Realtime e Push (ON CONFLICT DO NOTHING na Edge Function).
-- ════════════════════════════════════════════════════════════
create table if not exists public.tab_notificacoes (
  id          bigint       primary key generated always as identity,
  loja_id     bigint       not null,
  usuario_id  bigint       not null references public.tab_usuarios(id) on delete cascade,
  event_id    text         not null,
  tipo        text         not null check (tipo in ('novo_pedido', 'caixa_aguardando')),
  pedido_id   text,
  titulo      text         not null,
  corpo       text         not null,
  rota        text,
  lido_em     timestamptz,
  criado_em   timestamptz  not null default now(),
  unique (event_id, usuario_id)
);
create index if not exists idx_notificacoes_usuario on public.tab_notificacoes (usuario_id, criado_em desc);
create index if not exists idx_notificacoes_nao_lidas on public.tab_notificacoes (usuario_id) where lido_em is null;

alter table public.tab_notificacoes enable row level security;
-- Leitura e "marcar como lida": só o próprio destinatário (ou super admin).
-- INSERT fica só para service_role (a Edge Function decide destinatários
-- com regra de negócio no servidor — o cliente nunca cria notificação).
drop policy if exists "notificacoes_select_dono" on public.tab_notificacoes;
create policy "notificacoes_select_dono" on public.tab_notificacoes for select
  using (public.app_is_super() or usuario_id = public.app_usuario_id());
drop policy if exists "notificacoes_update_dono" on public.tab_notificacoes;
create policy "notificacoes_update_dono" on public.tab_notificacoes for update
  using (public.app_is_super() or usuario_id = public.app_usuario_id())
  with check (public.app_is_super() or usuario_id = public.app_usuario_id());
grant select, insert, update on public.tab_notificacoes to service_role;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='tab_notificacoes') then
    alter publication supabase_realtime add table public.tab_notificacoes;
  end if;
end $$;

-- ════════════════════════════════════════════════════════════
--  tab_notificacao_prefs — preferências de CONTEÚDO por usuário
--  (aplicam-se a todos os dispositivos dele). O que é por-DISPOSITIVO
--  é o próprio registro em tab_push_subscriptions (campo "ativo" —
--  cada linha É um dispositivo, então desativar ali já é "por
--  dispositivo"; estas aqui são "quais tipos de alerta eu quero").
-- ════════════════════════════════════════════════════════════
create table if not exists public.tab_notificacao_prefs (
  usuario_id          bigint      primary key default public.app_usuario_id() references public.tab_usuarios(id) on delete cascade,
  loja_id             bigint      not null default public.app_loja_id(),
  push_ativo          boolean     not null default true,   -- "Notificações do dispositivo"
  alerta_novo_pedido  boolean     not null default true,    -- "Alertas de novos pedidos"
  alerta_caixa        boolean     not null default true,    -- "Alertas do Caixa"
  som                 boolean     not null default true,    -- "Som das notificações"
  alertas_visuais     boolean     not null default true,    -- "Alertas visuais dentro do sistema"
  atualizado_em       timestamptz not null default now()
);
drop trigger if exists trg_notif_prefs_atualizado_em on public.tab_notificacao_prefs;
create trigger trg_notif_prefs_atualizado_em
  before update on public.tab_notificacao_prefs
  for each row execute function public.fn_atualizar_timestamp();

alter table public.tab_notificacao_prefs enable row level security;
drop policy if exists "notif_prefs_dono" on public.tab_notificacao_prefs;
create policy "notif_prefs_dono" on public.tab_notificacao_prefs for all
  using (public.app_is_super() or usuario_id = public.app_usuario_id())
  with check (public.app_is_super() or usuario_id = public.app_usuario_id());
grant select on public.tab_notificacao_prefs to service_role;

-- ── [NEUTRALIZADO] bloco original de criação de segredo no Vault:
--    do $$
--    begin
--      if not exists (select 1 from vault.secrets where name = 'notif_webhook_secret') then
--        perform vault.create_secret(encode(gen_random_bytes(32), 'hex'), 'notif_webhook_secret');
--      end if;
--    end $$;
--    Motivo: esta cópia de ensaio não cria nem lê segredos reais.

-- ════════════════════════════════════════════════════════════
--  Trigger: novo pedido (INSERT) e "entrou no Caixa aguardando
--  pagamento" (UPDATE com transição real de status).
--  [NEUTRALIZADO — DEV-LOCAL-DB-07-B] Nesta cópia de ensaio, o envio
--  externo (net.http_post), a leitura de vault.decrypted_secrets e a
--  montagem do payload HTTP foram REMOVIDOS. A detecção do evento e o
--  valor de retorno do trigger são idênticos ao original; apenas o
--  efeito externo foi substituído por um RAISE NOTICE local.
-- ════════════════════════════════════════════════════════════
create or replace function public.fn_notificar_pedido_evento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_evento     text;
begin
  if tg_op = 'INSERT' then
    -- Só pedidos válidos e não cancelados; evita disparo em seed/import
    -- que já nasce cancelado ou sem loja_id.
    if new.status = 'cancelado' or new.loja_id is null then
      return new;
    end if;
    v_evento := 'novo_pedido';
  elsif tg_op = 'UPDATE' then
    -- Transição REAL old→new para "finalizado" (equivalente a "conta
    -- aberta" no Caixa) e ainda não pago — nunca em qualquer UPDATE comum.
    if old.status is distinct from 'finalizado'
       and new.status = 'finalizado'
       and new.status_pagamento is distinct from 'pago'
       and new.loja_id is not null then
      v_evento := 'caixa_aguardando';
    else
      return new;
    end if;
  else
    return new;
  end if;

  -- [NEUTRALIZADO] Sem leitura de vault.decrypted_secrets e sem
  -- net.http_post nesta cópia de ensaio. Nenhuma rede, nenhum segredo.
  raise notice 'fn_notificar_pedido_evento (ENSAIO, sem envio externo): evento=% pedido_id=%', v_evento, new.id;
  return new;
end;
$$;

drop trigger if exists trg_notificar_pedido_insert on public.tab_pedidos;
create trigger trg_notificar_pedido_insert
  after insert on public.tab_pedidos
  for each row execute function public.fn_notificar_pedido_evento();

drop trigger if exists trg_notificar_pedido_update on public.tab_pedidos;
create trigger trg_notificar_pedido_update
  after update on public.tab_pedidos
  for each row execute function public.fn_notificar_pedido_evento();
