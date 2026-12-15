-- ════════════════════════════════════════════════════════════
--  339 — Monitor SEFAZ (status de NFC-e, NF-e e CT-e por UF)
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  Dado público e igual para todas as empresas (não há loja_id). As
--  tabelas não têm acesso direto: só o servidor (service_role), pela
--  /api/fiscal-emitir. Nenhuma função do banco grava nelas.
--
--  Agendamento (opcional): a cada 5 min o banco chama a API, se o Vault
--  tiver os segredos "sefaz_monitor_url" (URL completa de
--  /api/fiscal-emitir) e "sefaz_monitor_secret" (igual à variável
--  SEFAZ_MONITOR_SECRET da Vercel). Sem eles, nada é chamado e a coleta
--  acontece só quando alguém abre a tela.
--
--  Catálogo de módulos: a tela 'monitor-sefaz' entra no módulo fiscal
--  (espelho de src/lib/modulos.js; o teste confere). O rollback não mexe
--  no catálogo: uma tela a mais nele não altera nenhum bloqueio.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   do $r$
--   begin
--     if to_regclass('cron.job') is not null then
--       execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'pp-sefaz-monitor'$q$;
--     end if;
--   end $r$;
-- drop function if exists public.sefaz_disparar_monitor();
-- drop table if exists public.tab_sefaz_historico;
-- drop table if exists public.tab_sefaz_status;
-- drop table if exists public.tab_sefaz_coleta;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create table if not exists public.tab_sefaz_status (
  modelo        text not null check (modelo in ('nfce', 'nfe', 'cte')),
  autorizador   text not null,
  status        text not null check (status in ('operando', 'instavel', 'indisponivel', 'sem_dados')),
  motivo        text,
  fonte         text not null check (fonte in ('portal', 'svrs', 'consulta')),
  verificado_em timestamptz,
  coletado_em   timestamptz not null,
  desde         timestamptz not null,
  falhas        integer not null default 0,
  latencia_ms   integer,
  primary key (modelo, autorizador)
);

create table if not exists public.tab_sefaz_historico (
  id              bigint primary key generated always as identity,
  modelo          text not null,
  autorizador     text not null,
  status          text not null,
  status_anterior text,
  motivo          text,
  em              timestamptz not null default now()
);
create index if not exists idx_tab_sefaz_historico_em on public.tab_sefaz_historico (em desc);

-- Uma linha só: controle das coletas, avisos e certificado escolhido.
create table if not exists public.tab_sefaz_coleta (
  id                  integer primary key check (id = 1),
  publica_em          timestamptz,
  direta_em           timestamptz,
  direta_erro         text,
  fontes              jsonb not null default '{}'::jsonb,
  manutencao          text,
  contingencia_an     jsonb not null default '{}'::jsonb,
  contingencia_an_em  timestamptz,
  contingencia_rs     jsonb not null default '[]'::jsonb,
  contingencia_rs_em  timestamptz,
  loja_certificado_id bigint references public.tab_lojas(id) on delete set null
);
insert into public.tab_sefaz_coleta (id) values (1) on conflict (id) do nothing;

alter table public.tab_sefaz_status    enable row level security;
alter table public.tab_sefaz_historico enable row level security;
alter table public.tab_sefaz_coleta    enable row level security;

revoke all on table public.tab_sefaz_status, public.tab_sefaz_historico, public.tab_sefaz_coleta from public, anon, authenticated;
grant select, insert, update, delete on table public.tab_sefaz_status, public.tab_sefaz_historico, public.tab_sefaz_coleta to service_role;

-- ── Catálogo de telas (módulo fiscal ganha 'monitor-sefaz') ──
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
    ('cardapioext', 'delivery'), ('entregadores', 'delivery'),
    ('crm', 'clientes'), ('fidelidade', 'clientes'), ('promocoes', 'clientes'), ('cupons', 'clientes'),
    ('financeiro', 'financeiro'), ('lancamentos', 'financeiro'), ('contas-receber', 'financeiro'), ('contas-pagar', 'financeiro'), ('convenio', 'financeiro'),
    ('painel-fiscal', 'fiscal'), ('monitor-sefaz', 'fiscal'), ('notas-fiscais', 'fiscal'), ('vendas-sem-nota', 'fiscal'), ('cancelamento-nfce', 'fiscal'), ('cancelamento-nfe', 'fiscal'),
    ('xmls-fiscais', 'fiscal'), ('dados-fiscais-empresa', 'fiscal'), ('emissao-fiscal', 'fiscal'), ('config-fiscal', 'fiscal'), ('tributos-ibpt', 'fiscal'),
    ('testes-fiscais', 'fiscal'), ('fiscal', 'fiscal'), ('como-funciona-fiscal', 'fiscal'),
    ('users', 'administracao'), ('cargos', 'administracao'), ('access', 'administracao'), ('link', 'administracao'),
    ('auditoria', 'administracao'), ('versoes', 'administracao')
$$;

-- ── Coleta agendada (histórico mesmo com a tela fechada) ────
create or replace function public.sefaz_disparar_monitor()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'sefaz_monitor_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'sefaz_monitor_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return; -- Vault não configurado neste ambiente.
  end if;
  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sefaz-monitor-secret', v_secret),
    body    := jsonb_build_object('acao', 'sefaz_monitor'),
    timeout_milliseconds := 30000
  );
exception when others then
  return; -- o monitor nunca derruba nada
end $$;

revoke all on function public.sefaz_disparar_monitor() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-sefaz-monitor';
    perform cron.schedule('pp-sefaz-monitor', '*/5 * * * *', 'select public.sefaz_disparar_monitor()');
  end if;
end $$;
