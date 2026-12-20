-- ════════════════════════════════════════════════════════════
--  357 — Parâmetro "Exigir PIN de supervisor" (Financeiro › Fiscal de Caixa)
--
--  Escopo-release: prod
--
--  Por loja, DESMARCADO por padrão: sem o parâmetro, encerrar caixa, sangria,
--  desconto/acréscimo acima do limite, cancelamentos e estornos seguem sem PIN
--  (quem está logado responde pela ação). Marcado, tudo isso exige PIN de
--  supervisor — e a loja precisa ter ao menos um supervisor com PIN cadastrado
--  (usuário admin com PIN, ou autorizador ativo da tela Fiscal de Caixa).
--  Vai para o PRODUÇÃO junto com o código (a primeira versão estava marcada como só-HML por engano).
--  O servidor aplica a regra: app_caixa_conferir_supervisor (cancelar conta e
--  estorno parcial) só dispensa o PIN quando o parâmetro está desmarcado.
--  Idempotente. Para desfazer, use o bloco de rollback no fim do arquivo (restaura a função da 304,
--  remove as 3 funções novas e a coluna).
-- ════════════════════════════════════════════════════════════
alter table public.tab_lojas
  add column if not exists exigir_pin_supervisor boolean not null default false;

comment on column public.tab_lojas.exigir_pin_supervisor is
  'Parâmetro financeiro (357): true = ações sensíveis do caixa exigem PIN de supervisor; false (padrão) = sem PIN.';

-- Há supervisor com PIN na loja?
create or replace function public.fn_loja_tem_supervisor_pin(p_loja_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.tab_usuarios u
     where coalesce(u.ativo, true) and u.pin_supervisor_hash is not null
       and (coalesce(u.super_admin, false)
            or (u.loja_id = p_loja_id and 'admin' = any(coalesce(u.ids_acesso, '{}'::text[]))))
  ) or exists (
    select 1 from public.tab_autorizadores_caixa a
     where a.loja_id = p_loja_id and a.ativo and a.pin_hash is not null
  );
$$;
revoke all on function public.fn_loja_tem_supervisor_pin(bigint) from public, anon, authenticated;

-- Lê o parâmetro (qualquer usuário logado da loja ou super admin).
create or replace function public.app_pin_supervisor_config(p_loja_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
begin
  if v_email is null or trim(v_email) = '' then raise exception 'not_authenticated'; end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then raise exception 'forbidden'; end if;
  if not coalesce(v_caller.super_admin, false) and v_caller.loja_id is distinct from p_loja_id then
    raise exception 'forbidden';
  end if;
  return jsonb_build_object(
    'exigir', coalesce((select l.exigir_pin_supervisor from public.tab_lojas l where l.id = p_loja_id), false),
    'temSupervisor', public.fn_loja_tem_supervisor_pin(p_loja_id)
  );
end;
$$;
revoke all on function public.app_pin_supervisor_config(bigint) from public, anon, authenticated;
grant execute on function public.app_pin_supervisor_config(bigint) to authenticated;

-- Liga/desliga (só administrador). Ligar exige supervisor com PIN cadastrado.
create or replace function public.app_pin_supervisor_definir(p_loja_id bigint, p_exigir boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
begin
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    perform public.app_assert_business_write_allowed(null, null);
  end if;
  if v_email is null or trim(v_email) = '' then raise exception 'not_authenticated'; end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then raise exception 'forbidden'; end if;
  if not (
    coalesce(v_caller.super_admin, false)
    or lower(coalesce(v_caller.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]))
  ) then raise exception 'forbidden'; end if;
  if not coalesce(v_caller.super_admin, false) and v_caller.loja_id is distinct from p_loja_id then
    raise exception 'forbidden';
  end if;
  if coalesce(p_exigir, false) and not public.fn_loja_tem_supervisor_pin(p_loja_id) then
    raise exception 'sem_supervisor_cadastrado';
  end if;
  update public.tab_lojas set exigir_pin_supervisor = coalesce(p_exigir, false) where id = p_loja_id;
  if not found then raise exception 'loja_nao_encontrada'; end if;
  return jsonb_build_object('exigir', coalesce(p_exigir, false));
end;
$$;
revoke all on function public.app_pin_supervisor_definir(bigint, boolean) from public, anon, authenticated;
grant execute on function public.app_pin_supervisor_definir(bigint, boolean) to authenticated;

-- Conferência do servidor (cancelar conta / estorno): sem o parâmetro, não pede PIN.
create or replace function public.app_caixa_conferir_supervisor(p_loja_id bigint, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  r jsonb;
  v_nome text;
begin
  if p_loja_id is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if not coalesce((select l.exigir_pin_supervisor from public.tab_lojas l where l.id = p_loja_id), false) then
    select u.nome into v_nome from public.tab_usuarios u
     where lower(trim(u.email)) = lower(trim(coalesce(public.app_caller_email(), ''))) limit 1;
    return jsonb_build_object('ok', true,
      'autorizador', jsonb_build_object('nome', coalesce(nullif(trim(v_nome), ''), 'operador')),
      'fonte', 'sem_pin');
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  r := public.app_pdv_verificar_pin_supervisor(p_loja_id, p_pin);
  if coalesce((r ->> 'ok')::boolean, false) then
    return jsonb_build_object('ok', true, 'autorizador', r -> 'usuario', 'fonte', 'supervisor');
  end if;
  r := public.app_pdv_verificar_autorizador_caixa(p_loja_id, p_pin, 'pin');
  if coalesce((r ->> 'ok')::boolean, false) then
    return jsonb_build_object('ok', true, 'autorizador', r -> 'autorizador', 'fonte', 'fiscal_caixa');
  end if;
  return jsonb_build_object('ok', false, 'code', 'INVALID_PIN');
end;
$$;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- create or replace function public.app_caixa_conferir_supervisor(p_loja_id bigint, p_pin text)
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public, extensions
-- as $$
-- declare
--   r jsonb;
-- begin
--   if p_loja_id is null or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
--   end if;
--   if not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
--     return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
--   end if;
--   r := public.app_pdv_verificar_pin_supervisor(p_loja_id, p_pin);
--   if coalesce((r ->> 'ok')::boolean, false) then
--     return jsonb_build_object('ok', true, 'autorizador', r -> 'usuario', 'fonte', 'supervisor');
--   end if;
--   r := public.app_pdv_verificar_autorizador_caixa(p_loja_id, p_pin, 'pin');
--   if coalesce((r ->> 'ok')::boolean, false) then
--     return jsonb_build_object('ok', true, 'autorizador', r -> 'autorizador', 'fonte', 'fiscal_caixa');
--   end if;
--   return jsonb_build_object('ok', false, 'code', 'INVALID_PIN');
-- end;
-- $$;
-- drop function if exists public.app_pin_supervisor_definir(bigint, boolean);
-- drop function if exists public.app_pin_supervisor_config(bigint);
-- drop function if exists public.fn_loja_tem_supervisor_pin(bigint);
-- alter table public.tab_lojas drop column if exists exigir_pin_supervisor;
-- ════════════════════════════════════════════════════════════
