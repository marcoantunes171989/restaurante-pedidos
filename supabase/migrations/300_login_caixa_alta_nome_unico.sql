-- ════════════════════════════════════════════════════════════
--  300 — Usuário e senha em CAIXA ALTA + nome único por loja
--
--  Roda no HOMOLOGAÇÃO e na PRODUÇÃO, depois da 299.
--
--  Pedido (07/12/2026): usuário e senha sempre em caixa alta, no cadastro e
--  no login; e na mesma loja não pode repetir usuário, nome nem e-mail.
--
--  1) tab_usuarios.usuario passa para CAIXA ALTA (todos os existentes; o
--     gatilho da 298 grava novos já em caixa alta). O índice único da 298
--     (loja + lower(usuario)) continua valendo.
--  2) Nome completo único por loja (sem diferenciar maiúsculas/espaços).
--     E-mail já é único no sistema todo (001) e usuário já é único por loja.
--  3) pub_login_usuario confere a senha em CAIXA ALTA primeiro. Para não
--     trancar quem tem senha antiga cadastrada em minúsculas, também aceita
--     a senha como digitada e em minúsculas — e devolve QUAL forma conferiu,
--     para o navegador entrar no Supabase Auth com ela. Senhas novas ou
--     trocadas já são gravadas em caixa alta pelo servidor.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop index if exists public.ux_tab_usuarios_loja_nome;

begin;

do $pre$
begin
  if to_regprocedure('public.pub_login_usuario(bigint, text, text)') is null
     or to_regprocedure('public.app_tab_usuarios_usuario_padrao()') is null then
    raise exception 'precheck 300: faltam as migrations 298/299; nada foi alterado';
  end if;
  if exists (
    select 1 from public.tab_usuarios
     group by coalesce(loja_id, 0), lower(btrim(nome))
    having count(*) > 1
  ) then
    raise exception 'precheck 300: já existem nomes repetidos na mesma loja; nada foi alterado';
  end if;
end;
$pre$;

-- ── gatilho: usuário sempre em caixa alta ─────────────────────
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
    new.usuario := upper(btrim(new.usuario));
    return new;
  end if;
  v_base := nullif(upper(split_part(btrim(coalesce(new.email, '')), '@', 1)), '');
  v_base := coalesce(v_base, 'USUARIO');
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

update public.tab_usuarios
   set usuario = upper(usuario)
 where usuario is distinct from upper(usuario);

-- ── nome completo único por loja ──────────────────────────────
create unique index if not exists ux_tab_usuarios_loja_nome
  on public.tab_usuarios (coalesce(loja_id, 0), lower(btrim(nome)));

-- ── login: senha em caixa alta (com tolerância às senhas antigas) ──
create or replace function public.pub_login_usuario(p_loja_id bigint, p_usuario text, p_senha text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_usuario text := lower(btrim(coalesce(p_usuario, '')));
  v_row     public.tab_usuarios%rowtype;
  v_hash    text;
  v_erros   integer;
  v_forma   text;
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

  -- Senha oficial do login (Supabase Auth), não a cópia de tab_usuarios.
  select a.encrypted_password into v_hash
    from auth.users a
   where lower(a.email) = lower(btrim(v_row.email))
   limit 1;

  if v_hash is not null and v_hash <> '' then
    if v_hash = crypt(upper(p_senha), v_hash) then
      v_forma := 'MAIUSCULA';
    elsif v_hash = crypt(p_senha, v_hash) then
      v_forma := 'DIGITADA';
    elsif v_hash = crypt(lower(p_senha), v_hash) then
      v_forma := 'MINUSCULA';
    end if;
  end if;

  if v_forma is null then
    insert into public.tab_access_events (user_id, loja_id, event_type, description, metadata)
    values (v_row.id, coalesce(p_loja_id, v_row.loja_id), 'LOGIN_DENIED', 'Usuário ou senha incorretos.',
            jsonb_build_object('via', 'usuario', 'usuario', v_row.usuario, 'motivo', 'credencial'));
    return jsonb_build_object('ok', false, 'code', 'INVALID_CREDENTIALS');
  end if;

  if v_row.ativo is false then
    return jsonb_build_object('ok', false, 'code', 'USER_INACTIVE');
  end if;

  return jsonb_build_object('ok', true, 'email', lower(btrim(v_row.email)), 'senha', v_forma);
end;
$fn$;

revoke all on function public.pub_login_usuario(bigint, text, text) from public;
grant execute on function public.pub_login_usuario(bigint, text, text) to anon, authenticated;

do $pos$
begin
  if exists (select 1 from public.tab_usuarios where usuario is distinct from upper(usuario)) then
    raise exception 'poscheck 300: ainda há usuário fora da caixa alta';
  end if;
end;
$pos$;

notify pgrst, 'reload schema';

commit;
