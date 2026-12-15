-- ════════════════════════════════════════════════════════════════════════
--  349 — Usuário desativado deixa de ler dados
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  O QUE FAZ
--    app_is_super(), app_loja_id() e app_usuario_id() passam a olhar
--    tab_usuarios.ativo. Para usuário inativo respondem false / null / null,
--    mesmo com o token ainda válido. Como as políticas (RLS) e as listagens
--    usam essas três funções, ele deixa de ler e gravar na hora.
--    Para usuário ativo nada muda.
--
--  BASE: o corpo que está rodando em HML e PROD (consultado em 15/12/2026).
--    app_loja_id roda na ordem da 096 (claim do token primeiro, cadastro
--    depois), e não na ordem escrita na 097; a ordem foi mantida.
--    Permissões de execução não mudam (create or replace preserva).
--
--  Requer 097. Idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regprocedure('public.app_is_super()') is null
     or to_regprocedure('public.app_loja_id()') is null
     or to_regprocedure('public.app_usuario_id()') is null
     or to_regprocedure('public.app_caller_email()') is null then
    raise exception 'precheck 349: falta migration anterior (096/097); nada foi alterado.';
  end if;
end $$;

create or replace function public.app_is_super()
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_claim boolean;
  v_email text;
  v_db    boolean;
  v_ativo boolean;
begin
  begin
    v_claim := (coalesce(auth.jwt(), nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'super_admin')::boolean;
  exception when others then
    v_claim := null;
  end;

  v_email := public.app_caller_email();
  if v_email is null or v_email = '' then
    return coalesce(v_claim, false);
  end if;

  select u.ativo, u.super_admin into v_ativo, v_db
    from public.tab_usuarios u
   where lower(trim(u.email)) = v_email
   limit 1;

  if v_ativo is false then
    return false;
  end if;

  return coalesce(v_claim, false) or coalesce(v_db, false);
end;
$$;

create or replace function public.app_loja_id()
returns bigint
language plpgsql stable security definer set search_path = public as $$
declare
  v_claim bigint;
  v_email text;
  v_db    bigint;
  v_ativo boolean;
begin
  begin
    v_claim := nullif(coalesce(auth.jwt(), nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'loja_id', '')::bigint;
  exception when others then
    v_claim := null;
  end;

  v_email := public.app_caller_email();
  if v_email is not null and v_email <> '' then
    select u.ativo, u.loja_id into v_ativo, v_db
      from public.tab_usuarios u
     where lower(trim(u.email)) = v_email
     limit 1;
    if v_ativo is false then
      return null;
    end if;
  end if;

  return coalesce(v_claim, v_db);
end;
$$;

create or replace function public.app_usuario_id()
returns bigint
language plpgsql stable security definer set search_path = public as $$
declare
  v_email text := public.app_caller_email();
  v_id    bigint;
begin
  if v_email is null or v_email = '' then
    return null;
  end if;
  select u.id into v_id
    from public.tab_usuarios u
   where lower(trim(u.email)) = v_email
     and u.ativo is not false
   limit 1;
  return v_id;
end;
$$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  (select p.prosrc like '%v_ativo is false%' from pg_proc p where p.oid = 'public.app_is_super()'::regprocedure) as super_olha_ativo,
  (select p.prosrc like '%v_ativo is false%' from pg_proc p where p.oid = 'public.app_loja_id()'::regprocedure) as loja_olha_ativo,
  (select p.prosrc like '%u.ativo is not false%' from pg_proc p where p.oid = 'public.app_usuario_id()'::regprocedure) as usuario_olha_ativo;

-- Rollback:
-- create or replace function public.app_is_super() returns boolean
-- language plpgsql stable security definer set search_path = public as $$
-- declare v_claim boolean; v_email text; v_db boolean;
-- begin
--   begin
--     v_claim := (coalesce(auth.jwt(), nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'super_admin')::boolean;
--   exception when others then v_claim := null; end;
--   if v_claim is true then return true; end if;
--   v_email := public.app_caller_email();
--   if v_email is null or v_email = '' then return coalesce(v_claim, false); end if;
--   select coalesce(u.super_admin, false) into v_db from public.tab_usuarios u where lower(trim(u.email)) = v_email limit 1;
--   return coalesce(v_db, v_claim, false);
-- end; $$;
-- create or replace function public.app_loja_id() returns bigint
-- language plpgsql stable security definer set search_path = public as $$
-- declare v_claim bigint; v_email text; v_db bigint;
-- begin
--   begin
--     v_claim := nullif(coalesce(auth.jwt(), nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'loja_id', '')::bigint;
--   exception when others then v_claim := null; end;
--   if v_claim is not null then return v_claim; end if;
--   v_email := public.app_caller_email();
--   if v_email is null or v_email = '' then return null; end if;
--   select u.loja_id into v_db from public.tab_usuarios u where lower(trim(u.email)) = v_email limit 1;
--   return v_db;
-- end; $$;
-- create or replace function public.app_usuario_id() returns bigint
-- language plpgsql stable security definer set search_path = public as $$
-- declare v_email text := public.app_caller_email(); v_id bigint;
-- begin
--   if v_email is null or v_email = '' then return null; end if;
--   select u.id into v_id from public.tab_usuarios u where lower(trim(u.email)) = v_email limit 1;
--   return v_id;
-- end; $$;
