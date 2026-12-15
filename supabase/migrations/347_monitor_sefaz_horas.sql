-- ════════════════════════════════════════════════════════════
--  347 — Monitor SEFAZ: leituras minuto a minuto (gráfico de 24 h)
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  Uma linha por documento + autorizador + hora, com 60 caracteres (um por
--  minuto): o = operando, i = instável, x = indisponível, s = sem dados,
--  . = sem leitura. Assim 24 h de um estado são 75 linhas, e não 4.320.
--  Mesmo regime da 339: sem acesso direto do app, só o servidor
--  (service_role). O servidor apaga o que passa de 3 dias.
--  A coleta agendada (339) passa de 5 em 5 minutos para 1 em 1 minuto; a
--  consulta direta às SEFAZ continua limitada a 5 minutos pelo servidor.
--  Sem esta migration o monitor continua funcionando; só o gráfico fica vazio.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop table if exists public.tab_sefaz_hora;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create table if not exists public.tab_sefaz_hora (
  modelo       text not null check (modelo in ('nfce', 'nfe', 'cte')),
  autorizador  text not null,
  hora         timestamptz not null,
  minutos      text not null default repeat('.', 60) check (minutos ~ '^[oixs.]{60}$'),
  primary key (modelo, autorizador, hora)
);
create index if not exists idx_tab_sefaz_hora_hora on public.tab_sefaz_hora (hora);

alter table public.tab_sefaz_hora enable row level security;

revoke all on table public.tab_sefaz_hora from public, anon, authenticated;
grant select, insert, update, delete on table public.tab_sefaz_hora to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-sefaz-monitor';
    perform cron.schedule('pp-sefaz-monitor', '* * * * *', 'select public.sefaz_disparar_monitor()');
  end if;
end $$;
