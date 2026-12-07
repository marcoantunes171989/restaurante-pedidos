-- ════════════════════════════════════════════════════════════
--  297 — Funções de usuário voltam a enxergar o pgcrypto (crypt/gen_salt)
--
--  Roda no HOMOLOGAÇÃO e na PRODUÇÃO (idempotente). Requer a 112.
--
--  Problema (HML, 07/12/2026): a 162 (write fence) recriou 5 funções de
--  usuário com "set search_path = public". No Supabase o pgcrypto fica no
--  esquema "extensions", então crypt()/gen_salt() deixaram de existir para
--  elas e todo cadastro de usuário novo falhava ao gravar a senha protegida
--  (app_definir_senha_hash) — mesmo problema que a 113 já tinha corrigido.
--
--  PRODUÇÃO hoje já está com "public, extensions" (sem a 162): lá esta
--  migration não muda nada. IMPORTANTE: quando a 162 for para a PRODUÇÃO,
--  rode esta 297 DEPOIS dela, na mesma janela.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- alter function public.app_definir_senha_hash(bigint, text) set search_path = public;
-- alter function public.app_criar_usuario(jsonb) set search_path = public;
-- alter function public.app_salvar_usuario(bigint, jsonb) set search_path = public;
-- alter function public.app_admin_criar_usuario(text, text, jsonb) set search_path = public;
-- alter function public.app_admin_salvar_usuario(text, text, bigint, jsonb) set search_path = public;

begin;

do $pre$
begin
  if to_regprocedure('public.app_definir_senha_hash(bigint, text)') is null then
    raise exception 'precheck 297: falta app_definir_senha_hash (migration 112); nada foi alterado';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pgcrypto') then
    raise exception 'precheck 297: extensão pgcrypto ausente; nada foi alterado';
  end if;
end;
$pre$;

alter function public.app_definir_senha_hash(bigint, text) set search_path = public, extensions;

do $fn$
begin
  if to_regprocedure('public.app_criar_usuario(jsonb)') is not null then
    alter function public.app_criar_usuario(jsonb) set search_path = public, extensions;
  end if;
  if to_regprocedure('public.app_salvar_usuario(bigint, jsonb)') is not null then
    alter function public.app_salvar_usuario(bigint, jsonb) set search_path = public, extensions;
  end if;
  if to_regprocedure('public.app_admin_criar_usuario(text, text, jsonb)') is not null then
    alter function public.app_admin_criar_usuario(text, text, jsonb) set search_path = public, extensions;
  end if;
  if to_regprocedure('public.app_admin_salvar_usuario(text, text, bigint, jsonb)') is not null then
    alter function public.app_admin_salvar_usuario(text, text, bigint, jsonb) set search_path = public, extensions;
  end if;
end;
$fn$;

do $pos$
declare
  v_ruins text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into v_ruins
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('app_definir_senha_hash', 'app_criar_usuario', 'app_salvar_usuario',
                       'app_admin_criar_usuario', 'app_admin_salvar_usuario')
     and not exists (
       select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c
        where c like 'search_path=%' and c like '%extensions%'
     );
  if v_ruins is not null then
    raise exception 'poscheck 297: sem extensions no search_path: %', v_ruins;
  end if;
end;
$pos$;

commit;
