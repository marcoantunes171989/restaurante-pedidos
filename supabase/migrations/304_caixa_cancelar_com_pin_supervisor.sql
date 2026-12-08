-- 304_caixa_cancelar_com_pin_supervisor.sql
--
-- Achado em HML (07/12/2026): no caixa, logado como usuário "caixa" (só acesso
-- cashier), "Cancelar conta" e "Cancelar NFC-e" não funcionavam mesmo com o PIN
-- do supervisor / fiscal de caixa cadastrado:
--   • cancelar conta: o PIN era conferido só no navegador; o cancelamento ia por
--     app_pedido_atualizar_status com a identidade do CAIXA, que só aceita
--     cancelamento de quem tem acesso Cozinha/Tablet → "forbidden";
--   • cancelar NFC-e: a tela e o /api/fiscal-emitir só aceitam o administrador
--     da loja (app_fiscal_pode_configurar).
-- Decisão do usuário (07/12/2026): liberar as duas ações para o caixa COM o PIN
-- do supervisor (tab_usuarios.pin_supervisor_hash, migration 272) ou do fiscal
-- de caixa (tab_autorizadores_caixa, migration 276), conferido NO SERVIDOR.
--
-- Cria:
--   1) app_caixa_conferir_supervisor(loja, pin) → {ok, autorizador:{id,nome,...}}
--      Só responde ok para quem pode receber pagamento na loja (caixa/admin/super,
--      app_pode_receber_pagamento) E com PIN válido de supervisor/fiscal da loja.
--      Usada pelas duas abaixo e pelo /api/fiscal-emitir (cancelamento de NFC-e).
--   2) app_caixa_cancelar_conta(pedidos[], motivo, pin) → cancela TODOS os
--      pedidos da conta (tudo ou nada), mesmas travas de app_pedido_atualizar_status:
--      só recebido/preparando/finalizado, nunca pedido pago (trava 212), motivo
--      obrigatório, tudo da mesma loja do caixa. O motivo gravado leva o nome de
--      quem autorizou. Guard do write fence (162) quando existir (HML).
--   3) app_caixa_listar_nfce_cancelaveis(loja) → NFC-e normais autorizadas há
--      menos de 35 min (a janela legal de 30 min é conferida na tela e de novo no
--      servidor da SEFAZ/API) — só para quem pode receber pagamento na loja.
--
-- WFC-2 / PDB: app_caixa_cancelar_conta escreve em tab_pedidos — classificada em
-- excludedWriters (server/db-release-write-fence-manifest.js) com o mesmo motivo
-- das RPCs de caixa; o literal do probe vai na migration 305 (proposta, como
-- 287/290/293). Nenhuma função existente é alterada.
--
-- Rollback:
-- drop function if exists public.app_caixa_listar_nfce_cancelaveis(bigint);
-- drop function if exists public.app_caixa_cancelar_conta(text[], text, text);
-- drop function if exists public.app_caixa_conferir_supervisor(bigint, text);

create or replace function public.app_caixa_conferir_supervisor(p_loja_id bigint, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  r jsonb;
begin
  if p_loja_id is null or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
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

create or replace function public.app_caixa_cancelar_conta(p_pedido_ids text[], p_motivo text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_ids    text[];
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_loja   bigint;
  v_aut    jsonb;
  v_nome   text;
  v_p      public.tab_pedidos%rowtype;
  v_n      int := 0;
begin
  -- PDB-I2D1 write fence guard (162), quando instalado (HML). PROD ainda não tem a 162.
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    perform public.app_assert_business_write_allowed(null, null);
  end if;

  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found then
    raise exception 'not_authenticated';
  end if;
  if coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;

  select array_agg(distinct trim(x)) into v_ids
    from unnest(coalesce(p_pedido_ids, '{}'::text[])) x
   where nullif(trim(x), '') is not null;
  if v_ids is null or cardinality(v_ids) = 0 then
    raise exception 'pedidos_obrigatorios';
  end if;
  if cardinality(v_ids) > 50 then
    raise exception 'pedidos_demais';
  end if;
  if v_motivo is null then
    raise exception 'motivo_cancelamento_obrigatorio';
  end if;

  -- Loja vem SEMPRE das linhas existentes (nunca do navegador).
  select p.loja_id into v_loja from public.tab_pedidos p where p.id = v_ids[1];
  if not found then
    raise exception 'pedido_nao_encontrado';
  end if;
  if not coalesce(v_caller.super_admin, false) and v_caller.loja_id is distinct from v_loja then
    raise exception 'forbidden';
  end if;

  v_aut := public.app_caixa_conferir_supervisor(v_loja, p_pin);
  if not coalesce((v_aut ->> 'ok')::boolean, false) then
    if v_aut ->> 'code' = 'FORBIDDEN' then raise exception 'forbidden'; end if;
    raise exception 'pin_supervisor_invalido';
  end if;
  v_nome := coalesce(nullif(trim(v_aut -> 'autorizador' ->> 'nome'), ''), 'supervisor');

  -- Tudo ou nada: trava e confere cada pedido antes de mudar qualquer um.
  for v_p in select * from public.tab_pedidos where id = any(v_ids) order by id for update loop
    if v_p.loja_id is distinct from v_loja then
      raise exception 'forbidden';
    end if;
    if v_p.status not in ('recebido', 'preparando', 'finalizado') then
      raise exception 'transicao_status_invalida';
    end if;
    if v_p.status_pagamento = 'pago' then
      raise exception 'pedido_pago_nao_pode_ser_cancelado';
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n <> cardinality(v_ids) then
    raise exception 'pedido_nao_encontrado';
  end if;

  update public.tab_pedidos
     set status = 'cancelado',
         motivo_cancelamento = left(v_motivo || ' — autorizado por ' || v_nome, 500)
   where id = any(v_ids);

  return jsonb_build_object('ok', true, 'cancelados', v_n, 'autorizador', v_aut -> 'autorizador');
end;
$$;

create or replace function public.app_caixa_listar_nfce_cancelaveis(p_loja_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_loja_id is null or not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  return jsonb_build_object('ok', true, 'documentos', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', d.id, 'modelo', d.modelo, 'serie', d.serie, 'numero', d.numero, 'ambiente', d.ambiente,
             'status', d.status, 'chave', d.chave, 'protocolo', d.protocolo, 'valor_total', d.valor_total,
             'criado_em', d.criado_em, 'dh_autorizacao', d.dh_autorizacao, 'tp_emis', d.tp_emis,
             'pedidos_ids', d.pedidos_ids,
             'contingencia_numero', (select n.numero from public.loja_fiscal_contingencia c
                                       join public.loja_fiscal_documento n on n.id = c.documento_id
                                      where c.origem_documento_id = d.id)
           ) order by d.dh_autorizacao desc)
      from public.loja_fiscal_documento d
     where d.loja_id = p_loja_id
       and d.modelo = 65
       and d.status = 'autorizado'
       and d.dh_autorizacao > now() - interval '35 minutes'
  ), '[]'::jsonb));
end;
$$;

revoke all on function public.app_caixa_conferir_supervisor(bigint, text) from public, anon;
revoke all on function public.app_caixa_cancelar_conta(text[], text, text) from public, anon;
revoke all on function public.app_caixa_listar_nfce_cancelaveis(bigint) from public, anon;
grant execute on function public.app_caixa_conferir_supervisor(bigint, text) to authenticated, service_role;
grant execute on function public.app_caixa_cancelar_conta(text[], text, text) to authenticated;
grant execute on function public.app_caixa_listar_nfce_cancelaveis(bigint) to authenticated;
