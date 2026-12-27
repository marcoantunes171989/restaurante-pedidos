-- Teste da 404 em Postgres local descartável (nunca em HML/PROD), com TODAS as migrations aplicadas em ordem.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/auditoria-404-integration.sql   (nada fica gravado: termina em rollback)
begin;
create function pg_temp.vale(o_que text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALHOU: %', o_que; end if; raise notice 'ok - %', o_que; end $$;
create function pg_temp.erro(cmd text) returns text language plpgsql as $$
begin execute cmd; return 'ok'; exception when others then return sqlerrm; end $$;
create function pg_temp.entra(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000aa', 'email', p_email, 'role', 'authenticated', 'loja_id', l, 'app_loja_id', l)::text, true)
    from (select loja_id l from public.tab_usuarios where email = p_email) x $$;

insert into public.tab_lojas (id, nome, prefixo, exigir_pin_supervisor, config_caixa) overriding system value values
  (9601, 'Auditada', 'T61', false, '{"desconto":{"percentualMax":10}}'), (9602, 'Outra', 'T62', false, '{}');
insert into public.tab_usuarios (id, nome, email, perfil, loja_id, ids_acesso) overriding system value values
  (96011, 'Caixa Ana', 'ana@a.com', 'Operador', 9601, '{cashier}'), (96012, 'Tesouraria Bia', 'bia@a.com', 'Financeiro', 9601, '{admin}'),
  (96013, 'Financeiro Caio', 'caio@a.com', 'Financeiro', 9601, '{admin}'), (96014, 'Gestora Duda', 'duda@a.com', 'Gestor', 9601, '{admin,cashier}'),
  (96021, 'Outro Gestor', 'eva@b.com', 'Gestor', 9602, '{admin,cashier}');
insert into public.tab_pdvs (id, loja_id, numero, codigo, nome, padrao) overriding system value values (9611, 9601, 1, 'P1', 'Balcão', true), (9612, 9601, 2, 'P2', 'Salão', false);
insert into public.tab_caixas (id, loja_id, status, pdv_id) overriding system value values (96101, 9601, 'aberto', 9611), (96102, 9601, 'aberto', 9612);
insert into public.tab_produtos (id, loja_id, nome, preco, categoria, ativo) overriding system value values (96901, 9601, 'Item', 1, 'X', true);
create function pg_temp.pedido(p_id text, p_preco numeric) returns void language sql as $$
  insert into public.tab_pedidos (id, loja_id, mesa, comanda, itens, status, status_pagamento)
  values (p_id, 9601, 'Mesa ' || p_id, p_id, jsonb_build_array(jsonb_build_object('productId', 96901, 'name', 'Item', 'price', 1, 'quantity', p_preco)), 'entregue', 'aberto') $$;
create function pg_temp.fecha(p_id text, p_valor numeric, p_desc numeric, p_caixa bigint) returns text language sql as $$
  select public.app_fechar_conta(array[p_id], jsonb_build_array(jsonb_build_object('forma', 'Dinheiro', 'valor', p_valor)), p_desc, 0, true, 'cliente antigo', null, 'interno', false, p_caixa, true) ->> 'referencia' $$;
create function pg_temp.lista(p_filtro text default null, p_busca text default null, p_caixa bigint default null) returns jsonb language sql as $$
  select public.app_auditoria_recebimentos(9601, now() - interval '1 day', now() + interval '1 day', p_busca, p_caixa, p_filtro) $$;
create function pg_temp.refs(j jsonb) returns text language sql as $$ select string_agg(x ->> 'referencia', ',' order by x ->> 'referencia') from jsonb_array_elements(j -> 'linhas') x $$;
create function pg_temp.sit(p_ref text) returns text language sql as $$ select public.app_auditoria_recebimento(9601, p_ref) ->> 'situacao' $$;
create function pg_temp.tesouraria(p_caixa bigint, p_por bigint, p_quando timestamptz default clock_timestamp()) returns void language sql as $$
  update public.tab_caixas set tesouraria_status = 'conferido', tesouraria_conferido_por = p_por, tesouraria_conferido_em = p_quando where id = p_caixa $$;

-- Vendas: 1 normal no P2, 2 com desconto autorizado no P2, 3 parcial e 4 fechamento da mesma conta no P1, 5 estornada no P2, 6 normal no P2
select pg_temp.entra('ana@a.com');
select pg_temp.pedido('A', 50), pg_temp.pedido('B', 100), pg_temp.pedido('C', 80), pg_temp.pedido('D', 30), pg_temp.pedido('E', 20), pg_temp.pedido('F', 40);
select pg_temp.vale('venda 1', pg_temp.fecha('A', 50, 0, 96102) = 'REC-000001');
select public.app_ajuste_autorizar('{B}', 'desconto', 30, 'cliente antigo', null);
select pg_temp.vale('venda 2', pg_temp.fecha('B', 70, 30, 96102) = 'REC-000002');
select pg_temp.vale('parcial 3', public.app_conta_receber_parcial('ka', '{C}', 'PIX', 30, '[]', 'João', 96101) ->> 'referencia' = 'REC-000003');
select pg_temp.vale('fechamento 4', public.app_conta_fechar_com_parciais(array[(select id from public.tab_conta_parciais where chave = 'ka' and loja_id = 9601)], '{C}', '[{"forma": "Dinheiro", "valor": 50}]', 0, 0, true, null, null, 'interno', false, 96101) ->> 'referencia' = 'REC-000004');
select pg_temp.vale('venda 5', pg_temp.fecha('D', 30, 0, 96102) = 'REC-000005');
select pg_temp.vale('venda 6', pg_temp.fecha('E', 20, 0, 96102) = 'REC-000006');
select pg_temp.vale('quem só opera o caixa não vê a auditoria', pg_temp.erro('select pg_temp.lista()') = 'forbidden');
select pg_temp.entra('duda@a.com');
select public.app_venda_estornar((select id from public.tab_venda where pedidos_ids = '{D}'), 'cliente desistiu da compra toda', 96102);

select pg_temp.entra('caio@a.com');
select pg_temp.vale('caixa aberto: todos aguardam', (pg_temp.lista() #>> '{filtros,aguarda}')::int = 6);
select pg_temp.vale('parcial e fechamento não somam duas vezes', (pg_temp.lista() #>> '{resumo,recebido}')::numeric = 50 + 70 + 80 + 20 and (pg_temp.lista() #>> '{resumo,estornado}')::numeric = 30);
select pg_temp.vale('fechamento mostra só o que entrou nele', (select x ->> 'valor' = '50.00' and x -> 'formas' = '[{"forma": "Dinheiro", "valor": 50}]' and x -> 'parciais' = '["REC-000003"]'
  from jsonb_array_elements(pg_temp.lista() -> 'linhas') x where x ->> 'referencia' = 'REC-000004'));
select pg_temp.vale('antes da tesouraria não valida', pg_temp.erro($$select public.app_auditoria_validar(9601, '{REC-000001}')$$) = 'auditoria_aguarda_tesouraria');
update public.tab_caixas set status = 'fechado', fechado_em = now() where id in (96101, 96102);
select pg_temp.vale('fechado sem tesouraria continua aguardando', pg_temp.erro($$select public.app_auditoria_validar(9601, '{REC-000001}')$$) = 'auditoria_aguarda_tesouraria');
select pg_temp.tesouraria(96102, 96012);
select pg_temp.vale('tesouraria libera só o caixa dela', pg_temp.refs(pg_temp.lista('validar')) = 'REC-000001,REC-000002,REC-000005,REC-000006' and pg_temp.refs(pg_temp.lista('aguarda')) = 'REC-000003,REC-000004');
select pg_temp.vale('sem pendência do caixa: 1 e 6', (select k -> 'juntos' = '["REC-000001", "REC-000006"]' and k ->> 'validar' = '4' and k ->> 'nome' = 'PDV 2 · Salão' and k ->> 'conferidoPor' = 'Tesouraria Bia'
  from jsonb_array_elements(pg_temp.lista() -> 'caixas') k where k ->> 'id' = '96102'));

-- Quem recebeu ou conferiu não valida
select pg_temp.entra('bia@a.com');
select pg_temp.vale('quem conferiu a tesouraria não valida', pg_temp.erro($$select public.app_auditoria_validar(9601, '{REC-000001}')$$) = 'auditoria_propria');
select pg_temp.vale('no lote, os próprios são pulados', public.app_auditoria_validar(9601, '{REC-000001,REC-000006}') = '{"pulados": 2, "validados": 0}');
select pg_temp.vale('só a gestão muda o parâmetro', pg_temp.erro('select public.app_auditoria_mesma_pessoa(9601, true)') = 'auditoria_so_gestao');
select pg_temp.entra('duda@a.com');
select pg_temp.vale('gestão libera a mesma pessoa', public.app_auditoria_mesma_pessoa(9601, true) @> '{"permitir": true}');
select pg_temp.vale('mudança do parâmetro fica na auditoria', exists (select 1 from public.tab_auditoria where loja_id = 9601 and acao = 'auditoria_mesma_pessoa' and usuario_nome = 'Gestora Duda'));
select pg_temp.entra('bia@a.com');
select pg_temp.vale('com o parâmetro, a mesma pessoa valida', public.app_auditoria_validar(9601, '{REC-000006}') ->> 'validados' = '1');
select pg_temp.entra('duda@a.com');
select public.app_auditoria_mesma_pessoa(9601, false);
select pg_temp.vale('desligar não apaga o que já foi validado', pg_temp.sit('REC-000006') = 'validado');

-- Alertas pedem observação
select pg_temp.entra('caio@a.com');
select pg_temp.vale('alerta sem observação é recusado', pg_temp.erro($$select public.app_auditoria_validar(9601, '{REC-000002}', ' .. ')$$) = 'auditoria_observacao_obrigatoria');
select pg_temp.vale('lote valida só os sem alerta', public.app_auditoria_validar(9601, '{REC-000001,REC-000002,REC-000003,REC-000005,REC-000006}') = '{"pulados": 4, "validados": 1}');
select pg_temp.vale('alerta com observação valida', public.app_auditoria_validar(9601, '{REC-000002}', 'conferi com a gestora') ->> 'validados' = '1');
select pg_temp.vale('grava quem, a observação e o alerta', (select usuario_nome = 'Financeiro Caio' and observacao = 'conferi com a gestora' and alertas = '{desconto_autorizado}' and valor = 70
  from public.tab_recebimento_auditoria where loja_id = 9601 and referencia = 'REC-000002'));
select pg_temp.vale('clique repetido não grava de novo', pg_temp.erro($$select public.app_auditoria_validar(9601, '{REC-000002}', 'conferi de novo')$$) = 'auditoria_ja_validado');
select pg_temp.vale('referência que não existe', pg_temp.erro($$select public.app_auditoria_validar(9601, '{REC-999999}')$$) = 'auditoria_recebimento_nao_encontrado');
select pg_temp.vale('lista vazia', pg_temp.erro($$select public.app_auditoria_validar(9601, '{}')$$) = 'auditoria_escolha_invalida');

-- O que muda depois da validação pede validação nova
select pg_temp.entra('duda@a.com');
insert into public.tab_caixas (id, loja_id, status, pdv_id) overriding system value values (96103, 9601, 'aberto', 9611);
select public.app_venda_estornar((select id from public.tab_venda where pedidos_ids = '{A}'), 'pedido trocado no fim do dia', 96103);
select pg_temp.vale('estorno depois da validação volta para validar', (select d ->> 'situacao' = 'validar' and d ->> 'mudou' = 'true' and d -> 'alertas' = '["estornado"]' and d #>> '{estorno,por}' = 'Gestora Duda'
  from (select public.app_auditoria_recebimento(9601, 'REC-000001') d) x));
update public.tab_caixas set tesouraria_status = 'pendente', tesouraria_conferido_por = null, tesouraria_conferido_em = null where id = 96102;
select pg_temp.vale('tesouraria reaberta: volta a aguardar', pg_temp.sit('REC-000002') = 'aguarda');
-- O banco carimba a hora com o início da transação, que aqui é uma só: a segunda conferência grava a hora à mão.
alter table public.tab_caixas disable trigger trg_tab_caixas_carimbar_hora_servidor;
select pg_temp.tesouraria(96102, 96012);
alter table public.tab_caixas enable trigger trg_tab_caixas_carimbar_hora_servidor;
select pg_temp.vale('conferida de novo: valida de novo', pg_temp.sit('REC-000002') = 'validar');
select pg_temp.entra('caio@a.com');
select public.app_auditoria_validar(9601, '{REC-000002}', 'conferi depois da reabertura');

-- Desfazer
select pg_temp.vale('financeiro não desfaz', pg_temp.erro($$select public.app_auditoria_reabrir(9601, 'REC-000002', 'valor conferido errado')$$) = 'auditoria_so_gestao');
select pg_temp.entra('duda@a.com');
select pg_temp.vale('desfazer pede motivo', pg_temp.erro($$select public.app_auditoria_reabrir(9601, 'REC-000002', ' ')$$) = 'auditoria_motivo_obrigatorio');
select public.app_auditoria_reabrir(9601, 'REC-000002', 'valor conferido errado');
select pg_temp.vale('desfeita volta para validar, com o histórico inteiro', (select d ->> 'situacao' = 'validar' and jsonb_array_length(d -> 'historico') = 3 and d #>> '{historico,2,acao}' = 'reaberto' and d #>> '{historico,2,observacao}' = 'valor conferido errado'
  from (select public.app_auditoria_recebimento(9601, 'REC-000002') d) x));
select pg_temp.vale('desfazer o que não está validado', pg_temp.erro($$select public.app_auditoria_reabrir(9601, 'REC-000002', 'valor conferido errado')$$) = 'auditoria_nao_validado');
select pg_temp.vale('registro não se altera', pg_temp.erro($$update public.tab_recebimento_auditoria set observacao = 'x' where loja_id = 9601$$) = 'auditoria_nao_se_altera'
  and pg_temp.erro('delete from public.tab_recebimento_auditoria where loja_id = 9601') = 'auditoria_nao_se_altera');

-- Sem caixa, conta aberta, filtros e busca
select set_config('pp.caixa_id', '', true);
insert into public.tab_pagamentos (loja_id, mesa, comandas, total, detalhes, usuario_id) values (9601, 'Delivery 9', '{Z}', 64.9, '[{"forma": "Crédito", "valor": 64.9}]', 96011);
select pg_temp.vale('sem caixa é alerta e não espera a tesouraria', pg_temp.refs(pg_temp.lista('sem_caixa')) = 'REC-000007' and pg_temp.sit('REC-000007') = 'validar');
select pg_temp.vale('filtro sem caixa pelo seletor', pg_temp.refs(pg_temp.lista(null, null, 0)) = 'REC-000007');
select pg_temp.vale('filtros', pg_temp.refs(pg_temp.lista('estornado')) = 'REC-000001,REC-000005' and pg_temp.refs(pg_temp.lista('autorizado')) = 'REC-000002' and pg_temp.refs(pg_temp.lista('parcial')) = 'REC-000003');
select pg_temp.vale('busca pela referência, mesa e operador', pg_temp.refs(pg_temp.lista(null, '000004')) = 'REC-000004' and pg_temp.refs(pg_temp.lista(null, 'mesa b')) = 'REC-000002' and pg_temp.lista(null, 'caixa ana') ->> 'total' = '7');
select pg_temp.vale('busca não aceita curinga', pg_temp.lista(null, '%') ->> 'total' = '0');
select pg_temp.vale('detalhe tem itens, autorização e tesouraria', (select d #>> '{itens,0,nome}' = 'Item' and d #>> '{autorizacoes,0,pediu}' = 'Caixa Ana' and d #>> '{tesouraria,conferidoPor}' = 'Tesouraria Bia' and (d #>> '{venda,desconto}')::numeric = 30
  from (select public.app_auditoria_recebimento(9601, 'REC-000002') d) x));
update public.tab_caixas set status = 'fechado', fechado_em = now() where id = 96103;
insert into public.tab_caixa_politica (loja_id, controla) values (9601, false) on conflict (loja_id) do update set controla = false;
select pg_temp.vale('loja sem controle: sem caixa não é alerta', pg_temp.lista() #>> '{filtros,sem_caixa}' = '0');
delete from public.tab_caixa_politica where loja_id = 9601;

-- Sequência
select pg_temp.vale('sequência completa', pg_temp.lista() -> 'sequencia' = '{"de": 1, "ate": 7, "faltam": 0, "faltando": []}');
alter table public.tab_pagamentos disable trigger user;
update public.tab_pagamentos set loja_id = null where loja_id = 9601 and referencia in ('REC-000004', 'REC-000007');
alter table public.tab_pagamentos enable trigger user;
select pg_temp.vale('número que sumiu aparece, no meio e no fim', pg_temp.lista() -> 'sequencia' = '{"de": 1, "ate": 7, "faltam": 2, "faltando": [4, 7]}');

-- Outra empresa e visitante
select pg_temp.entra('eva@b.com');
select pg_temp.vale('outra empresa não vê, não valida e não desfaz', pg_temp.erro('select pg_temp.lista()') = 'forbidden' and pg_temp.erro($$select public.app_auditoria_recebimento(9601, 'REC-000001')$$) = 'forbidden'
  and pg_temp.erro($$select public.app_auditoria_validar(9601, '{REC-000001}', 'tentando de fora')$$) = 'forbidden' and pg_temp.erro($$select public.app_auditoria_reabrir(9601, 'REC-000006', 'tentando de fora')$$) = 'forbidden'
  and pg_temp.erro('select public.app_auditoria_mesma_pessoa(9601, true)') = 'forbidden');
select pg_temp.vale('empresa sem recebimento', public.app_auditoria_recebimentos(9602) @> '{"total": 0, "linhas": [], "caixas": [], "sequencia": null}');
select pg_temp.vale('visitante e tabela fechados', not has_function_privilege('anon', 'public.app_auditoria_recebimentos(bigint,timestamptz,timestamptz,text,bigint,text,integer,integer)', 'execute')
  and not has_function_privilege('anon', 'public.app_auditoria_validar(bigint,text[],text)', 'execute') and not has_function_privilege('authenticated', 'public.app_pp_recebimentos(bigint,timestamptz,timestamptz,text[])', 'execute')
  and not has_function_privilege('authenticated', 'public.app_pp_auditoria_gravar(bigint,text,text,text,text[],numeric,text)', 'execute') and not has_table_privilege('authenticated', 'public.tab_recebimento_auditoria', 'select'));
rollback;
