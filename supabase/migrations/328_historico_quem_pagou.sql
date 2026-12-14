-- Migration 328 — Histórico de vendas mostra quem pagou (conta dividida e pagamento parcial).
--
--  Só troca a consulta app_venda_detalhe (a mesma da 226) para devolver também "pagamentos":
--  forma, valor, nome de quem pagou e produtos. Não altera dados nem o fechamento da conta.
--  Precisa da 226. A 324 é opcional. Pode rodar de novo sem efeito colateral.
--  O rollback volta a consulta para a versão da 226.

-- Rollback:
-- create or replace function public.app_venda_detalhe(p_venda_id bigint)
-- returns jsonb language plpgsql stable security definer set search_path = public as $$
-- declare v public.tab_venda%rowtype;
-- begin
--   select * into v from public.tab_venda x where x.id = p_venda_id;
--   if not found or not public.app_pp_gestor_da_loja(v.loja_id) then raise exception 'venda_nao_encontrada'; end if;
--   return jsonb_build_object(
--     'venda', to_jsonb(v),
--     'itens', coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from public.tab_venda_item i
--                         where i.loja_id = v.loja_id and i.venda_id = v.id), '[]'::jsonb),
--     'notas', public.app_pp_notas_dos_pedidos(v.loja_id, v.pedidos_ids),
--     'pontos', coalesce((select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'pontos', t.pontos, 'descricao', t.descricao, 'quando', t.criado_em) order by t.id)
--                           from public.tab_fidelidade_transacoes t where t.pagamento_id = v.pagamento_id and t.loja_id = v.loja_id), '[]'::jsonb),
--     'estoque', coalesce((select jsonb_agg(jsonb_build_object('produto', m.produto_nome, 'tipo', m.tipo, 'quantidade', m.quantidade,
--                           'antes', m.estoque_antes, 'depois', m.estoque_depois, 'quando', m.criado_em) order by m.id)
--                           from public.tab_estoque_mov m where m.pagamento_id = v.pagamento_id and m.loja_id = v.loja_id), '[]'::jsonb),
--     'estorno', (select jsonb_build_object('quando', e.criado_em, 'motivo', e.motivo, 'por', e.usuario_nome, 'valor', e.valor, 'resumo', e.resumo)
--                   from public.tab_venda_estorno e where e.venda_id = v.id and e.loja_id = v.loja_id));
-- end;
-- $$;

create or replace function public.app_venda_detalhe(p_venda_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v       public.tab_venda%rowtype;
  v_pags  jsonb := '[]'::jsonb;
  v_parc  jsonb := '[]'::jsonb;
begin
  select * into v from public.tab_venda x where x.id = p_venda_id;
  -- Venda de outra empresa responde como inexistente.
  if not found or not public.app_pp_gestor_da_loja(v.loja_id) then raise exception 'venda_nao_encontrada'; end if;
  select coalesce(case when jsonb_typeof(g.detalhes) = 'array' then g.detalhes end, '[]'::jsonb) into v_pags
    from public.tab_pagamentos g where g.id = v.pagamento_id and g.loja_id = v.loja_id;
  -- Venda fechada com pagamento parcial (324): o nome e os produtos ficaram no parcial. Os parciais são as
  -- primeiras parcelas do pagamento, na ordem do id (ver app_conta_fechar_com_parciais).
  if to_regclass('public.tab_conta_parciais') is not null then
    select coalesce(jsonb_agg(jsonb_build_object('forma', c.forma, 'valor', c.valor, 'pagador', c.pagador,
                                                 'itens', c.itens, 'criadoEm', c.criado_em) order by c.id), '[]'::jsonb)
      into v_parc
      from public.tab_conta_parciais c
     where c.loja_id = v.loja_id and c.pagamento_id = v.pagamento_id and c.estornado_em is null;
    if jsonb_array_length(v_parc) > 0 then
      v_pags := v_parc || coalesce((select jsonb_agg(x.e order by x.n)
                                      from jsonb_array_elements(coalesce(v_pags, '[]'::jsonb)) with ordinality x(e, n)
                                     where x.n > jsonb_array_length(v_parc)), '[]'::jsonb);
    end if;
  end if;
  return jsonb_build_object(
    'pagamentos', coalesce(v_pags, '[]'::jsonb),
    'venda', to_jsonb(v),
    'itens', coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from public.tab_venda_item i
                        where i.loja_id = v.loja_id and i.venda_id = v.id), '[]'::jsonb),
    'notas', public.app_pp_notas_dos_pedidos(v.loja_id, v.pedidos_ids),
    'pontos', coalesce((select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'pontos', t.pontos, 'descricao', t.descricao, 'quando', t.criado_em) order by t.id)
                          from public.tab_fidelidade_transacoes t where t.pagamento_id = v.pagamento_id and t.loja_id = v.loja_id), '[]'::jsonb),
    'estoque', coalesce((select jsonb_agg(jsonb_build_object('produto', m.produto_nome, 'tipo', m.tipo, 'quantidade', m.quantidade,
                          'antes', m.estoque_antes, 'depois', m.estoque_depois, 'quando', m.criado_em) order by m.id)
                          from public.tab_estoque_mov m where m.pagamento_id = v.pagamento_id and m.loja_id = v.loja_id), '[]'::jsonb),
    'estorno', (select jsonb_build_object('quando', e.criado_em, 'motivo', e.motivo, 'por', e.usuario_nome, 'valor', e.valor, 'resumo', e.resumo)
                  from public.tab_venda_estorno e where e.venda_id = v.id and e.loja_id = v.loja_id));
end;
$$;
