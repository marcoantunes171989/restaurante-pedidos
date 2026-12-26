-- 378 · PIN de supervisor / fiscal de caixa: exige login e limita tentativas.
--
-- Antes: app_pdv_verificar_pin_supervisor e app_pdv_verificar_autorizador_caixa
-- aceitavam chamada sem login, para qualquer loja e sem contar erros.
--
-- Agora:
--   * só usuário logado da própria loja (ou super administrador);
--   * erros contados por login: peso 10 em 15 minutos ou 40 em 24 horas bloqueia.
--     O app confere o PIN nas duas fontes (peso 1 cada) e a conferência do
--     servidor vale 2, então o limite é de 5 PINs errados em 15 minutos e
--     20 em 24 horas;
--   * app_caixa_cancelar_conta e app_conta_estornar_parcial respondem a recusa
--     do PIN SEM desfazer a transação (senão a contagem se perderia).

-- Rollback:
-- create or replace function public.app_pdv_verificar_pin_supervisor(p_loja_id bigint, p_pin text)
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public, extensions
-- as $$
-- declare
--   r record;
-- begin
--   if p_loja_id is null or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
--   end if;
--   for r in
--     select id, nome, pin_supervisor_hash
--     from public.tab_usuarios
--     where coalesce(ativo, true) = true
--       and pin_supervisor_hash is not null
--       and (coalesce(super_admin, false) = true or loja_id = p_loja_id)
--       and (coalesce(super_admin, false) = true or 'admin' = any(coalesce(ids_acesso, '{}'::text[])))
--   loop
--     if r.pin_supervisor_hash = crypt(p_pin, r.pin_supervisor_hash) then
--       return jsonb_build_object('ok', true, 'usuario', jsonb_build_object('id', r.id, 'nome', r.nome));
--     end if;
--   end loop;
--   return jsonb_build_object('ok', false, 'code', 'INVALID_PIN');
-- end;
-- $$;
-- create or replace function public.app_pdv_verificar_autorizador_caixa(
--   p_loja_id   bigint,
--   p_credencial text,
--   p_tipo      text default 'pin'
-- )
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public, extensions
-- as $$
-- declare
--   r public.tab_autorizadores_caixa%rowtype;
--   v_tipo text := lower(trim(coalesce(p_tipo, 'pin')));
-- begin
--   if p_loja_id is null or p_credencial is null or trim(p_credencial) = '' then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
--   end if;
--   if v_tipo not in ('pin', 'cartao') then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
--   end if;
--   if v_tipo = 'pin' then
--     if p_credencial !~ '^[0-9]{4,8}$' then
--       return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
--     end if;
--     for r in
--       select * from public.tab_autorizadores_caixa
--       where coalesce(ativo, true) = true and loja_id = p_loja_id and pin_hash is not null
--     loop
--       if r.pin_hash = crypt(p_credencial, r.pin_hash) then
--         return jsonb_build_object('ok', true, 'autorizador', jsonb_build_object('id', r.id, 'nome', r.nome, 'cargo', r.cargo));
--       end if;
--     end loop;
--   else
--     for r in
--       select * from public.tab_autorizadores_caixa
--       where coalesce(ativo, true) = true and loja_id = p_loja_id and cartao_hash is not null
--     loop
--       if r.cartao_hash = crypt(trim(p_credencial), r.cartao_hash) then
--         return jsonb_build_object('ok', true, 'autorizador', jsonb_build_object('id', r.id, 'nome', r.nome, 'cargo', r.cargo));
--       end if;
--     end loop;
--   end if;
--   return jsonb_build_object('ok', false, 'code', 'INVALID_CREDENTIAL');
-- end;
-- $$;
-- grant execute on function public.app_pdv_verificar_pin_supervisor(bigint, text) to anon, authenticated;
-- grant execute on function public.app_pdv_verificar_autorizador_caixa(bigint, text, text) to anon, authenticated;
-- create or replace function public.app_caixa_conferir_supervisor(p_loja_id bigint, p_pin text)
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public, extensions
-- as $$
-- declare
--   r jsonb;
--   v_nome text;
-- begin
--   if p_loja_id is null then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
--   end if;
--   if not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
--     return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
--   end if;
--   if not coalesce((select l.exigir_pin_supervisor from public.tab_lojas l where l.id = p_loja_id), false) then
--     select u.nome into v_nome from public.tab_usuarios u
--      where lower(trim(u.email)) = lower(trim(coalesce(public.app_caller_email(), ''))) limit 1;
--     return jsonb_build_object('ok', true,
--       'autorizador', jsonb_build_object('nome', coalesce(nullif(trim(v_nome), ''), 'operador')),
--       'fonte', 'sem_pin');
--   end if;
--   if not public.fn_loja_tem_supervisor_pin(p_loja_id) then
--     return jsonb_build_object('ok', false, 'code', 'NO_SUPERVISOR');
--   end if;
--   if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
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
-- do $volta$
-- declare
--   v_def text := pg_get_functiondef('public.app_caixa_cancelar_conta(text[],text,text)'::regprocedure);
-- begin
--   execute regexp_replace(v_def, 'return public\.app_pp_pin_recusa\([^;]*;', 'raise exception ''pin_supervisor_invalido'';');
-- end;
-- $volta$;
-- do $volta$
-- declare
--   v_def text := pg_get_functiondef('public.app_conta_estornar_parcial(bigint,text,bigint)'::regprocedure);
-- begin
--   execute regexp_replace(v_def, 'return public\.app_pp_pin_recusa\([^;]*;', 'raise exception ''pin_invalido'';');
-- end;
-- $volta$;
-- drop function if exists public.app_pp_pin_bloqueado();
-- drop function if exists public.app_pp_pin_errado(bigint, int);
-- drop function if exists public.app_pp_pin_supervisor_de(bigint, text);
-- drop function if exists public.app_pp_pin_fiscal_de(bigint, text, text);
-- drop function if exists public.app_pp_pin_recusa(text);
-- drop table if exists public.tab_pin_tentativas;
-- notify pgrst, 'reload schema';

begin;

create table if not exists public.tab_pin_tentativas (
  id         bigint generated always as identity primary key,
  usuario    uuid        not null,
  loja_id    bigint      not null,
  peso       smallint    not null,
  criado_em  timestamptz not null default now()
);
create index if not exists idx_tab_pin_tentativas_usuario
  on public.tab_pin_tentativas (usuario, criado_em);
alter table public.tab_pin_tentativas enable row level security;
revoke all on table public.tab_pin_tentativas from public, anon, authenticated;

-- Internas: nenhuma é chamável pela API.
create or replace function public.app_pp_pin_bloqueado()
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return true; end if;
  -- Uma conferência por vez para o mesmo login (chamadas em paralelo não furam o limite).
  perform pg_advisory_xact_lock(hashtextextended('pp_pin:' || v_uid::text, 0));
  return (
    select coalesce(sum(t.peso) filter (where t.criado_em > now() - interval '15 minutes'), 0) >= 10
        or coalesce(sum(t.peso), 0) >= 40
      from public.tab_pin_tentativas t
     where t.usuario = v_uid and t.criado_em > now() - interval '24 hours'
  );
end;
$$;

create or replace function public.app_pp_pin_errado(p_loja_id bigint, p_peso int)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.tab_pin_tentativas
   where usuario = auth.uid() and criado_em <= now() - interval '24 hours';
  insert into public.tab_pin_tentativas (usuario, loja_id, peso)
  values (auth.uid(), p_loja_id, p_peso);
end;
$$;

create or replace function public.app_pp_pin_supervisor_de(p_loja_id bigint, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  r record;
begin
  for r in
    select id, nome, pin_supervisor_hash
      from public.tab_usuarios
     where coalesce(ativo, true) = true
       and pin_supervisor_hash is not null
       and (coalesce(super_admin, false) = true or loja_id = p_loja_id)
       and (coalesce(super_admin, false) = true or 'admin' = any(coalesce(ids_acesso, '{}'::text[])))
  loop
    if r.pin_supervisor_hash = crypt(p_pin, r.pin_supervisor_hash) then
      return jsonb_build_object('id', r.id, 'nome', r.nome);
    end if;
  end loop;
  return null;
end;
$$;

create or replace function public.app_pp_pin_fiscal_de(p_loja_id bigint, p_credencial text, p_tipo text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  r public.tab_autorizadores_caixa%rowtype;
begin
  for r in
    select * from public.tab_autorizadores_caixa
     where coalesce(ativo, true) = true and loja_id = p_loja_id
       and case when p_tipo = 'pin' then pin_hash else cartao_hash end is not null
  loop
    if (p_tipo = 'pin' and r.pin_hash = crypt(p_credencial, r.pin_hash))
       or (p_tipo = 'cartao' and r.cartao_hash = crypt(trim(p_credencial), r.cartao_hash)) then
      return jsonb_build_object('id', r.id, 'nome', r.nome, 'cargo', r.cargo);
    end if;
  end loop;
  return null;
end;
$$;

-- Recusa que mantém o que foi gravado: o PostgREST responde 400 e confirma a transação.
create or replace function public.app_pp_pin_recusa(p_mensagem text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform set_config('response.status', '400', true);
  return jsonb_build_object('code', 'P0001', 'message', p_mensagem, 'details', null, 'hint', null);
end;
$$;

revoke all on function public.app_pp_pin_bloqueado()                    from public, anon, authenticated;
revoke all on function public.app_pp_pin_errado(bigint, int)            from public, anon, authenticated;
revoke all on function public.app_pp_pin_supervisor_de(bigint, text)    from public, anon, authenticated;
revoke all on function public.app_pp_pin_fiscal_de(bigint, text, text)  from public, anon, authenticated;
revoke all on function public.app_pp_pin_recusa(text)                   from public, anon, authenticated;

create or replace function public.app_pdv_verificar_pin_supervisor(p_loja_id bigint, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_quem jsonb;
begin
  if p_loja_id is null or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if auth.uid() is null
     or not (coalesce(public.app_is_super(), false) or coalesce(public.app_loja_id() = p_loja_id, false)) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if public.app_pp_pin_bloqueado() then
    return jsonb_build_object('ok', false, 'code', 'TOO_MANY_ATTEMPTS');
  end if;
  v_quem := public.app_pp_pin_supervisor_de(p_loja_id, p_pin);
  if v_quem is not null then
    return jsonb_build_object('ok', true, 'usuario', v_quem);
  end if;
  -- PIN de fiscal de caixa é válido na outra função: não conta como erro.
  if public.app_pp_pin_fiscal_de(p_loja_id, p_pin, 'pin') is null then
    perform public.app_pp_pin_errado(p_loja_id, 1);
  end if;
  return jsonb_build_object('ok', false, 'code', 'INVALID_PIN');
end;
$$;

create or replace function public.app_pdv_verificar_autorizador_caixa(
  p_loja_id    bigint,
  p_credencial text,
  p_tipo       text default 'pin'
)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_tipo text := lower(trim(coalesce(p_tipo, 'pin')));
  v_quem jsonb;
begin
  if p_loja_id is null or p_credencial is null or trim(p_credencial) = ''
     or v_tipo not in ('pin', 'cartao')
     or (v_tipo = 'pin' and p_credencial !~ '^[0-9]{4,8}$') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if auth.uid() is null
     or not (coalesce(public.app_is_super(), false) or coalesce(public.app_loja_id() = p_loja_id, false)) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if public.app_pp_pin_bloqueado() then
    return jsonb_build_object('ok', false, 'code', 'TOO_MANY_ATTEMPTS');
  end if;
  v_quem := public.app_pp_pin_fiscal_de(p_loja_id, p_credencial, v_tipo);
  if v_quem is not null then
    return jsonb_build_object('ok', true, 'autorizador', v_quem);
  end if;
  if v_tipo = 'cartao' or public.app_pp_pin_supervisor_de(p_loja_id, p_credencial) is null then
    perform public.app_pp_pin_errado(p_loja_id, 1);
  end if;
  return jsonb_build_object('ok', false, 'code', 'INVALID_CREDENTIAL');
end;
$$;

revoke all on function public.app_pdv_verificar_pin_supervisor(bigint, text)          from public, anon;
revoke all on function public.app_pdv_verificar_autorizador_caixa(bigint, text, text) from public, anon;
grant execute on function public.app_pdv_verificar_pin_supervisor(bigint, text)          to authenticated, service_role;
grant execute on function public.app_pdv_verificar_autorizador_caixa(bigint, text, text) to authenticated, service_role;

-- Mesma regra da 358; muda só a conferência do PIN (bloqueio e uma contagem por erro).
create or replace function public.app_caixa_conferir_supervisor(p_loja_id bigint, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_quem jsonb;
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
  if not public.fn_loja_tem_supervisor_pin(p_loja_id) then
    return jsonb_build_object('ok', false, 'code', 'NO_SUPERVISOR');
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if public.app_pp_pin_bloqueado() then
    return jsonb_build_object('ok', false, 'code', 'TOO_MANY_ATTEMPTS');
  end if;
  v_quem := public.app_pp_pin_supervisor_de(p_loja_id, p_pin);
  if v_quem is not null then
    return jsonb_build_object('ok', true, 'autorizador', v_quem, 'fonte', 'supervisor');
  end if;
  v_quem := public.app_pp_pin_fiscal_de(p_loja_id, p_pin, 'pin');
  if v_quem is not null then
    return jsonb_build_object('ok', true, 'autorizador', v_quem, 'fonte', 'fiscal_caixa');
  end if;
  perform public.app_pp_pin_errado(p_loja_id, 2);
  return jsonb_build_object('ok', false, 'code', 'INVALID_PIN');
end;
$$;

-- Cancelamento e estorno: troca só a linha que levantava erro de PIN, preservando
-- o restante da função instalada (no HML ela tem a guarda de manutenção).
do $patch$
declare
  alvo record;
  v_def text;
begin
  for alvo in
    select * from (values
      ('public.app_caixa_cancelar_conta(text[],text,text)',
       $a$raise exception 'pin_supervisor_invalido';$a$,
       $b$return public.app_pp_pin_recusa(case when v_aut ->> 'code' = 'TOO_MANY_ATTEMPTS' then 'pin_supervisor_invalido pin_bloqueado' else 'pin_supervisor_invalido' end);$b$),
      ('public.app_conta_estornar_parcial(bigint,text,bigint)',
       $a$raise exception 'pin_invalido';$a$,
       $b$return public.app_pp_pin_recusa(case when v_aut ->> 'code' = 'TOO_MANY_ATTEMPTS' then 'pin_invalido pin_bloqueado' else 'pin_invalido' end);$b$)
    ) as t(funcao, antes, depois)
  loop
    v_def := pg_get_functiondef(alvo.funcao::regprocedure);
    continue when position('app_pp_pin_recusa' in v_def) > 0;
    if position(alvo.antes in v_def) = 0 then
      raise exception 'funcao_diferente_do_esperado: %', alvo.funcao;
    end if;
    execute replace(v_def, alvo.antes, alvo.depois);
  end loop;
end;
$patch$;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: false | false | true | true | true | true
select
  has_function_privilege('anon', 'public.app_pdv_verificar_pin_supervisor(bigint,text)', 'execute')          as anon_supervisor,
  has_function_privilege('anon', 'public.app_pdv_verificar_autorizador_caixa(bigint,text,text)', 'execute')  as anon_fiscal,
  has_function_privilege('authenticated', 'public.app_pdv_verificar_pin_supervisor(bigint,text)', 'execute') as logado_supervisor,
  not has_table_privilege('authenticated', 'public.tab_pin_tentativas', 'select')                            as contagem_fechada,
  position('app_pp_pin_recusa' in pg_get_functiondef('public.app_caixa_cancelar_conta(text[],text,text)'::regprocedure)) > 0    as cancelar_ok,
  position('app_pp_pin_recusa' in pg_get_functiondef('public.app_conta_estornar_parcial(bigint,text,bigint)'::regprocedure)) > 0 as estorno_ok;
