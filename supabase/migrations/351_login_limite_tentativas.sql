-- ════════════════════════════════════════════════════════════════════════
--  351 — Limite de tentativas no login pelo servidor (/api/login-banco)
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  O QUE FAZ
--    1. Conta as tentativas com senha errada dos últimos 15 minutos:
--         8 do mesmo IP para o mesmo e-mail,
--        30 do mesmo IP (qualquer e-mail),
--        50 do mesmo e-mail (qualquer IP).
--       Passou disso, a API responde 429 sem conferir a senha. Acertou a
--       senha, a contagem daquele IP + e-mail zera.
--    2. app_validar_login sai do alcance do visitante e do usuário logado:
--       só o servidor (service_role) chama. HML e PROD já estão assim; isto
--       deixa o repositório igual ao banco.
--
--  O rollback não reabre app_validar_login: já estava fechada em HML e PROD.
--
--  A tabela guarda apenas resumos SHA-256 (nem IP nem e-mail em texto) e se
--  limpa sozinha depois de 1 dia. Sem esta migration, ou com a trava de
--  manutenção ligada, a API segue sem limite (falha aberta).
--
--  Requer 111/112. Idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regprocedure('public.app_validar_login(text,text)') is null then
    raise exception 'precheck 351: falta app_validar_login (111/112); nada foi alterado.';
  end if;
end $$;

create table if not exists public.tab_login_tentativas (
  id          bigint generated always as identity primary key,
  ip_chave    text not null,
  email_chave text not null,
  criado_em   timestamptz not null default now()
);
create index if not exists idx_login_tentativas_ip    on public.tab_login_tentativas (ip_chave, criado_em);
create index if not exists idx_login_tentativas_email on public.tab_login_tentativas (email_chave, criado_em);
create index if not exists idx_login_tentativas_data  on public.tab_login_tentativas (criado_em);

alter table public.tab_login_tentativas enable row level security;
revoke all on table public.tab_login_tentativas from public, anon, authenticated;

-- Escrita uma a uma: o teste do write fence lê o texto do script.
do $trava$
begin
  -- A produção não tem a trava de manutenção (cadeia 139-171, só HML).
  if to_regprocedure('public.app_maintenance_business_write_trigger()') is not null then
    drop trigger if exists aaa_maintenance_guard_tab_login_tentativas on public.tab_login_tentativas;
    create trigger aaa_maintenance_guard_tab_login_tentativas
      before insert or update or delete on public.tab_login_tentativas
      for each statement
      execute function public.app_maintenance_business_write_trigger();
  end if;
end $trava$;

create or replace function public.app_login_tentativa(p_ip text, p_email text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_desde timestamptz := now() - interval '15 minutes';
begin
  -- Fila por IP e por e-mail: disparos em paralelo não passam todos pela contagem.
  perform pg_advisory_xact_lock(hashtextextended('login:ip:' || p_ip, 0));
  perform pg_advisory_xact_lock(hashtextextended('login:email:' || p_email, 0));

  delete from public.tab_login_tentativas where criado_em < now() - interval '1 day';

  if (select count(*) from public.tab_login_tentativas where ip_chave = p_ip and email_chave = p_email and criado_em > v_desde) >= 8
     or (select count(*) from public.tab_login_tentativas where ip_chave = p_ip and criado_em > v_desde) >= 30
     or (select count(*) from public.tab_login_tentativas where email_chave = p_email and criado_em > v_desde) >= 50 then
    return false;
  end if;

  insert into public.tab_login_tentativas (ip_chave, email_chave) values (p_ip, p_email);
  return true;
end;
$$;

create or replace function public.app_login_acertou(p_ip text, p_email text)
returns void
language sql security definer set search_path = public as $$
  delete from public.tab_login_tentativas where ip_chave = p_ip and email_chave = p_email;
$$;

revoke all on function public.app_login_tentativa(text, text) from public, anon, authenticated;
revoke all on function public.app_login_acertou(text, text) from public, anon, authenticated;
grant execute on function public.app_login_tentativa(text, text) to service_role;
grant execute on function public.app_login_acertou(text, text) to service_role;

revoke all on function public.app_validar_login(text, text) from public, anon, authenticated;
grant execute on function public.app_validar_login(text, text) to service_role;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  not has_function_privilege('anon', 'public.app_validar_login(text, text)', 'execute') as visitante_nao_valida_senha,
  not has_function_privilege('anon', 'public.app_login_tentativa(text, text)', 'execute') as visitante_nao_mexe_no_limite,
  has_function_privilege('service_role', 'public.app_login_tentativa(text, text)', 'execute') as servidor_conta_tentativas;

-- Rollback:
-- drop function if exists public.app_login_tentativa(text, text);
-- drop function if exists public.app_login_acertou(text, text);
-- drop table if exists public.tab_login_tentativas;
