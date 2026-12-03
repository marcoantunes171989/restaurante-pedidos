-- ════════════════════════════════════════════════════════════════════════
--  268_venda_caixa_guarda_dados_da_nota.sql — guarda o que foi digitado na
--  tela de pagamento do PDV (CPF/CNPJ, endereço de entrega, nome/IE etc —
--  o mesmo objeto da tela "Dados da nota", formato NOTA_VAZIA) junto do
--  registro da venda (tab_venda_caixa, migration 208).
--
--  Hoje esse registro só guarda itens/valores/forma de pagamento; a tela
--  "Venda sem Nota Fiscal" (vendas-sem-nota) sempre reabre os campos da nota
--  em branco, obrigando o operador a digitar CPF e endereço de novo — e
--  qualquer ajuste manual feito no caixa (ex.: corrigir o CEP) se perde.
--
--  Tudo aditivo e idempotente: coluna nova opcional, funções recriadas com
--  a MESMA assinatura (p_venda já é jsonb — só passa a ler mais uma chave).
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_venda_caixa') is null then
    raise exception 'precheck 268: falta a migration 208 (tab_venda_caixa); nada foi alterado.';
  end if;
end $$;

alter table public.tab_venda_caixa
  add column if not exists nota_caixa jsonb;

create or replace function public.app_venda_caixa_registrar(p_loja_id bigint, p_venda jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ids text[];
  v_codigo text := btrim(coalesce(p_venda ->> 'codigo', ''));
  v_tipo text := coalesce(p_venda ->> 'tipo', '');
  v_comp jsonb := p_venda -> 'composicao';
  v_pag jsonb := p_venda -> 'pagamento';
  v_pedidos jsonb := p_venda -> 'pedidos';
  -- 268: o que o operador/cliente digitou na tela "Dados da nota" do caixa (CPF, nome, endereço de
  -- entrega etc — formato NOTA_VAZIA do app) — opcional, só para pré-preencher a emissão manual depois.
  v_nota_caixa jsonb := case when jsonb_typeof(p_venda -> 'notaCaixa') = 'object' then p_venda -> 'notaCaixa' else null end;
  v_total numeric(12,2);
  v_soma numeric(12,2);
  v_troco numeric(12,2);
begin
  if not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
    return jsonb_build_object('ok', false, 'code', 'SEM_PERMISSAO');
  end if;
  if p_venda is null or v_codigo = '' or length(v_codigo) > 60 or v_tipo not in ('balcao', 'nfce', 'nfe')
     or v_comp is null or jsonb_typeof(v_comp) <> 'object'
     or v_pag is null or jsonb_typeof(v_pag) <> 'object' or jsonb_typeof(v_pag -> 'detalhes') is distinct from 'array'
     or v_pedidos is null or jsonb_typeof(v_pedidos) <> 'array' or length(v_pedidos::text) > 200000 then
    return jsonb_build_object('ok', false, 'code', 'DADOS_INVALIDOS');
  end if;

  select array_agg(distinct x ->> 'id') into v_ids from jsonb_array_elements(v_pedidos) x where coalesce(x ->> 'id', '') <> '';
  if v_ids is null or cardinality(v_ids) > 100 then
    return jsonb_build_object('ok', false, 'code', 'DADOS_INVALIDOS');
  end if;

  v_total := round((v_pag ->> 'total')::numeric, 2);
  v_troco := round(coalesce((v_pag ->> 'troco')::numeric, 0), 2);
  select round(coalesce(sum((d ->> 'valor')::numeric), 0), 2) into v_soma from jsonb_array_elements(v_pag -> 'detalhes') d;
  -- Folga de 1 centavo: arredondamento da taxa de serviço no caixa. A conferência completa continua na emissão da nota.
  if v_total is null or v_total <= 0 or v_troco < 0 or v_soma + 0.01 < v_total
     or coalesce(abs(v_total - round((v_comp ->> 'total')::numeric, 2)) > 0.01, true) then
    return jsonb_build_object('ok', false, 'code', 'VALORES_NAO_CONFEREM');
  end if;

  if (select count(*) from public.tab_pedidos p
       where p.id = any(v_ids) and p.loja_id = p_loja_id and p.status_pagamento = 'pago') <> cardinality(v_ids) then
    return jsonb_build_object('ok', false, 'code', 'PEDIDO_NAO_PAGO');
  end if;

  perform pg_advisory_xact_lock(hashtext('venda_caixa:' || p_loja_id::text));
  if exists (select 1 from public.tab_venda_caixa v where v.loja_id = p_loja_id and (v.codigo = v_codigo or v.pedidos_ids && v_ids)) then
    return jsonb_build_object('ok', true, 'existente', true);
  end if;

  insert into public.tab_venda_caixa (loja_id, codigo, pedidos_ids, mesa, tipo_escolhido, total, composicao, pagamento, pedidos, nota_caixa, criado_por)
  values (p_loja_id, v_codigo, v_ids, left(coalesce(p_venda ->> 'mesa', ''), 120), v_tipo, v_total, v_comp, v_pag, v_pedidos, v_nota_caixa, public.app_caller_email());
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.app_venda_caixa_registrar(bigint, jsonb) from public, anon;
grant execute on function public.app_venda_caixa_registrar(bigint, jsonb) to authenticated;

create or replace function public.app_venda_caixa_listar(p_loja_id bigint, p_desde timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
    return jsonb_build_object('ok', false, 'code', 'SEM_PERMISSAO');
  end if;
  return jsonb_build_object('ok', true, 'vendas', coalesce((
    select jsonb_agg(to_jsonb(t) order by t.criado_em desc)
      from (
        select v.codigo, v.pedidos_ids, v.mesa, v.tipo_escolhido, v.total, v.composicao, v.pagamento, v.pedidos, v.nota_caixa, v.criado_em
          from public.tab_venda_caixa v
         where v.loja_id = p_loja_id and (p_desde is null or v.criado_em >= p_desde)
         order by v.criado_em desc
         limit 500
      ) t), '[]'::jsonb));
end;
$$;
revoke all on function public.app_venda_caixa_listar(bigint, timestamptz) from public, anon;
grant execute on function public.app_venda_caixa_listar(bigint, timestamptz) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_venda_caixa' and column_name = 'nota_caixa') as venda_caixa_tem_nota_caixa,
  has_function_privilege('authenticated', 'public.app_venda_caixa_registrar(bigint, jsonb)', 'execute') as navegador_pode_registrar;

-- Rollback:
-- create or replace function public.app_venda_caixa_registrar(p_loja_id bigint, p_venda jsonb)
-- returns jsonb language plpgsql security definer set search_path = public as $$
-- declare
--   v_ids text[];
--   v_codigo text := btrim(coalesce(p_venda ->> 'codigo', ''));
--   v_tipo text := coalesce(p_venda ->> 'tipo', '');
--   v_comp jsonb := p_venda -> 'composicao';
--   v_pag jsonb := p_venda -> 'pagamento';
--   v_pedidos jsonb := p_venda -> 'pedidos';
--   v_total numeric(12,2);
--   v_soma numeric(12,2);
--   v_troco numeric(12,2);
-- begin
--   if not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
--     return jsonb_build_object('ok', false, 'code', 'SEM_PERMISSAO');
--   end if;
--   if p_venda is null or v_codigo = '' or length(v_codigo) > 60 or v_tipo not in ('balcao', 'nfce', 'nfe')
--      or v_comp is null or jsonb_typeof(v_comp) <> 'object'
--      or v_pag is null or jsonb_typeof(v_pag) <> 'object' or jsonb_typeof(v_pag -> 'detalhes') is distinct from 'array'
--      or v_pedidos is null or jsonb_typeof(v_pedidos) <> 'array' or length(v_pedidos::text) > 200000 then
--     return jsonb_build_object('ok', false, 'code', 'DADOS_INVALIDOS');
--   end if;
--   select array_agg(distinct x ->> 'id') into v_ids from jsonb_array_elements(v_pedidos) x where coalesce(x ->> 'id', '') <> '';
--   if v_ids is null or cardinality(v_ids) > 100 then
--     return jsonb_build_object('ok', false, 'code', 'DADOS_INVALIDOS');
--   end if;
--   v_total := round((v_pag ->> 'total')::numeric, 2);
--   v_troco := round(coalesce((v_pag ->> 'troco')::numeric, 0), 2);
--   select round(coalesce(sum((d ->> 'valor')::numeric), 0), 2) into v_soma from jsonb_array_elements(v_pag -> 'detalhes') d;
--   if v_total is null or v_total <= 0 or v_troco < 0 or v_soma + 0.01 < v_total
--      or coalesce(abs(v_total - round((v_comp ->> 'total')::numeric, 2)) > 0.01, true) then
--     return jsonb_build_object('ok', false, 'code', 'VALORES_NAO_CONFEREM');
--   end if;
--   if (select count(*) from public.tab_pedidos p
--        where p.id = any(v_ids) and p.loja_id = p_loja_id and p.status_pagamento = 'pago') <> cardinality(v_ids) then
--     return jsonb_build_object('ok', false, 'code', 'PEDIDO_NAO_PAGO');
--   end if;
--   perform pg_advisory_xact_lock(hashtext('venda_caixa:' || p_loja_id::text));
--   if exists (select 1 from public.tab_venda_caixa v where v.loja_id = p_loja_id and (v.codigo = v_codigo or v.pedidos_ids && v_ids)) then
--     return jsonb_build_object('ok', true, 'existente', true);
--   end if;
--   insert into public.tab_venda_caixa (loja_id, codigo, pedidos_ids, mesa, tipo_escolhido, total, composicao, pagamento, pedidos, criado_por)
--   values (p_loja_id, v_codigo, v_ids, left(coalesce(p_venda ->> 'mesa', ''), 120), v_tipo, v_total, v_comp, v_pag, v_pedidos, public.app_caller_email());
--   return jsonb_build_object('ok', true);
-- end;
-- $$;
-- create or replace function public.app_venda_caixa_listar(p_loja_id bigint, p_desde timestamptz default null)
-- returns jsonb language plpgsql stable security definer set search_path = public as $$
-- begin
--   if not coalesce(public.app_pode_receber_pagamento(p_loja_id), false) then
--     return jsonb_build_object('ok', false, 'code', 'SEM_PERMISSAO');
--   end if;
--   return jsonb_build_object('ok', true, 'vendas', coalesce((
--     select jsonb_agg(to_jsonb(t) order by t.criado_em desc)
--       from (
--         select v.codigo, v.pedidos_ids, v.mesa, v.tipo_escolhido, v.total, v.composicao, v.pagamento, v.pedidos, v.criado_em
--           from public.tab_venda_caixa v
--          where v.loja_id = p_loja_id and (p_desde is null or v.criado_em >= p_desde)
--          order by v.criado_em desc
--          limit 500
--       ) t), '[]'::jsonb));
-- end;
-- $$;
-- alter table public.tab_venda_caixa drop column if exists nota_caixa;
