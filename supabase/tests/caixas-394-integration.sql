-- Teste da 394 em Postgres local descartável (nunca em HML/PROD). Continua do teste da 226, com as funções reais.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/caixas-394-integration.sql   (a partir da raiz do projeto)
\i supabase/tests/estorno-226-integration.sql

-- O que veio depois da 226 e a 394 usa.
create table public.tab_pdvs (id bigint primary key, loja_id bigint, codigo text, padrao boolean default false, ativo boolean default true);
create table public.tab_caixa_politica (loja_id bigint primary key, controla boolean);
alter table public.tab_caixas add column pdv_id bigint, add column aberto_em timestamptz default now();
alter table public.tab_pedidos add column if not exists taxa_entrega numeric default 0;
create table public.loja_integracao_ifood (loja_id bigint primary key, forma_dinheiro_id bigint, forma_cartao_id bigint, forma_online_id bigint);
create table public.tab_ifood_pedido (id bigint primary key, loja_id bigint, pedido_id text, status text, desconto_loja numeric default 0, pagamento_tipo text,
  numero_ifood text, pago_em timestamptz, atualizado_em timestamptz);
-- Corpo da 345 com a soma arredondada por item (381): a 394 tem de preservar essa correção.
create or replace function public.app_ifood_baixar(p_ifood_pedido_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u      public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  r        public.tab_ifood_pedido%rowtype;
  p        public.tab_pedidos%rowtype;
  c        public.loja_integracao_ifood%rowtype;
  v_forma  text;
  v_itens  numeric;
  v_desc   numeric;
  v_taxa   numeric;
  v_total  numeric;
  v_parc   jsonb;
  v_comp   jsonb;
  v_pag    bigint;
  v_caixa  bigint;
begin
  perform public.app_assert_business_write_allowed(null, null);

  select * into r from public.tab_ifood_pedido where id = p_ifood_pedido_id for update;
  if not found then raise exception 'ifood_pedido_nao_encontrado'; end if;
  if not coalesce(v_u.super_admin, false)
     and (v_u.loja_id is distinct from r.loja_id or not ('cashier' = any(coalesce(v_u.ids_acesso, '{}'::text[])))) then
    raise exception 'forbidden';
  end if;
  if r.pedido_id is null then raise exception 'ifood_pedido_nao_aceito'; end if;
  if r.status = 'cancelado' then raise exception 'ifood_pedido_cancelado'; end if;

  select * into p from public.tab_pedidos where id = r.pedido_id for update;
  if not found then raise exception 'pedido_nao_encontrado'; end if;
  if p.status = 'cancelado' then raise exception 'pedido_cancelado_nao_pode_ser_pago'; end if;

  select coalesce(sum(round(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0), 2)), 0)
    into v_itens
    from jsonb_array_elements(case when jsonb_typeof(p.itens) = 'array' then p.itens else '[]'::jsonb end) e;
  v_desc  := least(greatest(0, r.desconto_loja), round(v_itens, 2));
  v_taxa  := greatest(0, coalesce(p.taxa_entrega, 0));
  v_total := round(v_itens - v_desc + v_taxa, 2);

  select * into c from public.loja_integracao_ifood where loja_id = r.loja_id;
  select f.nome into v_forma from public.tab_formas_pagamento f
   where f.id = case r.pagamento_tipo when 'dinheiro' then c.forma_dinheiro_id when 'cartao' then c.forma_cartao_id else c.forma_online_id end
     and (f.loja_id = r.loja_id or f.loja_id is null);
  v_comp := jsonb_build_object(
    'subtotal', round(v_itens, 2), 'taxaServico', 0, 'taxaEntrega', v_taxa, 'acrescimo', 0, 'descontoManual', v_desc,
    'descontoCupom', 0, 'total', v_total, 'motivoAjuste', case when v_desc > 0 then 'Desconto da loja no iFood' end,
    'taxaRemovida', false, 'pedidos', jsonb_build_array(p.id));

  -- Reenvio do mesmo clique: devolve o que já foi fechado.
  if p.status_pagamento = 'pago' then
    return jsonb_build_object('ok', true, 'repetido', true, 'pedidoId', p.id, 'total', v_total,
      'forma', coalesce(p.pagamento_forma, v_forma), 'composicao', v_comp);
  end if;

  if v_forma is null then raise exception 'ifood_forma_nao_configurada'; end if;
  if v_total <= 0 then raise exception 'venda_nao_pode_zerar'; end if;
  v_parc := jsonb_build_array(jsonb_build_object('forma', v_forma, 'valor', v_total));

  perform public.app_pedido_marcar_pago(p.id, v_forma, 'entregue');

  insert into public.tab_pagamentos (mesa, comandas, total, troco, detalhes, loja_id, composicao, usuario_id)
  values (p.mesa, array[p.comanda], v_total, 0, v_parc, r.loja_id, v_comp, v_u.id)
  returning id into v_pag;

  select id into v_caixa from public.tab_caixas where loja_id = r.loja_id and status = 'aberto' order by id limit 1;
  if v_caixa is not null then
    insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
    values (r.loja_id, v_caixa, 'venda', v_total, 'Venda ' || v_forma || ' · iFood ' || coalesce('#' || r.numero_ifood, ''), v_u.id);
  end if;

  update public.tab_ifood_pedido set pago_em = now(), atualizado_em = now() where id = r.id;
  return jsonb_build_object('ok', true, 'repetido', false, 'pedidoId', p.id, 'pagamentoId', v_pag,
    'total', v_total, 'forma', v_forma, 'composicao', v_comp);
end;
$$;
create function public.app_assert_business_write_allowed(a uuid, b text) returns void language sql as $$ select $$;
\i supabase/migrations/361_pedido_grava_pdv.sql
\i supabase/migrations/394_varios_caixas_abertos.sql
-- Segunda execução: tem de ser repetível.
\i supabase/migrations/394_varios_caixas_abertos.sql

-- Loja 5: dois PDVs, controle de caixa ligado.
insert into public.tab_lojas (id, nome) values (5, 'Loja 5');
insert into public.tab_usuarios values (50, 'Gestora 5', 'gestor@l5', true, false, 5, 'Gestor', '{admin,cashier}');
insert into public.tab_pdvs values (51, 5, 'P1', true), (52, 5, 'P2', false);
insert into public.tab_caixa_politica values (5, true);
insert into public.tab_caixas (id, loja_id, status, pdv_id) values (501, 5, 'aberto', 51);
insert into public.tab_caixas (id, loja_id, status, pdv_id) values (900, 2, 'aberto', null);
create function public.t_pdv(p text) returns text language sql as $$ select coalesce(pdv_id::text, 'nulo') from public.tab_pedidos where id = p $$;
create function public.t_no_caixa(c bigint, t text) returns numeric language sql as $$ select coalesce(sum(valor), 0) from public.tab_caixa_mov where caixa_id = c and tipo = t $$;
create function public.t_conta(p text, c bigint default null) returns text language sql as $$
  select format('select public.app_fechar_conta(array[%L], %L::jsonb, p_caixa_id => %L::bigint, p_taxa_removida => true)', p, '[{"forma":"Dinheiro","valor":30}]', c) $$;
create function public.t_est(p text, c bigint default null) returns text language sql as $$
  select format('select public.app_venda_estornar(%s, %L, %L::bigint)', public.t_venda(p), 'Cliente desistiu da compra no balcão', c) $$;
create function public.t_bloq(p text, c bigint default null) returns text language sql as $$
  select coalesce(public.app_venda_estorno_previa(public.t_venda(p), c) -> 'bloqueios' -> 0 ->> 'codigo', 'livre') $$;
set t.email = 'gestor@l5';

-- Um caixa só: tudo como antes, inclusive a chamada do app antigo (sem informar o caixa).
select public.t_pedido('Z394-A1', jsonb_build_array(public.t_item(1, 'X', 30, 1)), 5);
select public.t_vale('um caixa: pedido nasce com o PDV dele', public.t_pdv('Z394-A1') = '51');
select public.t_espera('um caixa: recebe', 'ok', public.t_conta('Z394-A1', 501));
select public.t_vale('um caixa: prévia antiga aponta o único aberto', (public.app_venda_estorno_previa(public.t_venda('Z394-A1')) ->> 'caixaId') = '501');
select public.t_espera('um caixa: estorno antigo', 'ok', format('select public.app_venda_estornar(p_venda_id => %s, p_motivo => %L)', public.t_venda('Z394-A1'), 'Cliente desistiu da compra no balcão'));
select public.t_vale('um caixa: saiu dele', public.t_no_caixa(501, 'estorno') = 30);

-- Dois caixas abertos.
insert into public.tab_caixas (id, loja_id, status, pdv_id) values (502, 5, 'aberto', 52);
select public.t_pedido('Z394-B1', jsonb_build_array(public.t_item(1, 'X', 30, 1)), 5);
select public.t_vale('dois caixas: pedido não ganha PDV por palpite', public.t_pdv('Z394-B1') = 'nulo');
select public.t_espera('dois caixas: receber sem dizer o caixa', 'escolha_o_caixa', public.t_conta('Z394-B1'));
select public.t_vale('a recusa não gravou nada', (select status_pagamento from public.tab_pedidos where id = 'Z394-B1') = 'aberto');
select public.t_espera('receber em caixa de outra loja', 'caixa_invalido', public.t_conta('Z394-B1', 900));
select public.t_espera('recebe no caixa 501', 'ok', public.t_conta('Z394-B1', 501));
select public.t_vale('pedido guarda o PDV que recebeu', public.t_pdv('Z394-B1') = '51' and public.t_no_caixa(501, 'venda') = 60 and public.t_no_caixa(502, 'venda') = 0);

select public.t_vale('prévia pede para escolher', public.t_bloq('Z394-B1') = 'escolha_o_caixa_do_estorno');
select public.t_espera('estorno sem escolher', 'escolha_o_caixa_do_estorno', public.t_est('Z394-B1'));
select public.t_vale('prévia com caixa de outra loja', public.t_bloq('Z394-B1', 900) = 'caixa_do_estorno_invalido');
select public.t_espera('estorno em caixa de outra loja', 'caixa_do_estorno_invalido', public.t_est('Z394-B1', 900));
select public.t_vale('prévia com o caixa escolhido', public.t_bloq('Z394-B1', 502) = 'livre');
select public.t_espera('estorno sai do caixa escolhido, não do que vendeu', 'ok', public.t_est('Z394-B1', 502));
select public.t_vale('dinheiro saiu do 502', public.t_no_caixa(502, 'estorno') = 30 and public.t_no_caixa(501, 'estorno') = 30);

-- iFood.
insert into public.tab_formas_pagamento (loja_id, nome) values (5, 'iFood online');
insert into public.loja_integracao_ifood select 5, null, null, id from public.tab_formas_pagamento where loja_id = 5;
select public.t_pedido('Z394-I1', jsonb_build_array(public.t_item(1, 'X', 45, 1)), 5);
insert into public.tab_ifood_pedido (id, loja_id, pedido_id, status, pagamento_tipo, numero_ifood) values (1, 5, 'Z394-I1', 'confirmado', 'online', '77');
select public.t_espera('iFood sem dizer o caixa', 'escolha_o_caixa', 'select public.app_ifood_baixar(1)');
select public.t_espera('iFood em caixa de outra loja', 'caixa_invalido', 'select public.app_ifood_baixar(1, 900)');
select public.t_vale('iFood segue em aberto', (select status_pagamento from public.tab_pedidos where id = 'Z394-I1') = 'aberto');
select public.t_espera('iFood no caixa 502', 'ok', 'select public.app_ifood_baixar(1, 502)');
select public.t_vale('iFood entrou no 502 e guardou o PDV', public.t_no_caixa(502, 'venda') = 45 and public.t_pdv('Z394-I1') = '52');
select public.t_vale('iFood: repetir não lança de novo', (public.app_ifood_baixar(1, 501) ->> 'repetido') = 'true' and public.t_no_caixa(501, 'venda') = 60);

-- Fechou um: volta a valer o único aberto. Fechou todos: estorno em dinheiro pede para abrir.
update public.tab_caixas set status = 'fechado' where id = 501;
select public.t_pedido('Z394-C1', jsonb_build_array(public.t_item(1, 'X', 30, 1)), 5);
select public.t_vale('sobrou um: PDV dele', public.t_pdv('Z394-C1') = '52');
select public.t_espera('receber em caixa fechado', 'caixa_invalido', public.t_conta('Z394-C1', 501));
select public.t_espera('recebe no 502', 'ok', public.t_conta('Z394-C1', 502));
select public.t_vale('estorno em caixa fechado', public.t_bloq('Z394-C1', 501) = 'caixa_do_estorno_invalido');
update public.tab_caixas set status = 'fechado' where id = 502;
select public.t_vale('sem caixa aberto', public.t_bloq('Z394-C1') = 'abra_o_caixa_para_estornar');

-- Loja sem controle de caixa: PDV padrão, sem exigir caixa.
update public.tab_caixa_politica set controla = false where loja_id = 5;
select public.t_pedido('Z394-D1', jsonb_build_array(public.t_item(1, 'X', 30, 1)), 5);
select public.t_espera('sem controle: recebe sem caixa', 'ok', public.t_conta('Z394-D1'));
select public.t_vale('sem controle: PDV padrão', public.t_pdv('Z394-D1') = '51');

select public.t_vale('visitante e ajudante fechados', not has_function_privilege('anon', 'public.app_venda_estornar(bigint,text,bigint)', 'execute')
  and not has_function_privilege('anon', 'public.app_ifood_baixar(bigint,bigint)', 'execute')
  and not has_function_privilege('authenticated', 'public.app_pp_caixa_unico_aberto(bigint)', 'execute'));
select public.t_espera('ok final', 'ok', 'select 1');
