-- ════════════════════════════════════════════════════════════
--  358 — PIN de supervisor no cancelamento: obrigatório por padrão
--
--  Escopo-release: prod
--
--  Pergunta da tela de parâmetros: "Utiliza PIN para cancelamento como obrigatório?
--  Sim / Não" (uma só opção). A regra da empresa (tab_lojas.exigir_pin_supervisor,
--  migration 357) vale para TODAS as ações sensíveis do caixa: encerrar caixa, sangria,
--  desconto/acréscimo acima do limite, cancelar conta/item, estornar pagamento e
--  cancelar NFC-e.
--
--  1) Padrão passa a ser SIM (obrigatório) para empresas novas.
--  2) Empresas existentes que JÁ têm supervisor/fiscal de caixa com PIN passam a SIM;
--     as que não têm ficam como estão (não dá para exigir PIN sem quem libere).
--  3) Com SIM e sem supervisor cadastrado, o servidor responde NO_SUPERVISOR em vez de
--     "PIN incorreto", e a tela orienta a cadastrar o supervisor ou marcar Não.
--  Idempotente. Rollback no fim do arquivo (os valores já gravados pelo backfill do item 2 não são desfeitos).
-- ════════════════════════════════════════════════════════════
alter table public.tab_lojas alter column exigir_pin_supervisor set default true;

update public.tab_lojas l
   set exigir_pin_supervisor = true
 where coalesce(l.exigir_pin_supervisor, false) = false
   and public.fn_loja_tem_supervisor_pin(l.id);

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
  if not public.fn_loja_tem_supervisor_pin(p_loja_id) then
    return jsonb_build_object('ok', false, 'code', 'NO_SUPERVISOR');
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
-- alter table public.tab_lojas alter column exigir_pin_supervisor set default false;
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
-- ════════════════════════════════════════════════════════════
