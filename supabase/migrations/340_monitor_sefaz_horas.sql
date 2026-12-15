-- ════════════════════════════════════════════════════════════
--  340 — Monitor SEFAZ: leituras agrupadas por hora (gráfico de 27 h)
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  Uma linha por documento + autorizador + hora, contando quantas leituras
--  deram cada situação. Mesmo regime da 339: sem acesso direto do app, só o
--  servidor (service_role). O servidor apaga o que passa de 3 dias.
--  Sem esta migration o monitor continua funcionando; só o gráfico fica vazio.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop table if exists public.tab_sefaz_hora;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create table if not exists public.tab_sefaz_hora (
  modelo       text not null check (modelo in ('nfce', 'nfe', 'cte')),
  autorizador  text not null,
  hora         timestamptz not null,
  operando     integer not null default 0,
  instavel     integer not null default 0,
  indisponivel integer not null default 0,
  sem_dados    integer not null default 0,
  primary key (modelo, autorizador, hora)
);
create index if not exists idx_tab_sefaz_hora_hora on public.tab_sefaz_hora (hora);

alter table public.tab_sefaz_hora enable row level security;

revoke all on table public.tab_sefaz_hora from public, anon, authenticated;
grant select, insert, update, delete on table public.tab_sefaz_hora to service_role;
