-- ════════════════════════════════════════════════════════════
--  381 — Total da conta: cada item é fechado no centavo antes de somar.
--
--  Antes: o caixa arredondava por item e o banco só a soma. Duas pesagens de
--  0,642 kg a R$ 79,90 davam 102,60 na tela e 102,59 no banco, e o Pix ou
--  cartão de 102,60 era recusado (troco_acima_do_permitido).
--
--  Agora vale round(preço × quantidade, 2) por item nas funções que cobram:
--    * app_fechar_conta: total da conta e divisão dos pontos entre clientes;
--    * app_conta_receber_parcial: saldo do pagamento parcial;
--    * app_pp_pedido_taxa_entrega: conferência do "troco para";
--    * app_ifood_baixar: baixa do pedido do iFood (só onde a 345 existe);
--    * app_pedido_valor_total: valor do pedido no pagamento online.
--  tab_venda_item já arredonda por item. pub_criar_pedido_v2 só grava preço
--  com 2 casas e quantidade inteira: o total dela não muda.
--
--  Só a expressão da soma é trocada, a partir da definição que está no banco
--  (dono, permissões, security definer e search_path ficam como estão).
--  Vendas já fechadas não são recalculadas. Requer 118, 291, 324 e 363.
--  Pode rodar mais de uma vez.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- do $rb$
-- declare
--   v_antigo constant text := $t$sum(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0))$t$;
--   v_novo constant text := $t$sum(round(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0), 2))$t$;
--   f record;
-- begin
--   for f in select p.oid from pg_proc p
--             where p.pronamespace = 'public'::regnamespace
--               and p.proname in ('app_fechar_conta', 'app_conta_receber_parcial', 'app_pp_pedido_taxa_entrega', 'app_ifood_baixar')
--               and position(v_novo in p.prosrc) > 0
--   loop
--     execute replace(pg_get_functiondef(f.oid), v_novo, v_antigo);
--   end loop;
--   execute replace(pg_get_functiondef('public.app_pedido_valor_total(jsonb)'::regprocedure), 'v_total + round(v_preco * v_qtd, 2);', 'v_total + v_preco * v_qtd;');
-- end
-- $rb$;
-- notify pgrst, 'reload schema';

do $mig$
declare
  v_antigo constant text := $t$sum(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0))$t$;
  v_novo   constant text := $t$sum(round(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0), 2))$t$;
  v_valor  regprocedure := to_regprocedure('public.app_pedido_valor_total(jsonb)');
  v_nome   text;
  f record;
begin
  for f in
    select p.oid from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('app_fechar_conta', 'app_conta_receber_parcial', 'app_pp_pedido_taxa_entrega', 'app_ifood_baixar')
       and position(v_antigo in p.prosrc) > 0
  loop
    execute replace(pg_get_functiondef(f.oid), v_antigo, v_novo);
  end loop;

  if v_valor is not null then
    execute replace(pg_get_functiondef(v_valor), 'v_total + v_preco * v_qtd;', 'v_total + round(v_preco * v_qtd, 2);');
  end if;

  -- Falta alguma função obrigatória ou sobrou a soma antiga: nada é alterado.
  foreach v_nome in array array['app_fechar_conta', 'app_conta_receber_parcial', 'app_pp_pedido_taxa_entrega'] loop
    if not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                     and p.proname = v_nome and position(v_novo in p.prosrc) > 0) then
      raise exception '381: % não está na versão esperada; nada foi alterado', v_nome;
    end if;
  end loop;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and position(v_antigo in p.prosrc) > 0) then
    raise exception '381: ainda há função somando itens sem arredondar; nada foi alterado';
  end if;
  if v_valor is null or public.app_pedido_valor_total('[{"price":79.9,"quantity":0.642},{"price":79.9,"quantity":0.642}]'::jsonb) <> 102.60 then
    raise exception '381: app_pedido_valor_total não está na versão esperada; nada foi alterado';
  end if;
end
$mig$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: 102.60 e a lista das funções trocadas
-- (app_ifood_baixar aparece só onde os pedidos do iFood existem).
select public.app_pedido_valor_total('[{"price":79.9,"quantity":0.642},{"price":79.9,"quantity":0.642}]'::jsonb) as duas_pesagens,
       (select string_agg(p.proname, ', ' order by p.proname) from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and position($t$sum(round(coalesce(public.app_pp_numero(e -> 'price')$t$ in p.prosrc) > 0) as funcoes;
