-- ════════════════════════════════════════════════════════════
--  422 — Isolamento entre empresas
--
--  Escopo-release: prod
--
--  1. Empresa e super admin valem pelo cadastro atual (tab_usuarios), não pelo que está gravado no login.
--  2. PIN de convênio: só quem opera o convênio da própria empresa do cliente.
--  3. Consulta de convênio bloqueado: só da própria empresa.
--  4. cupom_validar: volta a trava entre empresas da 212, perdida na 275; fechada ao visitante anônimo.
--  5. Imagens: cada empresa envia só para a própria pasta (ou logos, se for gestor).
--  6. Notificações: o navegador só marca como lida; aparelho e preferências ficam na empresa do cadastro.
--
--  O item 6 só roda onde as tabelas da 064 existem. Se a 064 for aplicada depois, rode a 422 de novo.
--  Não altera dados. Pode rodar de novo sem efeito. Teste: supabase/tests/isolamento-422-integration.sql
--  Desfazer devolve as falhas de isolamento: use só em emergência.
-- ════════════════════════════════════════════════════════════

do $$
declare v_falta text;
begin
  select string_agg(x, ', ') into v_falta from unnest(array[
    'app_caller_email()', 'app_pode_receber_pagamento(bigint)', 'app_pp_gestor_da_loja(bigint)', 'app_pp_financeiro_pode(bigint)',
    'app_convenio_cliente_definir_pin(bigint,text)', 'app_convenio_empresa_bloqueada(bigint)', 'cupom_validar(bigint,text,numeric,text)']) x
   where to_regprocedure('public.' || x) is null;
  if v_falta is not null then
    raise exception 'precheck 422: falta %; nada foi alterado.', v_falta;
  end if;
end $$;

begin;

create or replace function public.app_is_super()
 returns boolean language plpgsql stable security definer set search_path to 'public'
as $function$
-- [isolamento 422] decide pelo cadastro atual; o token não concede super admin.
declare
  v_email text := public.app_caller_email();
  v_super boolean;
begin
  if v_email is null or v_email = '' then return false; end if;
  select u.super_admin into v_super
    from public.tab_usuarios u
   where lower(trim(u.email)) = v_email and u.ativo is not false
   limit 1;
  return coalesce(v_super, false);
end;
$function$;

create or replace function public.app_loja_id()
 returns bigint language plpgsql stable security definer set search_path to 'public'
as $function$
-- [isolamento 422] decide pelo cadastro atual; quem mudou de empresa ou foi removido perde o acesso na hora.
declare
  v_email text := public.app_caller_email();
  v_loja  bigint;
begin
  if v_email is null or v_email = '' then return null; end if;
  select u.loja_id into v_loja
    from public.tab_usuarios u
   where lower(trim(u.email)) = v_email and u.ativo is not false
   limit 1;
  return v_loja;
end;
$function$;

create or replace function public.app_convenio_cliente_definir_pin(p_cliente_id bigint, p_pin text)
 returns void language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
-- [isolamento 422] cliente de outra empresa responde igual a cliente inexistente.
declare
  v_loja bigint;
begin
  select c.loja_id into v_loja from public.tab_clientes c
   where c.id = p_cliente_id and c.empresa_convenio_id is not null;
  if v_loja is null or not (coalesce(public.app_is_super(), false) or coalesce(public.app_loja_id() = v_loja, false)) then
    raise exception 'cliente_sem_vinculo_convenio';
  end if;
  -- Mesma permissão das demais funções do convênio, mais o financeiro.
  if not (coalesce(public.app_pode_receber_pagamento(v_loja), false)
          or coalesce(public.app_pp_gestor_da_loja(v_loja), false)
          or coalesce(public.app_pp_financeiro_pode(v_loja), false)) then
    raise exception 'forbidden';
  end if;
  if p_pin is null or trim(p_pin) = '' then
    return; -- nada informado: mantém o PIN atual
  end if;
  if p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'pin_invalido';
  end if;
  update public.tab_clientes set pin_convenio_hash = crypt(p_pin, gen_salt('bf', 10)) where id = p_cliente_id and loja_id = v_loja;
end;
$function$;

create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  -- [isolamento 422] empresa conveniada de outra loja responde false, como a inexistente.
  select exists (
    select 1
      from public.tab_fechamento_convenio f
      join public.tab_empresas_convenio e on e.id = f.empresa_convenio_id
     where f.empresa_convenio_id = p_empresa_id
       and (public.app_is_super() or e.loja_id = public.app_loja_id())
       and f.status = 'faturado'
       and f.vencimento is not null
       and f.vencimento + coalesce(e.bloquear_apos_dias_vencido, 0) < (now() at time zone 'America/Sao_Paulo')::date
  );
$function$;

do $m$
declare
  v_def  text := replace(pg_get_functiondef('public.cupom_validar(bigint,text,numeric,text)'::regprocedure), chr(13), '');
  v_ini  text := E'begin\n  if v_canal not in (''interno'', ''externo'') then';
  v_onde text := '(loja_id is null or p_loja_id is null or loja_id = p_loja_id)';
begin
  if position('[isolamento 422]' in v_def) > 0 then return; end if;
  if position('[isolamento 419]' in v_def) > 0 then -- homologação recebeu esta trava com o número antigo
    execute replace(v_def, '[isolamento 419]', '[isolamento 422]');
    return;
  end if;
  if position(v_ini in v_def) = 0 or position(v_onde in v_def) = 0 then
    raise exception 'precheck 422: cupom_validar diferente do esperado';
  end if;
  v_def := replace(v_def, v_ini, E'begin\n'
    || E'  -- [isolamento 422] só a própria empresa (o administrador geral pode escolher).\n'
    || E'  if not coalesce(public.app_is_super(), false) then\n'
    || E'    if public.app_loja_id() is null or (p_loja_id is not null and p_loja_id <> public.app_loja_id()) then\n'
    || E'      return json_build_object(''ok'', false, ''status'', ''nao_encontrado'', ''motivo'', ''Cupom não pertence a esta empresa.'');\n'
    || E'    end if;\n'
    || E'    p_loja_id := public.app_loja_id();\n'
    || E'  end if;\n'
    || E'  if v_canal not in (''interno'', ''externo'') then');
  execute replace(v_def, v_onde, '(loja_id is null or loja_id = p_loja_id)');
end;
$m$;

revoke all on function public.cupom_validar(bigint,text,numeric,text) from public, anon;
grant execute on function public.cupom_validar(bigint,text,numeric,text) to authenticated;

drop policy if exists produto_imagens_insert on storage.objects;
create policy produto_imagens_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'produto-imagens'
  and (
    (select public.app_is_super())
    or (storage.foldername(name))[1] = (select public.app_loja_id())::text
    or ((storage.foldername(name))[1] = 'logos' and (select public.app_pp_gestor_da_loja(public.app_loja_id())))
  )
);

-- Notificações: só onde as tabelas existem.
do $n$
begin
  if to_regclass('public.tab_notificacoes') is null or to_regclass('public.tab_push_subscriptions') is null
     or to_regclass('public.tab_notificacao_prefs') is null then
    return;
  end if;

  -- Notificações: o navegador só marca como lida; loja, usuário e texto não podem ser trocados.
  revoke insert, update, delete on public.tab_notificacoes from anon, authenticated;
  grant update (lido_em) on public.tab_notificacoes to authenticated;

  -- Aparelho e preferências de aviso: a empresa é sempre a do cadastro (o administrador geral escolhe a empresa em foco).
  create or replace function public.fn_notif_loja_do_cadastro()
   returns trigger language plpgsql security definer set search_path to 'public'
  as $f$
  declare
    v_loja  bigint;
    v_super boolean;
  begin
    select u.loja_id, coalesce(u.super_admin, false) into v_loja, v_super
      from public.tab_usuarios u where u.id = new.usuario_id;
    if found and not v_super then new.loja_id := v_loja; end if;
    return new;
  end;
  $f$;
  revoke all on function public.fn_notif_loja_do_cadastro() from public, anon, authenticated;

  drop trigger if exists trg_push_subs_loja_cadastro on public.tab_push_subscriptions;
  create trigger trg_push_subs_loja_cadastro before insert or update on public.tab_push_subscriptions
    for each row execute function public.fn_notif_loja_do_cadastro();
  drop trigger if exists trg_notif_prefs_loja_cadastro on public.tab_notificacao_prefs;
  create trigger trg_notif_prefs_loja_cadastro before insert or update on public.tab_notificacao_prefs
    for each row execute function public.fn_notif_loja_do_cadastro();
end;
$n$;

commit;

-- Rollback:
-- create or replace function public.app_is_super()
--  returns boolean language plpgsql stable security definer set search_path to 'public'
-- as $function$
-- declare
--   v_claim boolean;
--   v_email text;
--   v_db    boolean;
--   v_ativo boolean;
-- begin
--   begin
--     v_claim := (coalesce(auth.jwt(), nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'super_admin')::boolean;
--   exception when others then
--     v_claim := null;
--   end;
--   v_email := public.app_caller_email();
--   if v_email is null or v_email = '' then
--     return coalesce(v_claim, false);
--   end if;
--   select u.ativo, u.super_admin into v_ativo, v_db
--     from public.tab_usuarios u
--    where lower(trim(u.email)) = v_email
--    limit 1;
--   if v_ativo is false then
--     return false;
--   end if;
--   return coalesce(v_claim, false) or coalesce(v_db, false);
-- end;
-- $function$;
-- create or replace function public.app_loja_id()
--  returns bigint language plpgsql stable security definer set search_path to 'public'
-- as $function$
-- declare
--   v_claim bigint;
--   v_email text;
--   v_db    bigint;
--   v_ativo boolean;
-- begin
--   begin
--     v_claim := nullif(coalesce(auth.jwt(), nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'loja_id', '')::bigint;
--   exception when others then
--     v_claim := null;
--   end;
--   v_email := public.app_caller_email();
--   if v_email is not null and v_email <> '' then
--     select u.ativo, u.loja_id into v_ativo, v_db
--       from public.tab_usuarios u
--      where lower(trim(u.email)) = v_email
--      limit 1;
--     if v_ativo is false then
--       return null;
--     end if;
--   end if;
--   return coalesce(v_claim, v_db);
-- end;
-- $function$;
-- create or replace function public.app_convenio_cliente_definir_pin(p_cliente_id bigint, p_pin text)
--  returns void language plpgsql security definer set search_path to 'public', 'extensions'
-- as $function$
-- begin
--   if p_cliente_id is null or not exists (select 1 from public.tab_clientes c where c.id = p_cliente_id and c.empresa_convenio_id is not null) then
--     raise exception 'cliente_sem_vinculo_convenio';
--   end if;
--   if p_pin is null or trim(p_pin) = '' then
--     return;
--   end if;
--   if p_pin !~ '^[0-9]{4,8}$' then
--     raise exception 'pin_invalido';
--   end if;
--   update public.tab_clientes set pin_convenio_hash = crypt(p_pin, gen_salt('bf', 10)) where id = p_cliente_id;
-- end;
-- $function$;
-- create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
--  returns boolean language sql stable security definer set search_path to 'public'
-- as $function$
--   select exists (
--     select 1
--       from public.tab_fechamento_convenio f
--       join public.tab_empresas_convenio e on e.id = f.empresa_convenio_id
--      where f.empresa_convenio_id = p_empresa_id
--        and f.status = 'faturado'
--        and f.vencimento is not null
--        and f.vencimento + coalesce(e.bloquear_apos_dias_vencido, 0) < (now() at time zone 'America/Sao_Paulo')::date
--   );
-- $function$;
-- do $m$
-- declare
--   v_def text := replace(pg_get_functiondef('public.cupom_validar(bigint,text,numeric,text)'::regprocedure), chr(13), '');
--   v_a   int  := position('  -- [isolamento 422]' in v_def);
--   v_b   int  := position(E'  if v_canal not in (''interno'', ''externo'') then' in v_def);
-- begin
--   if v_a = 0 then return; end if;
--   v_def := left(v_def, v_a - 1) || substr(v_def, v_b);
--   execute replace(v_def, '(loja_id is null or loja_id = p_loja_id)', '(loja_id is null or p_loja_id is null or loja_id = p_loja_id)');
-- end;
-- $m$;
-- grant execute on function public.cupom_validar(bigint,text,numeric,text) to anon;
-- drop policy if exists produto_imagens_insert on storage.objects;
-- create policy produto_imagens_insert on storage.objects for insert to authenticated
-- with check (bucket_id = 'produto-imagens');
-- do $n$
-- begin
--   if to_regclass('public.tab_notificacoes') is null or to_regclass('public.tab_push_subscriptions') is null
--      or to_regclass('public.tab_notificacao_prefs') is null then
--     return;
--   end if;
--   drop trigger if exists trg_push_subs_loja_cadastro on public.tab_push_subscriptions;
--   drop trigger if exists trg_notif_prefs_loja_cadastro on public.tab_notificacao_prefs;
--   drop function if exists public.fn_notif_loja_do_cadastro();
--   grant insert, update, delete on public.tab_notificacoes to authenticated;
-- end;
-- $n$;
