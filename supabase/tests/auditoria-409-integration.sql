-- Teste da 409 em Postgres local descartável (nunca em HML/PROD), com TODAS as migrations aplicadas em ordem.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/auditoria-409-integration.sql   (nada fica gravado: termina em rollback)
begin;
create function pg_temp.vale(o_que text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALHOU: %', o_que; end if; raise notice 'ok - %', o_que; end $$;
create function pg_temp.erro(cmd text) returns text language plpgsql as $$ begin execute cmd; return 'ok'; exception when others then return sqlerrm; end $$;
create function pg_temp.entra(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000aa', 'email', p_email, 'role', 'authenticated', 'loja_id', l, 'app_loja_id', l)::text, true)
    from (select loja_id l from public.tab_usuarios where email = p_email) x $$;

insert into public.tab_lojas (id, nome, prefixo, exigir_pin_supervisor, config_caixa) overriding system value values
  (9651, 'Auditada', 'T65', false, '{"desconto":{"percentualMax":10}}'), (9652, 'Outra', 'T66', false, '{}');
insert into public.tab_usuarios (id, nome, email, perfil, loja_id, ids_acesso) overriding system value values
  (96511, 'Caixa Ana', 'ana@c.com', 'Operador', 9651, '{cashier}'), (96512, 'Tesouraria Bia', 'bia@c.com', 'Financeiro', 9651, '{admin}'),
  (96513, 'Financeiro Caio', 'caio@c.com', 'Financeiro', 9651, '{admin}'), (96521, 'Outro Gestor', 'eva@d.com', 'Gestor', 9652, '{admin,cashier}');
insert into public.tab_caixas (id, loja_id, status) overriding system value values (96501, 9651, 'aberto'), (96502, 9651, 'aberto'), (96503, 9651, 'aberto');
insert into public.tab_produtos (id, loja_id, nome, preco, categoria, ativo) overriding system value values (96591, 9651, 'Item', 1, 'X', true);
create function pg_temp.vende(p_id text, p_valor numeric, p_desc numeric, p_caixa bigint, p_forma text default 'Dinheiro') returns text language plpgsql as $$
begin
  insert into public.tab_pedidos (id, loja_id, mesa, comanda, itens, status, status_pagamento)
  values (p_id, 9651, 'Mesa ' || p_id, p_id, jsonb_build_array(jsonb_build_object('productId', 96591, 'name', 'Item', 'price', 1, 'quantity', p_valor + p_desc)), 'entregue', 'aberto');
  if p_desc > 0 then perform public.app_ajuste_autorizar(array[p_id], 'desconto', p_desc, 'cliente antigo', null); end if;
  return public.app_fechar_conta(array[p_id], jsonb_build_array(jsonb_build_object('forma', p_forma, 'valor', p_valor)), p_desc, 0, true, 'cliente antigo', null, 'interno', false, p_caixa, true) ->> 'referencia';
end $$;
create function pg_temp.lista(p_filtro text default null) returns jsonb language sql as $$ select public.app_auditoria_recebimentos(9651, now() - interval '1 day', now() + interval '1 day', null, null, p_filtro) $$;
create function pg_temp.caixa(p_id bigint) returns jsonb language sql as $$ select k from jsonb_array_elements(pg_temp.lista() -> 'caixas') k where (k ->> 'id')::bigint = p_id $$;
create function pg_temp.linha(p_ref text) returns jsonb language sql as $$ select x from jsonb_array_elements(pg_temp.lista() -> 'linhas') x where x ->> 'referencia' = p_ref $$;
create function pg_temp.confere(p_caixa bigint, p_n integer, p_contado jsonb, p_just text) returns text language sql as $$
  select pg_temp.erro(format('do $x$ begin perform public.app_tesouraria_contar(%s, %L, %L); perform public.app_tesouraria_concluir(%s, %s, 0, %L); end $x$', p_caixa, gen_random_uuid(), p_contado, p_caixa, p_n, p_just)) $$;

-- Caixa 1: 1, 2 e 3 (com desconto), não bate. Caixa 2: 4, bate. Caixa 3: 5 e 6, valores trocados entre formas.
select pg_temp.entra('ana@c.com');
select pg_temp.vale('vendas', pg_temp.vende('A', 50, 0, 96501) = 'REC-000001' and pg_temp.vende('B', 20, 0, 96501, 'PIX') = 'REC-000002' and pg_temp.vende('C', 70, 30, 96501) = 'REC-000003'
  and pg_temp.vende('D', 40, 0, 96502) = 'REC-000004' and pg_temp.vende('E', 10, 0, 96503) = 'REC-000005' and pg_temp.vende('F', 10, 0, 96503, 'PIX') = 'REC-000006');
update public.tab_caixas set status = 'fechado', fechado_em = now(), diferenca = 0 where loja_id = 9651;
select pg_temp.entra('caio@c.com');
select pg_temp.vale('antes da tesouraria não fala em diferença', pg_temp.caixa(96501) -> 'tesouraria' = 'null' and pg_temp.lista() #>> '{filtros,diferenca}' = '0');
select pg_temp.entra('bia@c.com');
select pg_temp.vale('tesouraria com falta', pg_temp.confere(96501, 1, '{"Dinheiro": 100, "PIX": 20}', 'Sangria não lançada') = 'ok');
select pg_temp.vale('tesouraria que bate', pg_temp.confere(96502, 1, '{"Dinheiro": 40}', null) = 'ok');
select pg_temp.vale('tesouraria com formas trocadas', pg_temp.confere(96503, 1, '{"Dinheiro": 5, "PIX": 15}', 'Venda lançada na forma errada') = 'ok');
select pg_temp.vale('quem conferiu a tesouraria não ganha o botão', pg_temp.caixa(96501) -> 'comDiferenca' = '[]' and pg_temp.caixa(96501) ->> 'umAUm' = '0' and pg_temp.erro($$select public.app_auditoria_validar(9651, '{REC-000001}', 'eu mesma conferi')$$) = 'auditoria_propria');

select pg_temp.entra('caio@c.com');
select pg_temp.vale('mostra quanto faltou, em que forma e por quê', pg_temp.caixa(96501) -> 'tesouraria' = '{"diferenca": -20, "justificativa": "Sangria não lançada", "formas": [{"forma": "Dinheiro", "diferenca": -20}]}');
select pg_temp.vale('formas trocadas: total zero, mas não bateu', pg_temp.caixa(96503) -> 'tesouraria' = '{"diferenca": 0, "justificativa": "Venda lançada na forma errada", "formas": [{"forma": "Dinheiro", "diferenca": -5}, {"forma": "PIX", "diferenca": 5}]}');
select pg_temp.vale('caixa que bateu segue como antes', pg_temp.caixa(96502) -> 'tesouraria' = 'null' and pg_temp.caixa(96502) -> 'juntos' = '["REC-000004"]' and pg_temp.linha('REC-000004') -> 'alertas' = '[]');
select pg_temp.vale('caixa que não bateu sai da validação sem observação', pg_temp.caixa(96501) -> 'juntos' = '[]' and pg_temp.caixa(96501) -> 'comDiferenca' = '["REC-000001", "REC-000002"]' and pg_temp.caixa(96501) ->> 'umAUm' = '1');
select pg_temp.vale('lote que ficou com um só não leva o que tem desconto', public.app_auditoria_conferir(9651, jsonb_build_array(jsonb_build_object('referencia', 'REC-000003', 'visto', pg_temp.linha('REC-000003') ->> 'visto'), '{"referencia": "REC-000001", "visto": "velho"}'::jsonb), 'observação do lote') = '{"validados": 0, "pulados": 2}');
select pg_temp.vale('filtro', (pg_temp.lista() #>> '{filtros,diferenca}')::int = 5 and (pg_temp.lista('diferenca') ->> 'total')::int = 5
  and pg_temp.lista('um_a_um') ->> 'total' = '1' and pg_temp.lista('um_a_um') #>> '{linhas,0,referencia}' = 'REC-000003' and pg_temp.lista() #>> '{filtros,um_a_um}' = '1');
select pg_temp.vale('linha e detalhe trazem o resultado', (pg_temp.linha('REC-000001') #>> '{tesourariaResultado,diferenca}')::numeric = -20 and pg_temp.linha('REC-000004') -> 'tesourariaResultado' = 'null'
  and (public.app_auditoria_recebimento(9651, 'REC-000001') #>> '{tesourariaResultado,justificativa}') = 'Sangria não lançada');

select pg_temp.vale('um só, sem observação: recusado', pg_temp.erro($$select public.app_auditoria_validar(9651, '{REC-000001}')$$) = 'auditoria_observacao_obrigatoria');
select pg_temp.vale('vários sem observação: só o do caixa que bateu', public.app_auditoria_validar(9651, '{REC-000001,REC-000002,REC-000003,REC-000004}') = '{"validados": 1, "pulados": 3}');
select pg_temp.vale('observação só com pontuação não conta', public.app_auditoria_validar(9651, '{REC-000001,REC-000002}', '. - . - .') = '{"validados": 0, "pulados": 2}');
select pg_temp.vale('com observação vão juntos; o que tem desconto fica', public.app_auditoria_validar(9651, '{REC-000001,REC-000002,REC-000003}', 'Conferido com a sangria') = '{"validados": 2, "pulados": 1}');
select pg_temp.vale('a observação e o alerta ficam em cada um', (select count(*) = 2 and bool_and(observacao = 'Conferido com a sangria' and alertas = '{tesouraria_diferenca}' and usuario_nome = 'Financeiro Caio')
  from public.tab_recebimento_auditoria where loja_id = 9651 and referencia in ('REC-000001', 'REC-000002')));
select pg_temp.vale('repetir não grava de novo', public.app_auditoria_validar(9651, '{REC-000001,REC-000002}', 'Conferido com a sangria') = '{"validados": 0, "pulados": 2}');
select pg_temp.vale('o com desconto vai sozinho', public.app_auditoria_validar(9651, '{REC-000003}', 'desconto e sangria conferidos') = '{"validados": 1, "pulados": 0}');

-- Ninguém valida o que não viu (com valores trocados entre formas no caixa 3)
create function pg_temp.vistos(p_caixa bigint, p_refs text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('referencia', r, 'visto', pg_temp.caixa(p_caixa) #>> array['vistos', r])) from unnest(p_refs) r $$;
create function pg_temp.confere_visto(p jsonb, p_obs text) returns text language plpgsql as $$ begin return public.app_auditoria_conferir(9651, p, p_obs)::text; exception when others then return sqlerrm; end $$;
create temp table v on commit drop as select pg_temp.vistos(96503, '{REC-000005,REC-000006}') as dois, pg_temp.vistos(96503, '{REC-000005}') as um;
select pg_temp.vale('linha, detalhe e caixa trazem o mesmo visto', pg_temp.linha('REC-000005') ->> 'visto' = (select um #>> '{0,visto}' from v) and public.app_auditoria_recebimento(9651, 'REC-000005') ->> 'visto' = (select um #>> '{0,visto}' from v));
alter table public.tab_caixas disable trigger user;
update public.tab_caixas set tesouraria_conferido_em = tesouraria_conferido_em - interval '1 minute', tesouraria_resultado = jsonb_set(tesouraria_resultado, '{diferenca}', '-40') where id = 96503;
select pg_temp.vale('tesouraria refeita: um só é recusado', pg_temp.confere_visto((select um from v), 'vi outra diferença') = 'auditoria_mudou');
select pg_temp.vale('em lote, ficam de fora', pg_temp.confere_visto((select dois from v), 'vi outra diferença')::jsonb = '{"validados": 0, "pulados": 2}');
update public.tab_caixas set tesouraria_conferido_em = tesouraria_conferido_em + interval '1 minute', tesouraria_resultado = jsonb_set(tesouraria_resultado, '{diferenca}', '0') where id = 96503;
alter table public.tab_caixas enable trigger user;
select pg_temp.vale('sem visto, recusa; lista vazia, recusa', pg_temp.confere_visto('[{"referencia": "REC-000005"}]', 'sem ter visto') = 'auditoria_mudou' and pg_temp.confere_visto('[]', 'nada') = 'auditoria_escolha_invalida' and pg_temp.confere_visto('{}', 'nada') = 'auditoria_escolha_invalida');
select pg_temp.vale('a observação continua obrigatória', pg_temp.confere_visto((select um from v), null) = 'auditoria_observacao_obrigatoria');
select pg_temp.vale('um mudou, o outro vai', pg_temp.confere_visto((select jsonb_set(dois, '{1,visto}', '"velho"') from v), 'troca de forma conferida')::jsonb = '{"validados": 1, "pulados": 1}');
select pg_temp.vale('como foi visto, valida', pg_temp.confere_visto(pg_temp.vistos(96503, '{REC-000006}'), 'troca de forma conferida')::jsonb = '{"validados": 1, "pulados": 0}');
select pg_temp.entra('bia@c.com');
select pg_temp.vale('quem conferiu a tesouraria não recebe nem usa o visto', pg_temp.caixa(96503) -> 'vistos' = '{}');

-- Tesouraria reaberta e contada de novo, agora certa
select pg_temp.entra('bia@c.com');
select public.app_tesouraria_reabrir(96501, 'Achei a sangria');
select pg_temp.vale('reaberta: aguarda, sem diferença na tela', pg_temp.linha('REC-000001') ->> 'situacao' = 'aguarda' and pg_temp.linha('REC-000001') -> 'alertas' = '[]' and pg_temp.caixa(96501) -> 'tesouraria' = 'null');
select pg_temp.vale('conta de novo', pg_temp.confere(96501, 2, '{"Dinheiro": 120, "PIX": 20}', null) = 'ok');
select pg_temp.entra('caio@c.com');
-- (na mesma transação a hora da tesouraria não anda; aqui interessa o alerta)
select pg_temp.vale('bateu: o alerta some', pg_temp.linha('REC-000001') -> 'alertas' = '[]' and pg_temp.caixa(96501) -> 'tesouraria' = 'null');

-- Caixa conferido antes da 401 não tem resultado
alter table public.tab_caixas disable trigger user;
update public.tab_caixas set tesouraria_resultado = null, tesouraria_justificativa = null where id = 96503;
alter table public.tab_caixas enable trigger user;
select pg_temp.vale('conferência antiga, sem contagem: sem alerta', pg_temp.linha('REC-000005') -> 'alertas' = '[]' and pg_temp.linha('REC-000005') ->> 'situacao' = 'validado');

select pg_temp.entra('ana@c.com');
select pg_temp.vale('operador de caixa não vê', pg_temp.erro('select pg_temp.lista()') = 'forbidden');
select pg_temp.entra('eva@d.com');
select pg_temp.vale('outra empresa não vê nem valida', pg_temp.erro('select pg_temp.lista()') = 'forbidden' and pg_temp.erro($$select public.app_auditoria_validar(9651, '{REC-000005,REC-000006}', 'tentando de fora')$$) = 'forbidden'
  and pg_temp.confere_visto('[{"referencia": "REC-000005", "visto": "x"}]', 'tentando de fora') = 'forbidden');
select pg_temp.vale('visitante e função interna fechados', not has_function_privilege('anon', 'public.app_auditoria_validar(bigint,text[],text)', 'execute') and not has_function_privilege('anon', 'public.app_auditoria_conferir(bigint,jsonb,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.app_pp_auditoria_visto(text,text[],timestamptz)', 'execute') and not has_function_privilege('anon', 'public.app_pp_auditoria_diferenca(bigint)', 'execute')
  and not has_function_privilege('authenticated', 'public.app_pp_auditoria_diferenca(bigint)', 'execute') and not has_function_privilege('authenticated', 'public.app_pp_recebimentos(bigint,timestamptz,timestamptz,text[])', 'execute'));
rollback;
