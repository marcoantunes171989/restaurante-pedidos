-- ════════════════════════════════════════════════════════════
--  336 — Campanha do CRM pelo WhatsApp da loja (fila com limites)
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    1) tab_whatsapp_campanha       — uma campanha por vez em cada loja.
--    2) tab_whatsapp_campanha_envio — a fila: um destinatário por linha.
--    3) app_campanha_chave(text)    — celular no formato único (com o 9).
--    4) app_campanha_elegiveis()    — só leitura: quem da lista pode receber
--       (comprou NESTA loja nos últimos 12 meses, não pediu para sair e não
--       recebeu campanha nos últimos 7 dias).
--    5) whatsapp_disparar_campanhas() + pg_cron a cada minuto (padrão da 314):
--       só CHAMA a Edge Function quando há campanha com envio vencido.
--
--  MUDA UMA REGRA: até aqui o sistema não enviava em massa (310). O envio
--  daqui é limitado (10→30 por dia, 1 a 3 min, 9h–20h) e pausa sozinho; as
--  regras ficam em supabase/functions/whatsapp-evolution/campanha.js.
--
--  SEGURANÇA: o navegador não acessa as tabelas nem as funções; tudo passa pela
--  Edge Function whatsapp-evolution, que exige gestor da loja. Trava de
--  manutenção nas duas tabelas.
--
--  Depende de 239 e 310. Idempotente.
--
--  Rollback:
--    do $r$
--    begin
--      if to_regclass('cron.job') is not null then
--        execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'pp-whatsapp-campanhas'$q$;
--      end if;
--    end $r$;
--    drop function if exists public.whatsapp_disparar_campanhas();
--    drop function if exists public.app_campanha_elegiveis(bigint, text[]);
--    drop table if exists public.tab_whatsapp_campanha_envio;
--    drop table if exists public.tab_whatsapp_campanha;
--    drop function if exists public.app_campanha_chave(text);
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_whatsapp_config') is null then
    raise exception 'precheck 336: rode a migration 239 antes.';
  end if;
  if to_regclass('public.tab_whatsapp_crm_contato') is null or to_regprocedure('public.app_crm_chave_telefone(text)') is null then
    raise exception 'precheck 336: rode a migration 310 antes.';
  end if;
end $$;

-- ── 1) tabelas ───────────────────────────────────────────────
create table if not exists public.tab_whatsapp_campanha (
  id               bigint generated always as identity primary key,
  loja_id          bigint      not null references public.tab_lojas(id) on delete cascade,
  mensagem         text        not null check (length(mensagem) between 1 and 900),
  segmento         text,
  status           text        not null default 'ativa' check (status in ('ativa', 'pausada', 'concluida', 'cancelada')),
  motivo_pausa     text        check (motivo_pausa is null or motivo_pausa in ('manual', 'desconectado', 'falhas', 'saidas')),
  criada_por       text,
  proximo_envio_em timestamptz not null default now(),
  falhas_seguidas  integer     not null default 0,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  encerrada_em     timestamptz
);

create table if not exists public.tab_whatsapp_campanha_envio (
  id          bigint generated always as identity primary key,
  campanha_id bigint      not null references public.tab_whatsapp_campanha(id) on delete cascade,
  loja_id     bigint      not null references public.tab_lojas(id) on delete cascade,
  telefone    text        not null check (telefone ~ '^\d{11}$'),
  nome        text,
  status      text        not null default 'pendente' check (status in ('pendente', 'enviando', 'enviado', 'falhou', 'ignorado')),
  motivo      text,
  tentado_em  timestamptz,
  criado_em   timestamptz not null default now(),
  unique (campanha_id, telefone)
);

-- Uma campanha aberta por loja.
create unique index if not exists uq_whatsapp_campanha_aberta
  on public.tab_whatsapp_campanha (loja_id) where status in ('ativa', 'pausada');
create index if not exists idx_whatsapp_campanha_vencidas
  on public.tab_whatsapp_campanha (proximo_envio_em) where status = 'ativa';
create index if not exists idx_whatsapp_campanha_loja
  on public.tab_whatsapp_campanha (loja_id, id desc);
create index if not exists idx_whatsapp_campanha_envio_fila
  on public.tab_whatsapp_campanha_envio (campanha_id, status, id);
create index if not exists idx_whatsapp_campanha_envio_loja
  on public.tab_whatsapp_campanha_envio (loja_id, tentado_em) where tentado_em is not null;
create index if not exists idx_whatsapp_campanha_envio_telefone
  on public.tab_whatsapp_campanha_envio (loja_id, telefone);

do $$
declare t text;
begin
  foreach t in array array['tab_whatsapp_campanha', 'tab_whatsapp_campanha_envio'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Escritas uma a uma: o teste do write fence lê o texto do script.
do $trava$
begin
  -- A produção não tem a trava de manutenção (cadeia 139-171, só HML).
  if to_regprocedure('public.app_maintenance_business_write_trigger()') is not null then
    drop trigger if exists aaa_maintenance_guard_tab_whatsapp_campanha on public.tab_whatsapp_campanha;
    create trigger aaa_maintenance_guard_tab_whatsapp_campanha
      before insert or update or delete on public.tab_whatsapp_campanha
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_whatsapp_campanha_envio on public.tab_whatsapp_campanha_envio;
    create trigger aaa_maintenance_guard_tab_whatsapp_campanha_envio
      before insert or update or delete on public.tab_whatsapp_campanha_envio
      for each statement
      execute function public.app_maintenance_business_write_trigger();
  end if;
end $trava$;

-- ── 2) telefone no formato único ─────────────────────────────
create or replace function public.app_campanha_chave(p_tel text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when length(d) = 11 and substr(d, 3, 1) = '9' then d
    when length(d) = 10 and substr(d, 3, 1) in ('6', '7', '8', '9') then substr(d, 1, 2) || '9' || substr(d, 3)
    else null
  end
  from (select public.app_crm_chave_telefone(p_tel) as d) x
$$;

revoke all on function public.app_campanha_chave(text) from public, anon, authenticated;
grant execute on function public.app_campanha_chave(text) to service_role;

-- ── 3) quem pode receber (só leitura) ────────────────────────
--  O telefone só vale se houver pedido DESTA loja: a lista que vem da tela
--  nunca é aceita sozinha.
create or replace function public.app_campanha_elegiveis(p_loja_id bigint, p_telefones text[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with pedidas as (
    select distinct public.app_campanha_chave(t) as chave
      from unnest(p_telefones[1:3000]) t
     where public.app_campanha_chave(t) is not null
  ),
  compras as (
    select public.app_campanha_chave(p.cliente_telefone) as chave,
           (array_agg(p.cliente order by p.criado_em desc) filter (where coalesce(p.cliente, '') <> ''))[1] as nome
      from public.tab_pedidos p
     where p.loja_id = p_loja_id
       and p.criado_em > now() - interval '12 months'
       and p.status not in ('cancelled', 'cancelado')
       and public.app_campanha_chave(p.cliente_telefone) in (select chave from pedidas)
     group by 1
  ),
  bloqueados as (
    select distinct public.app_campanha_chave(c.telefone) as chave
      from public.tab_whatsapp_crm_contato c
     where c.loja_id = p_loja_id and c.nao_contatar
  ),
  recentes as (
    select distinct e.telefone as chave
      from public.tab_whatsapp_campanha_envio e
     where e.loja_id = p_loja_id
       and e.status in ('enviado', 'enviando')
       and e.tentado_em > now() - interval '7 days'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'telefone', q.chave,
           'nome', c.nome,
           'motivo', case
             when c.chave is null then 'sem_compra'
             when b.chave is not null then 'nao_contatar'
             when r.chave is not null then 'recente'
           end) order by q.chave), '[]'::jsonb)
    from pedidas q
    left join compras c on c.chave = q.chave
    left join bloqueados b on b.chave = q.chave
    left join recentes r on r.chave = q.chave
$$;

revoke all on function public.app_campanha_elegiveis(bigint, text[]) from public, anon, authenticated;
grant execute on function public.app_campanha_elegiveis(bigint, text[]) to service_role;

-- ── 4) rotina: só chama a Edge Function quando há envio vencido ─────
create or replace function public.whatsapp_disparar_campanhas()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_url    text;
begin
  if not exists (select 1 from public.tab_whatsapp_campanha where status = 'ativa' and proximo_envio_em <= now()) then
    return;
  end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'whatsapp_webhook_secret';
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'whatsapp_function_url';
  if coalesce(v_secret, '') = '' or coalesce(v_url, '') = '' then
    return; -- Vault não configurado neste ambiente.
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body    := jsonb_build_object('evento', 'campanhas')
  );
exception when others then
  return; -- a campanha nunca derruba nada
end;
$$;

revoke all on function public.whatsapp_disparar_campanhas() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-whatsapp-campanhas';
    perform cron.schedule('pp-whatsapp-campanhas', '* * * * *', 'select public.whatsapp_disparar_campanhas()');
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['tab_whatsapp_campanha', 'tab_whatsapp_campanha_envio'] loop
    if to_regclass('public.' || t) is null then
      raise exception 'validação 336: tabela % não criada.', t;
    end if;
    if has_table_privilege('anon', 'public.' || t, 'select') or has_table_privilege('authenticated', 'public.' || t, 'select') then
      raise exception 'validação 336: o navegador NÃO deveria ler %.', t;
    end if;
  end loop;
  if has_function_privilege('authenticated', 'public.app_campanha_elegiveis(bigint, text[])', 'execute')
     or has_function_privilege('anon', 'public.app_campanha_elegiveis(bigint, text[])', 'execute')
     or has_function_privilege('authenticated', 'public.whatsapp_disparar_campanhas()', 'execute') then
    raise exception 'validação 336: funções da campanha não podem ser chamadas pelo navegador.';
  end if;
  if public.app_campanha_chave('+55 (31) 8888-7777') is distinct from '31988887777' then
    raise exception 'validação 336: chave de telefone incorreta.';
  end if;
end $$;

notify pgrst, 'reload schema';
