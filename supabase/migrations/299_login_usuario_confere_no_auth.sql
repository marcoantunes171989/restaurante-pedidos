-- ════════════════════════════════════════════════════════════
--  299 — Login por usuário confere a senha no Supabase Auth
--
--  Roda no HOMOLOGAÇÃO e na PRODUÇÃO, logo depois da 298.
--
--  Problema (HML, 07/12/2026): a 298 conferia a senha em
--  tab_usuarios.senha_hash, uma CÓPIA da senha que pode estar desatualizada
--  (ex.: caixa.hamburgueria — senha do login correta, cópia antiga). Esses
--  usuários ficavam trancados com "Usuário ou senha inválidos".
--
--  Agora pub_login_usuario confere a senha em auth.users.encrypted_password
--  (a mesma que o Supabase Auth usa no login — fonte oficial). Nada mais
--  muda: só devolve o e-mail interno depois de a senha conferir, registra o
--  erro em tab_access_events e bloqueia 15 min após 8 erros.
-- ════════════════════════════════════════════════════════════

--  Desfazer: o rollback da 298 (que roda depois deste, na ordem inversa)
--  remove pub_login_usuario; aqui não há mais nada a desfazer.

-- Rollback:
-- select 1;

begin;

do $pre$
begin
  if to_regprocedure('public.pub_login_usuario(bigint, text, text)') is null then
    raise exception 'precheck 299: falta a migration 298 (pub_login_usuario); nada foi alterado';
  end if;
end;
$pre$;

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

  if v_hash is null or v_hash = '' or v_hash <> crypt(p_senha, v_hash) then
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

notify pgrst, 'reload schema';

commit;
