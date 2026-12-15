-- ════════════════════════════════════════════════════════════
--  349 — Aviso por WhatsApp quando a SEFAZ da loja cai (Monitor SEFAZ)
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  O gestor cadastra até 5 celulares e escolhe NFC-e/NF-e/CT-e; a cada minuto
--  a Edge Function whatsapp-evolution compara a SEFAZ da UF da loja
--  (tab_sefaz_status, 339) com o último aviso e manda pelo WhatsApp DA LOJA.
--  Desligado por padrão. Tabelas sem acesso direto do app: leitura e escrita
--  só pela função (service_role), que confere o gestor da loja.
--  Exige a 339 e a Edge Function nova publicada; sem elas nada é enviado.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   do $r$
--   begin
--     if to_regclass('cron.job') is not null then
--       execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'pp-sefaz-avisos'$q$;
--     end if;
--   end $r$;
-- drop function if exists public.sefaz_disparar_avisos();
-- drop table if exists public.tab_sefaz_aviso;
-- drop table if exists public.tab_sefaz_aviso_config;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create table if not exists public.tab_sefaz_aviso_config (
  loja_id          bigint primary key references public.tab_lojas(id) on delete cascade,
  ativo            boolean not null default false,
  telefones        text[] not null default '{}'
                   check (cardinality(telefones) <= 5 and array_to_string(telefones, ',') ~ '^([0-9]{11}(,[0-9]{11})*)?$'),
  documentos       text[] not null default '{nfce,nfe}'
                   check (documentos <@ array['nfce', 'nfe', 'cte']),
  avisar_instavel  boolean not null default false,
  minutos_instavel integer not null default 15 check (minutos_instavel between 5 and 120),
  avisar_volta     boolean not null default true,
  atualizado_em    timestamptz not null default now(),
  atualizado_por   text
);

create table if not exists public.tab_sefaz_aviso (
  id          bigint primary key generated always as identity,
  loja_id     bigint not null references public.tab_lojas(id) on delete cascade,
  documento   text not null check (documento in ('nfce', 'nfe', 'cte')),
  tipo        text not null check (tipo in ('caiu', 'instavel', 'voltou', 'teste')),
  uf          text,
  autorizador text,
  desde       timestamptz,
  texto       text not null,
  status      text not null default 'pendente' check (status in ('pendente', 'enviado', 'falhou', 'limitado', 'silencioso')),
  enviados    integer not null default 0,
  falhas      integer not null default 0,
  criado_em   timestamptz not null default now(),
  tentado_em  timestamptz
);
-- Um aviso por episódio: duas rotinas que se cruzem nunca mandam o mesmo aviso duas vezes.
create unique index if not exists uq_tab_sefaz_aviso_episodio on public.tab_sefaz_aviso (loja_id, documento, tipo, desde) where tipo <> 'teste';
create index if not exists idx_tab_sefaz_aviso_loja on public.tab_sefaz_aviso (loja_id, criado_em desc);

alter table public.tab_sefaz_aviso_config enable row level security;
alter table public.tab_sefaz_aviso        enable row level security;

revoke all on table public.tab_sefaz_aviso_config, public.tab_sefaz_aviso from public, anon, authenticated;
grant select, insert, update, delete on table public.tab_sefaz_aviso_config, public.tab_sefaz_aviso to service_role;

-- ── Rotina: só chama a Edge Function quando alguma loja ligou o aviso ──
create or replace function public.sefaz_disparar_avisos()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_url    text;
begin
  if not exists (select 1 from public.tab_sefaz_aviso_config where ativo) then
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
    body    := jsonb_build_object('evento', 'avisos_sefaz'),
    timeout_milliseconds := 30000
  );
exception when others then
  return; -- o aviso nunca derruba nada
end;
$$;

revoke all on function public.sefaz_disparar_avisos() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-sefaz-avisos';
    perform cron.schedule('pp-sefaz-avisos', '* * * * *', 'select public.sefaz_disparar_avisos()');
  end if;
end $$;
