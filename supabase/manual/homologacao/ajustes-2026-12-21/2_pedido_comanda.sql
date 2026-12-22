-- ════════════════════════════════════════════════════════════════════════
--  SÓ HOMOLOGAÇÃO (zzixvyspwszewhxzusot) — pedido aceita código de comanda que a própria loja tem, mesmo repetido em outra
--  Mesma regra da produção. A trava de manutenção do homologação é mantida.
--  Desfazer: 2_desfazer.sql
-- ════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '5s';

do $amb$
begin
  if not exists (select 1 from pg_proc where proname = 'app_assert_business_write_allowed' and pronamespace = 'public'::regnamespace) then
    raise exception 'Este script é só para a HOMOLOGAÇÃO. Este banco não é o de homologação. Nada foi alterado.';
  end if;
end $amb$;

do $pre$
declare v text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into v from pg_proc p where p.oid = to_regprocedure('public.app_criar_pedido(text, text, jsonb, text, text, text, text, numeric, bigint)');
  if v is null or v not in ('951b9ccbbc24f4f4ce8baa50f7e2caa7', 'dec7a2401ef796f1966334ec897c679f') then
    raise exception 'A função public.app_criar_pedido mudou desde a conferência (%). Nada foi alterado.', coalesce(v, 'ausente');
  end if;
end $pre$;

CREATE OR REPLACE FUNCTION public.app_criar_pedido(p_mesa text, p_comanda text, p_itens jsonb, p_cliente text DEFAULT NULL::text, p_cliente_telefone text DEFAULT NULL::text, p_pagamento_forma text DEFAULT NULL::text, p_pagamento_momento text DEFAULT NULL::text, p_pagamento_troco_para numeric DEFAULT NULL::numeric, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS tab_pedidos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email    text := public.app_caller_email();
  v_caller   public.tab_usuarios%rowtype;
  v_loja     bigint;
  v_mesa     text;
  v_comanda  text;
  v_id       text;
  v_row      public.tab_pedidos%rowtype;
begin
  -- PDB-I2D1 write fence guard (migration 162)
  perform public.app_assert_business_write_allowed(null, null);
  -- Identidade: precisa existir em tab_usuarios e estar ativo. Nenhum
  -- pedido é criado por caller anônimo ou desconhecido — anon NEM
  -- recebe EXECUTE nesta função (ver GRANT abaixo), mas a checagem
  -- fica aqui também (defesa em profundidade / fail-closed real).
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;

  select * into v_caller
  from public.tab_usuarios u
  where lower(trim(u.email)) = lower(trim(v_email))
  limit 1;

  if not found then
    raise exception 'not_authenticated';
  end if;

  if coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;

  -- Autorização funcional server-side (evidência: handleSendOrder usa
  -- canAccess(currentUser,"tablet"); criarPedidoCaixa e
  -- separarItensPedidos usam canAccess(currentUser,"cashier")).
  -- super_admin sempre autorizado (mesmo padrão de tenant abaixo).
  if not coalesce(v_caller.super_admin, false) then
    if not (
      'tablet' = any(coalesce(v_caller.ids_acesso, '{}'::text[]))
      or 'cashier' = any(coalesce(v_caller.ids_acesso, '{}'::text[]))
    ) then
      raise exception 'forbidden';
    end if;
  end if;

  -- Tenant: NUNCA confia em p_loja_id do browser para não-super.
  -- Super precisa informar p_loja_id explicitamente, validado contra
  -- tab_lojas (mesmo padrão de app_criar_mesa, migration 122).
  if coalesce(v_caller.super_admin, false) then
    if p_loja_id is null then
      raise exception 'loja_obrigatoria';
    end if;
    if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id) then
      raise exception 'loja_invalida';
    end if;
    v_loja := p_loja_id;
  else
    if v_caller.loja_id is null then
      raise exception 'forbidden';
    end if;
    v_loja := v_caller.loja_id; -- ignora p_loja_id do cliente
  end if;

  v_mesa := nullif(trim(coalesce(p_mesa, '')), '');
  if v_mesa is null then
    raise exception 'mesa_obrigatoria';
  end if;

  v_comanda := upper(nullif(trim(coalesce(p_comanda, '')), ''));
  if v_comanda is null then
    raise exception 'comanda_obrigatoria';
  end if;

  -- Itens: mesmo contrato mínimo já exigido no client (cart/lista não
  -- pode ser vazio) — array JSON não vazio.
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'itens_obrigatorios';
  end if;

  -- id gerado no servidor — mesmo formato de pub_criar_pedido (050+).
  -- [trava 212] a comanda não pode ser de outra empresa.
  if exists (select 1 from public.tab_comandas c where upper(c.codigo) = v_comanda and c.loja_id is distinct from v_loja)
     and not exists (select 1 from public.tab_comandas c where upper(c.codigo) = v_comanda and c.loja_id = v_loja) then
    raise exception 'comanda_de_outra_empresa';
  end if;
  v_id := 'PED-'
    || lpad((floor(extract(epoch from clock_timestamp()) * 1000)::bigint % 10000000)::text, 7, '0')
    || lpad((floor(random() * 90) + 10)::text, 2, '0');

  insert into public.tab_pedidos (
    id, mesa, comanda, cliente, cliente_telefone, status, status_pagamento,
    itens, loja_id, pagamento_forma, pagamento_momento, pagamento_troco_para
  ) values (
    v_id, v_mesa, v_comanda,
    coalesce(nullif(trim(coalesce(p_cliente, '')), ''), 'Visitante'),
    nullif(trim(coalesce(p_cliente_telefone, '')), ''),
    'recebido',   -- status inicial: sempre server-side, browser não escolhe
    'aberto',     -- status_pagamento inicial: idem
    p_itens,
    v_loja,
    nullif(trim(coalesce(p_pagamento_forma, '')), ''),
    nullif(trim(coalesce(p_pagamento_momento, '')), ''),
    case when p_pagamento_troco_para > 0 then p_pagamento_troco_para else null end
  )
  returning * into v_row;

  return v_row;
end;
$function$;

notify pgrst, 'reload schema';
commit;

-- Conferência. Esperado: true | true
select prosrc like '%c.loja_id = v_loja) then%' as aceita_comanda_da_propria_loja,
       prosrc like '%app_assert_business_write_allowed%' as mantem_trava_de_manutencao
  from pg_proc where oid = 'public.app_criar_pedido(text, text, jsonb, text, text, text, text, numeric, bigint)'::regprocedure;
