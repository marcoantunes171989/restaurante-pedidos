-- ════════════════════════════════════════════════════════════════════════
--  272_pin_supervisor_pdv.sql — PIN de supervisor para autorizações do PDV
--  (seção 4.3/7 da especificação "PDV Premium V3"): desconto/acréscimo
--  acima do limite da empresa, e cancelamento de item, passam a poder ser
--  autorizados por um PIN curto — sem reaproveitar o login completo
--  (auth.signInWithPassword trocaria a sessão do operador do caixa).
--
--  Mesma técnica da migration 112 (hash de senha por bcrypt/pgcrypto),
--  agora num campo PRÓPRIO: `pin_supervisor_hash`. O PIN NUNCA é comparado
--  no navegador nem devolvido por nenhuma função — só o hash fica no banco.
--
--  app_pdv_verificar_pin_supervisor(loja, pin): acha, entre os usuários
--  ativos da loja (ou super_admin) com `admin` em ids_acesso e PIN já
--  cadastrado, algum cujo PIN bata. Devolve {ok, usuario:{id,nome}} ou
--  {ok:false, code}. Concedida a anon+authenticated (mesmo padrão de
--  app_validar_login) porque o PDV roda com a sessão do OPERADOR do caixa,
--  não a do supervisor — ela não pode depender de um JWT de admin.
--
--  app_pdv_definir_pin_supervisor(pin): autoatendimento — o próprio usuário
--  (identificado pelo JWT, mesmo padrão de app_salvar_usuario) define o seu
--  PIN. Ainda SEM tela própria nesta etapa (fica para uma tela de perfil/
--  admin futura) — pode ser chamada direto via `supabase.rpc(...)` por
--  quem já está autenticado no painel administrativo.
--
--  Tudo aditivo e idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_usuarios') is null
     or to_regprocedure('pgcrypto.crypt(text,text)') is null and to_regprocedure('public.crypt(text,text)') is null then
    raise exception 'precheck 272: falta tab_usuarios ou a extensão pgcrypto (migration 112); nada foi alterado.';
  end if;
end $$;

alter table public.tab_usuarios
  add column if not exists pin_supervisor_hash text;

comment on column public.tab_usuarios.pin_supervisor_hash is
  'Hash bcrypt (pgcrypto crypt/gen_salt bf) do PIN de autorização do PDV. NUNCA retornar nem comparar fora do banco.';

create or replace function public.app_pdv_verificar_pin_supervisor(p_loja_id bigint, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_loja_id is null or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;

  for r in
    select id, nome, pin_supervisor_hash
    from public.tab_usuarios
    where coalesce(ativo, true) = true
      and pin_supervisor_hash is not null
      and (coalesce(super_admin, false) = true or loja_id = p_loja_id)
      and (coalesce(super_admin, false) = true or 'admin' = any(coalesce(ids_acesso, '{}'::text[])))
  loop
    if r.pin_supervisor_hash = crypt(p_pin, r.pin_supervisor_hash) then
      return jsonb_build_object('ok', true, 'usuario', jsonb_build_object('id', r.id, 'nome', r.nome));
    end if;
  end loop;

  return jsonb_build_object('ok', false, 'code', 'INVALID_PIN');
end;
$$;
revoke all on function public.app_pdv_verificar_pin_supervisor(bigint, text) from public;
grant execute on function public.app_pdv_verificar_pin_supervisor(bigint, text) to anon, authenticated;
comment on function public.app_pdv_verificar_pin_supervisor(bigint, text) is
  'Verifica PIN de supervisor por HASH para autorizações do PDV (V3 seção 4.3/7). NUNCA retorna PIN nem hash.';

create or replace function public.app_pdv_definir_pin_supervisor(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_id bigint;
begin
  if v_email = '' then
    return jsonb_build_object('ok', false, 'code', 'AUTH_REQUIRED');
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'PIN deve ter de 4 a 8 dígitos.');
  end if;

  select id into v_id from public.tab_usuarios where lower(email) = v_email and coalesce(ativo, true) = true limit 1;
  if v_id is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  update public.tab_usuarios set pin_supervisor_hash = crypt(p_pin, gen_salt('bf', 10)) where id = v_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.app_pdv_definir_pin_supervisor(text) from public;
grant execute on function public.app_pdv_definir_pin_supervisor(text) to authenticated;
comment on function public.app_pdv_definir_pin_supervisor(text) is
  'Autoatendimento: o próprio usuário (JWT) define o PIN de supervisor do PDV. Grava HASH; nunca retorna PIN.';

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_usuarios' and column_name = 'pin_supervisor_hash') as tem_coluna,
  exists (select 1 from pg_proc where proname = 'app_pdv_verificar_pin_supervisor') as tem_funcao_verificar,
  exists (select 1 from pg_proc where proname = 'app_pdv_definir_pin_supervisor') as tem_funcao_definir;

-- Rollback:
-- revoke execute on function public.app_pdv_definir_pin_supervisor(text) from authenticated;
-- drop function if exists public.app_pdv_definir_pin_supervisor(text);
-- revoke execute on function public.app_pdv_verificar_pin_supervisor(bigint, text) from anon, authenticated;
-- drop function if exists public.app_pdv_verificar_pin_supervisor(bigint, text);
-- alter table public.tab_usuarios drop column if exists pin_supervisor_hash;
