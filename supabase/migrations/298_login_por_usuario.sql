-- ════════════════════════════════════════════════════════════
--  298 — Login por USUÁRIO + senha (no lugar do e-mail)
--
--  Roda no HOMOLOGAÇÃO e na PRODUÇÃO. Requer a 112 (senha_hash) e a 297
--  (pgcrypto no search_path). Vai junto com o código do login por usuário.
--
--  O e-mail continua sendo a identidade INTERNA (Supabase Auth exige e-mail
--  e todas as regras do banco identificam o usuário pelo e-mail do JWT).
--  A pessoa passa a entrar com EMPRESA + USUÁRIO + SENHA:
--
--  1) tab_usuarios.usuario — nome de acesso, único POR EMPRESA (sem
--     diferenciar maiúsculas). Preenchido para quem já existe com o trecho
--     antes do "@" do e-mail; admin@restaurante.com vira "Administrador".
--     Cadastro sem usuário informado recebe o mesmo padrão (gatilho).
--  2) pub_login_usuario(loja, usuario, senha) — confere a senha no banco
--     (senha_hash, bcrypt) e SÓ ENTÃO devolve o e-mail interno; o próprio
--     navegador faz o login no Supabase Auth com ele (do IP da pessoa, sem
--     esbarrar no limite de tentativas por IP do servidor). Quem não sabe a
--     senha não descobre e-mail nenhum. Tentativa errada fica registrada em
--     tab_access_events (LOGIN_DENIED) e 8 erros em 15 min bloqueiam aquele
--     usuário por 15 min (proteção contra adivinhar senha).
--     O administrador geral (super_admin) entra por qualquer empresa.
--  3) app_listar_usuarios / app_usuario_sessao passam a devolver "usuario"
--     (mesmo corpo da 111, só com o campo novo).
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop function if exists public.pub_login_usuario(bigint, text, text);
-- drop trigger if exists trg_tab_usuarios_usuario_padrao on public.tab_usuarios;
-- drop function if exists public.app_tab_usuarios_usuario_padrao();
-- drop index if exists public.ux_tab_usuarios_loja_usuario;

begin;

do $pre$
begin
  if to_regprocedure('public.app_definir_senha_hash(bigint, text)') is null then
    raise exception 'precheck 298: falta a migration 112 (senha_hash); nada foi alterado';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pgcrypto') then
    raise exception 'precheck 298: extensão pgcrypto ausente; nada foi alterado';
  end if;
  if to_regclass('public.tab_access_events') is null then
    raise exception 'precheck 298: falta tab_access_events; nada foi alterado';
  end if;
end;
$pre$;

-- ── 1) coluna usuario + preenchimento ─────────────────────────
alter table public.tab_usuarios add column if not exists usuario text;

with base as (
  select id,
         coalesce(loja_id, 0) as loja,
         case
           when lower(trim(email)) = 'admin@restaurante.com' then 'Administrador'
           else nullif(lower(split_part(trim(email), '@', 1)), '')
         end as nome
    from public.tab_usuarios
   where usuario is null or btrim(usuario) = ''
), numerado as (
  select id,
         coalesce(nome, 'usuario') as nome,
         row_number() over (partition by loja, lower(coalesce(nome, 'usuario')) order by id) as n
    from base
)
update public.tab_usuarios u
   set usuario = case when n.n = 1 then n.nome else n.nome || n.n::text end
  from numerado n
 where u.id = n.id;

create unique index if not exists ux_tab_usuarios_loja_usuario
  on public.tab_usuarios (coalesce(loja_id, 0), lower(usuario));

-- Cadastro sem usuário (caminhos antigos, cadastro de empresa) recebe o
-- trecho antes do "@"; se já existir na empresa, ganha um número no fim.
create or replace function public.app_tab_usuarios_usuario_padrao()
returns trigger
language plpgsql
set search_path = public
as $fn$
declare
  v_base text;
  v_cand text;
  v_n    integer := 1;
begin
  if new.usuario is not null and btrim(new.usuario) <> '' then
    new.usuario := btrim(new.usuario);
    return new;
  end if;
  v_base := nullif(lower(split_part(btrim(coalesce(new.email, '')), '@', 1)), '');
  v_base := coalesce(v_base, 'usuario');
  v_cand := v_base;
  while exists (
    select 1 from public.tab_usuarios u
     where coalesce(u.loja_id, 0) = coalesce(new.loja_id, 0)
       and lower(u.usuario) = lower(v_cand)
       and u.id is distinct from new.id
  ) loop
    v_n := v_n + 1;
    v_cand := v_base || v_n::text;
  end loop;
  new.usuario := v_cand;
  return new;
end;
$fn$;

drop trigger if exists trg_tab_usuarios_usuario_padrao on public.tab_usuarios;
create trigger trg_tab_usuarios_usuario_padrao
  before insert or update of usuario on public.tab_usuarios
  for each row execute function public.app_tab_usuarios_usuario_padrao();

alter table public.tab_usuarios alter column usuario set not null;

-- ── 2) login por usuário ──────────────────────────────────────
create or replace function public.pub_login_usuario(p_loja_id bigint, p_usuario text, p_senha text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_usuario text := lower(btrim(coalesce(p_usuario, '')));
  v_row     public.tab_usuarios%rowtype;
  v_erros   integer;
begin
  if v_usuario = '' or coalesce(p_senha, '') = '' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;

  select * into v_row
    from public.tab_usuarios u
   where lower(u.usuario) = v_usuario
     and (
       (p_loja_id is not null and u.loja_id = p_loja_id)
       or coalesce(u.super_admin, false)
     )
   order by (p_loja_id is not null and u.loja_id = p_loja_id) desc, u.id
   limit 1;

  if not found then
    -- mesmo custo de uma conferência real (não revela se o usuário existe)
    perform crypt(p_senha, gen_salt('bf', 10));
    insert into public.tab_access_events (loja_id, event_type, description, metadata)
    values (p_loja_id, 'LOGIN_DENIED', 'Usuário ou senha incorretos.',
            jsonb_build_object('via', 'usuario', 'usuario', left(v_usuario, 60), 'motivo', 'credencial'));
    return jsonb_build_object('ok', false, 'code', 'INVALID_CREDENTIALS');
  end if;

  select count(*) into v_erros
    from public.tab_access_events e
   where e.user_id = v_row.id
     and e.event_type = 'LOGIN_DENIED'
     and e.created_at > now() - interval '15 minutes'
     and e.metadata->>'via' = 'usuario';
  if v_erros >= 8 then
    return jsonb_build_object('ok', false, 'code', 'TOO_MANY_ATTEMPTS');
  end if;

  if v_row.senha_hash is null or v_row.senha_hash <> crypt(p_senha, v_row.senha_hash) then
    insert into public.tab_access_events (user_id, loja_id, event_type, description, metadata)
    values (v_row.id, coalesce(p_loja_id, v_row.loja_id), 'LOGIN_DENIED', 'Usuário ou senha incorretos.',
            jsonb_build_object('via', 'usuario', 'usuario', v_row.usuario, 'motivo', 'credencial'));
    return jsonb_build_object('ok', false, 'code', 'INVALID_CREDENTIALS');
  end if;

  if v_row.ativo is false then
    return jsonb_build_object('ok', false, 'code', 'USER_INACTIVE');
  end if;

  return jsonb_build_object('ok', true, 'email', lower(btrim(v_row.email)));
end;
$fn$;

revoke all on function public.pub_login_usuario(bigint, text, text) from public;
grant execute on function public.pub_login_usuario(bigint, text, text) to anon, authenticated;

-- ── 3) listas/sessão devolvem o usuário (corpo da 111 + "usuario") ──
create or replace function public.app_usuario_sessao(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_email  text := lower(trim(coalesce(p_email, '')));
  v_jwt    text := public.app_caller_email();
  v_row    public.tab_usuarios%rowtype;
begin
  if v_email = '' then
    return null;
  end if;

  if v_jwt is null or v_jwt = '' then
    return null;
  end if;

  if v_jwt <> v_email then
    if not exists (
      select 1 from public.tab_usuarios c
      where lower(c.email) = v_jwt and coalesce(c.super_admin, false)
    ) then
      return null;
    end if;
  end if;

  select * into v_row
  from public.tab_usuarios u
  where lower(u.email) = v_email
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'nome', v_row.nome,
    'email', v_row.email,
    'usuario', v_row.usuario,
    'perfil', v_row.perfil,
    'ativo', v_row.ativo,
    'ids_acesso', to_jsonb(coalesce(v_row.ids_acesso, '{}'::text[])),
    'loja_id', v_row.loja_id,
    'cargo_id', v_row.cargo_id,
    'super_admin', coalesce(v_row.super_admin, false),
    'permissoes_acoes', coalesce(v_row.permissoes_acoes, '{}'::jsonb)
  );
end;
$fn$;

create or replace function public.app_listar_usuarios()
returns setof jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_admin  boolean;
begin
  if v_email is null or v_email = '' then
    return;
  end if;

  select * into v_caller
  from public.tab_usuarios u
  where lower(u.email) = v_email
  limit 1;

  if not found then
    return;
  end if;

  v_admin :=
    coalesce(v_caller.super_admin, false)
    or lower(coalesce(v_caller.perfil, '')) in (
      'admin', 'administrador', 'admin geral', 'administrador geral',
      'gestor', 'gerente'
    )
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));

  return query
    select jsonb_build_object(
      'id', u.id,
      'nome', u.nome,
      'email', u.email,
      'usuario', u.usuario,
      'perfil', u.perfil,
      'ativo', u.ativo,
      'ids_acesso', to_jsonb(coalesce(u.ids_acesso, '{}'::text[])),
      'loja_id', u.loja_id,
      'cargo_id', u.cargo_id,
      'super_admin', coalesce(u.super_admin, false),
      'permissoes_acoes', coalesce(u.permissoes_acoes, '{}'::jsonb)
    )
    from public.tab_usuarios u
    where
      -- super_admin OU admin sem loja: todos
      (coalesce(v_caller.super_admin, false) or (v_admin and v_caller.loja_id is null))
      -- admin com loja: usuários da própria loja (+ ele mesmo)
      or (v_admin and v_caller.loja_id is not null and (u.loja_id = v_caller.loja_id or u.id = v_caller.id))
      -- demais: só o próprio registro
      or (not v_admin and u.id = v_caller.id)
    order by u.id;
end;
$fn$;

do $pos$
begin
  if exists (select 1 from public.tab_usuarios where usuario is null or btrim(usuario) = '') then
    raise exception 'poscheck 298: há usuário sem nome de acesso';
  end if;
  if not has_function_privilege('anon', 'public.pub_login_usuario(bigint, text, text)', 'execute') then
    raise exception 'poscheck 298: anon sem acesso a pub_login_usuario';
  end if;
end;
$pos$;

notify pgrst, 'reload schema';

commit;
