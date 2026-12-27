-- Teste da 395 e da 396 em Postgres local descartável (nunca em HML/PROD), com TODAS as migrations aplicadas em ordem.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/recebimentos-395-396-integration.sql   (nada fica gravado: termina em rollback)
begin;
create function pg_temp.vale(o_que text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALHOU: %', o_que; end if; raise notice 'ok - %', o_que; end $$;
create function pg_temp.erro(cmd text) returns text language plpgsql as $$
begin execute cmd; return 'ok'; exception when others then return sqlerrm; end $$;
create function pg_temp.entra(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000aa', 'email', p_email, 'role', 'authenticated', 'loja_id', l, 'app_loja_id', l)::text, true)
    from (select loja_id l from public.tab_usuarios where email = p_email) x $$;

insert into public.tab_lojas (id, nome, prefixo, exigir_pin_supervisor, config_caixa) overriding system value values
  (9501, 'Com caixa', 'T95', true, '{"desconto":{"percentualMax":10},"acrescimo":{"percentualMax":5}}'), (9502, 'Sem caixa', 'T96', true, '{}'),
  (9503, 'Indefinida', 'T97', false, '{"desconto":{"percentualMax":10}}');
insert into public.tab_usuarios (nome, email, perfil, loja_id, ids_acesso) values
  ('Caixa Um', 'caixa1@t.com', 'Operador', 9501, '{cashier}'), ('Gestora', 'gestora@t.com', 'Admin', 9501, '{admin,cashier}'),
  ('Caixa Dois', 'caixa2@t.com', 'Operador', 9502, '{cashier}'), ('Gestor Dois', 'gestor2@t.com', 'Admin', 9502, '{admin,cashier}'),
  ('Caixa Três', 'caixa3@t.com', 'Operador', 9503, '{cashier}');
update public.tab_usuarios set pin_supervisor_hash = extensions.crypt('4321', extensions.gen_salt('bf', 4)) where email in ('gestora@t.com', 'gestor2@t.com');
insert into public.tab_pdvs (loja_id, numero, codigo, nome, padrao) values (9502, 1, 'P1', 'Balcão', true);
insert into public.tab_caixa_politica (loja_id, controla) values (9502, false);
insert into public.tab_caixas (id, loja_id, status) overriding system value values (95011, 9501, 'aberto');
insert into public.tab_produtos (id, loja_id, nome, preco, categoria, ativo) overriding system value values (95901, 9501, 'Item', 1, 'X', true), (95902, 9502, 'Item', 1, 'X', true), (95903, 9503, 'Item', 1, 'X', true);
create function pg_temp.pedido(p_id text, p_loja bigint, p_preco numeric) returns void language sql as $$
  insert into public.tab_pedidos (id, loja_id, mesa, comanda, itens, status, status_pagamento)
  values (p_id, p_loja, 'Mesa 1', p_id, jsonb_build_array(jsonb_build_object('productId', p_loja + 86400, 'name', 'Item', 'price', 1, 'quantity', p_preco)), 'entregue', 'aberto') $$;
create function pg_temp.fecha(p_id text, p_valor numeric, p_desc numeric, p_caixa bigint, p_acr numeric default 0) returns jsonb language sql as $$
  select public.app_fechar_conta(array[p_id], jsonb_build_array(jsonb_build_object('forma', 'Dinheiro', 'valor', p_valor)), p_desc, p_acr, true, 'cliente antigo', null, 'interno', false, p_caixa, true) $$;

-- ── 395 ──
select pg_temp.entra('caixa1@t.com');
select pg_temp.pedido('T1', 9501, 100), pg_temp.pedido('T2', 9501, 100), pg_temp.pedido('T3', 9501, 100);
create function pg_temp.pede(p_ids text[], p_valor numeric, p_pin text, p_tipo text default 'desconto', p_motivo text default 'cliente antigo') returns jsonb language sql as $$
  select public.app_ajuste_autorizar(p_ids, p_tipo, p_valor, p_motivo, p_pin) $$;
create function pg_temp.fechar_sql(p_id text, p_valor numeric, p_desc numeric, p_caixa bigint, p_acr numeric default 0) returns text language sql as $$
  select format('select pg_temp.fecha(%L, %s, %s, %L::bigint, %s)', p_id, p_valor, p_desc, p_caixa, p_acr) $$;

select pg_temp.vale('sem autorização, acima do limite continua recusado', pg_temp.erro(pg_temp.fechar_sql('T1', 70, 30, 95011)) = 'desconto_acima_do_limite');
select pg_temp.vale('PIN errado não autoriza', pg_temp.pede('{T1}', 30, '9999') @> '{"ok": false, "code": "INVALID_PIN"}');
select pg_temp.vale('PIN errado foi contado', (select count(*) from public.tab_pin_tentativas where loja_id = 9501) = 1);
select pg_temp.vale('sem motivo não autoriza', pg_temp.erro($$select pg_temp.pede('{T1}', 30, '4321', 'desconto', ' ')$$) = 'motivo_do_ajuste_obrigatorio');
select pg_temp.vale('PIN certo autoriza', pg_temp.pede('{T1}', 30, '4321') @> '{"ok": true, "autorizadoPor": "Gestora"}');
select pg_temp.vale('mais que o autorizado é recusado', pg_temp.erro(pg_temp.fechar_sql('T1', 60, 40, 95011)) = 'desconto_acima_do_limite');
select pg_temp.vale('a autorização é só daquela conta', pg_temp.erro(pg_temp.fechar_sql('T2', 70, 30, 95011)) = 'desconto_acima_do_limite');
select pg_temp.vale('autorização de desconto não vale para acréscimo', pg_temp.erro(pg_temp.fechar_sql('T1', 130, 0, 95011, 30)) = 'acrescimo_acima_do_limite');
select pg_temp.vale('venda recusada por outro motivo não gasta a autorização', pg_temp.erro(pg_temp.fechar_sql('T1', 10, 30, 95011)) = 'valor_recebido_insuficiente'
  and (select usado_em is null from public.tab_ajuste_autorizado where pedido_ids = '{T1}'));
select pg_temp.vale('venda recusada não gastou referência', not exists (select 1 from public.tab_recebimento_numero where loja_id = 9501));
select pg_temp.vale('com autorização fecha', (pg_temp.fecha('T1', 70, 30, 95011) ->> 'referencia') = 'REC-000001');
select pg_temp.vale('autorização ligada ao pagamento', (select a.usado_em is not null and a.solicitado_por_nome = 'Caixa Um' and a.autorizado_por_nome = 'Gestora' and g.referencia = 'REC-000001'
  from public.tab_ajuste_autorizado a join public.tab_pagamentos g on g.id = a.pagamento_id where a.pedido_ids = '{T1}'));
select pg_temp.vale('dentro do limite não precisa de autorização', (pg_temp.fecha('T2', 90, 10, 95011) ->> 'referencia') = 'REC-000002');
select pg_temp.pede('{T3}', 30, '4321');
update public.tab_ajuste_autorizado set valido_ate = now() - interval '1 minute' where pedido_ids = '{T3}';
select pg_temp.vale('autorização vencida não vale', pg_temp.erro(pg_temp.fechar_sql('T3', 70, 30, 95011)) = 'desconto_acima_do_limite');
select pg_temp.pede('{T3}', 30, '4321', 'acrescimo');
select pg_temp.vale('acréscimo autorizado fecha', (pg_temp.fecha('T3', 130, 0, 95011, 30) ->> 'referencia') = 'REC-000003');
select pg_temp.entra('caixa2@t.com');
select pg_temp.vale('outra empresa não autoriza', pg_temp.erro($$select pg_temp.pede('{T3}', 30, '4321')$$) = 'forbidden');

-- ── 396: loja sem controle de caixa ──
create function pg_temp.parcial(p_chave text, p_id text, p_valor numeric, p_caixa bigint default null) returns jsonb language sql as $$
  select public.app_conta_receber_parcial(p_chave, array[p_id], 'Dinheiro', p_valor, '[]', 'João', p_caixa) $$;
select pg_temp.pedido('S1', 9502, 100), pg_temp.pedido('S2', 9502, 50);
select pg_temp.vale('sem controle: recebe parcial sem caixa', (pg_temp.parcial('k1', 'S1', 40) ->> 'referencia') = 'REC-000001');
select pg_temp.vale('clique repetido devolve a mesma referência', (pg_temp.parcial('k1', 'S1', 40) ->> 'referencia') = 'REC-000001');
select pg_temp.vale('segundo parcial, número seguinte', (pg_temp.parcial('k2', 'S1', 10) ->> 'referencia') = 'REC-000002');
select pg_temp.vale('acima do saldo continua recusado', pg_temp.erro($$select pg_temp.parcial('k3', 'S1', 500)$$) = 'parcial_acima_do_saldo');
select pg_temp.vale('caixa de outra empresa é recusado', pg_temp.erro($$select pg_temp.parcial('k4', 'S1', 5, 95011)$$) = 'caixa_invalido');
select pg_temp.vale('estorno do parcial sem caixa', public.app_conta_estornar_parcial((select id from public.tab_conta_parciais where chave = 'k2'), '4321', null) @> '{"ok": true}');
select pg_temp.vale('estorno guarda quem autorizou e a referência', (select estornado_por = 'Gestor Dois' and referencia = 'REC-000002' from public.tab_conta_parciais where chave = 'k2'));
select pg_temp.vale('fecha juntando o parcial', (public.app_conta_fechar_com_parciais(array[(select id from public.tab_conta_parciais where chave = 'k1')], '{S1}',
  '[{"forma": "PIX", "valor": 60}]', 0, 0, true) ->> 'referencia') = 'REC-000003');
select pg_temp.vale('parcial aponta para o pagamento final', (select g.referencia = 'REC-000003' and g.total = 100 and g.caixa_id is null
  from public.tab_conta_parciais c join public.tab_pagamentos g on g.id = c.pagamento_id where c.chave = 'k1'));
select pg_temp.vale('nada foi lançado em caixa', not exists (select 1 from public.tab_caixa_mov where loja_id = 9502));
select pg_temp.vale('numeração por loja, sem buraco', (select array_agg(r order by r) from (select referencia r from public.tab_pagamentos where loja_id = 9502
  union all select referencia from public.tab_conta_parciais where loja_id = 9502) x) = '{REC-000001,REC-000002,REC-000003}');

-- Loja que controla, ou que não definiu, continua exigindo caixa.
select pg_temp.entra('caixa1@t.com');
select pg_temp.pedido('T4', 9501, 100);
select pg_temp.vale('com controle: parcial sem caixa recusado', pg_temp.erro($$select pg_temp.parcial('k5', 'T4', 10)$$) = 'caixa_invalido');
select pg_temp.vale('com caixa: parcial e venda seguem', (pg_temp.parcial('k5', 'T4', 10, 95011) ->> 'referencia') = 'REC-000004');
select pg_temp.vale('pagamento guarda o caixa', (select bool_and(caixa_id = 95011) from public.tab_pagamentos where loja_id = 9501));
select pg_temp.entra('caixa3@t.com');
select pg_temp.pedido('U1', 9503, 100), pg_temp.pedido('U2', 9503, 100);
select pg_temp.vale('não definiu: parcial sem caixa recusado', pg_temp.erro($$select pg_temp.parcial('k6', 'U1', 10)$$) = 'caixa_invalido');
select pg_temp.vale('PIN desligado: registra no nome de quem está logado', pg_temp.pede('{U2}', 30, null) @> '{"ok": true, "autorizadoPor": "Caixa Três"}');

-- Consulta e proteção
select pg_temp.vale('referência não muda', pg_temp.erro($$update public.tab_pagamentos set referencia = 'REC-999999' where loja_id = 9501$$) = 'referencia_imutavel');
insert into public.tab_pagamentos (loja_id, comandas, total, referencia) values (9502, '{X}', 1, 'REC-777777');
select pg_temp.vale('referência enviada por fora é ignorada', (select referencia from public.tab_pagamentos where loja_id = 9502 and total = 1) = 'REC-000004');
select pg_temp.entra('gestora@t.com');
select pg_temp.vale('histórico acha pela referência', (public.app_vendas_historico(9501, null, null, 'REC-000001') ->> 'total') = '1');
select pg_temp.vale('detalhe mostra referência e autorização', (select d #>> '{recebimento,referencia}' = 'REC-000001' and d #>> '{autorizacoes,0,por}' = 'Gestora' and d #>> '{autorizacoes,0,pediu}' = 'Caixa Um'
  from (select public.app_venda_detalhe(v.id) d from public.tab_venda v where v.pedidos_ids = '{T1}') x));
select pg_temp.entra('gestor2@t.com');
select pg_temp.vale('histórico acha a venda pela referência do parcial', (public.app_vendas_historico(9502, null, null, 'REC-000001') ->> 'total') = '1');
select pg_temp.vale('visitante fechado', not has_function_privilege('anon', 'public.app_ajuste_autorizar(text[],text,numeric,text,text)', 'execute')
  and not has_table_privilege('authenticated', 'public.tab_ajuste_autorizado', 'select') and not has_table_privilege('authenticated', 'public.tab_recebimento_numero', 'select'));
rollback;
