-- Teste da 400 e da 401 em Postgres local descartável (nunca em HML/PROD), com TODAS as migrations aplicadas em ordem.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/tesouraria-400-401-integration.sql   (nada fica gravado: termina em rollback)
begin;
create function pg_temp.vale(o_que text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALHOU: %', o_que; end if; raise notice 'ok - %', o_que; end $$;
create function pg_temp.igual(o_que text, veio text, esperado text) returns void language plpgsql as $$
begin if veio is distinct from esperado then raise exception 'FALHOU: %: esperado %, veio %', o_que, esperado, veio; end if; raise notice 'ok - %', o_que; end $$;
-- Como o app: usuário logado pela API.
create function pg_temp.fala(p_email text, cmd text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', (select json_build_object('sub', '00000000-0000-0000-0000-0000000000aa', 'email', p_email, 'role', 'authenticated', 'loja_id', loja_id, 'app_loja_id', loja_id)
                                              from public.tab_usuarios where email = p_email)::text, true);
  set local role authenticated;
  begin execute cmd into v; exception when others then v := 'ERRO ' || sqlerrm; end;
  reset role;
  return v;
end $$;

-- Como em HML: a API alcança as duas tabelas, e as regras por linha decidem.
grant select, insert, update, delete on public.tab_formas_pagamento to authenticated;
grant select, insert, update on public.tab_caixas to authenticated;
alter table public.tab_formas_pagamento enable row level security;

insert into public.tab_lojas (id, nome, prefixo, exigir_pin_supervisor, config_caixa) overriding system value values (9701, 'Casa', 'T97', false, '{}'), (9702, 'Outra', 'T98', false, '{}');
insert into public.tab_usuarios (nome, email, perfil, loja_id, ids_acesso) values
  ('Operador', 'caixa@t.com', 'Operador', 9701, '{cashier}'), ('Gestora', 'gestora@t.com', 'Admin', 9701, '{admin,cashier}'),
  ('Garçom', 'garcom@t.com', 'Garçom', 9701, '{waiter}'), ('Alheia', 'outra@t.com', 'Admin', 9702, '{admin,cashier}');
insert into public.tab_formas_pagamento (id, loja_id, nome, tipo, permite_troco, ativo) overriding system value values
  (97001, 9701, 'Dinheiro', 'dinheiro', true, true), (97002, 9701, 'PIX', 'pix', false, true), (97003, 9701, 'Crédito', 'cartao_credito', false, true),
  (97004, 9701, 'Convênio', 'convenio', false, true), (97005, 9701, 'Pontos', 'outro', false, true), (97006, 9701, 'Cheque', 'outro', false, false), (97007, 9702, 'Alheia', 'pix', false, true);
insert into public.tab_caixas (id, loja_id, status, valor_abertura) overriding system value values (97011, 9701, 'aberto', 100), (97012, 9701, 'aberto', 0);
insert into public.tab_produtos (id, loja_id, nome, preco, categoria, ativo) overriding system value values (97901, 9701, 'Item', 1, 'X', true);
create temp table pg on commit drop as select ''::text as pedido, 0::bigint as id where false;
grant all on pg to authenticated;
-- Cada venda em um instante próprio, como em transações separadas.
create function pg_temp.vende(p_id text, p_total numeric, p_parcelas jsonb, p_caixa bigint default 97011) returns bigint language plpgsql as $$
declare v bigint; t timestamptz := now() - interval '1 day' + (select count(*) from pg) * interval '1 minute';
begin
  perform pg_temp.fala('caixa@t.com', 'select 1');
  insert into public.tab_pedidos (id, loja_id, mesa, comanda, itens, status, status_pagamento)
  values (p_id, 9701, 'Mesa 1', p_id, jsonb_build_array(jsonb_build_object('productId', 97901, 'name', 'Item', 'price', 1, 'quantity', p_total)), 'entregue', 'aberto');
  v := (public.app_fechar_conta(array[p_id], p_parcelas, 0, 0, true, null, null, 'interno', false, p_caixa, true) ->> 'pagamento_id')::bigint;
  update public.tab_caixa_mov set criado_em = t where loja_id = 9701 and criado_em = now();
  update public.tab_pagamentos set criado_em = t where id = v;
  insert into pg values (p_id, v);
  return v;
end $$;
create function pg_temp.pag(p text) returns bigint language sql as $$ select id from pg where pedido = p $$;
create function pg_temp.corrige(p_email text, p_pedido text, p_pos int, p_atual text, p_forma bigint, p_motivo text default 'Lançada errada no PDV') returns text language sql as
$$ select pg_temp.fala(p_email, format('select public.app_pagamento_corrigir_forma(%s, %s, %L, %s, %L)::text', pg_temp.pag(p_pedido), p_pos, p_atual, p_forma, p_motivo)) $$;
create function pg_temp.formas(p text) returns text language sql as $$
  select string_agg(btrim(e ->> 'forma') || '=' || (e ->> 'valor')::numeric::numeric(10,2), ' ' order by n) || ' troco=' || troco from public.tab_pagamentos, jsonb_array_elements(detalhes) with ordinality x(e, n) where id = pg_temp.pag(p) group by troco $$;

-- ── 400 ──
select pg_temp.igual('garçom não muda forma', pg_temp.fala('garcom@t.com', $$with x as (update public.tab_formas_pagamento set nome = 'x' where id = 97002 returning 1) select count(*)::text from x$$), '0');
select pg_temp.igual('caixa não apaga forma', pg_temp.fala('caixa@t.com', $$with x as (delete from public.tab_formas_pagamento where id = 97002 returning 1) select count(*)::text from x$$), '0');
select pg_temp.vale('garçom não cria forma', pg_temp.fala('garcom@t.com', $$insert into public.tab_formas_pagamento (loja_id, nome) values (9701, 'x') returning id::text$$) like 'ERRO new row violates%');
select pg_temp.igual('gestora altera', pg_temp.fala('gestora@t.com', $$with x as (update public.tab_formas_pagamento set ativo = true where id = 97002 returning 1) select count(*)::text from x$$), '1');
select pg_temp.igual('todos continuam lendo', pg_temp.fala('garcom@t.com', $$select count(*)::text from public.tab_formas_pagamento where loja_id = 9701$$), '6');

-- ── Vendas do dia ──
select pg_temp.vende('A', 50, '[{"forma":"PIX","valor":50}]'), pg_temp.vende('B', 80, '[{"forma":"Dinheiro","valor":100}]'),
       pg_temp.vende('C', 90, '[{"forma":"Dinheiro","valor":60},{"forma":"Crédito","valor":40}]'), pg_temp.vende('D', 30, '[{"forma":"Crédito","valor":30}]');
insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, criado_em) values (9701, 97011, 'suprimento', 20, 'troco', now() - interval '2 hours'), (9701, 97011, 'sangria', 40, 'cofre', now() - interval '2 hours');
select pg_temp.igual('esperado por forma', (select string_agg(key || '=' || value, ' ' order by key) from jsonb_each_text(public.app_pp_caixa_por_forma(97011))), 'Crédito=70.00 Dinheiro=210.00 PIX=50.00');
do $$ begin -- com a 393, a conta do dinheiro tem de ser a mesma do fechamento
  if to_regprocedure('public.app_pp_caixa_dinheiro(bigint)') is not null then
    perform pg_temp.vale('igual ao fechamento do servidor', public.app_pp_caixa_dinheiro(97011) = (public.app_pp_caixa_por_forma(97011) ->> 'Dinheiro')::numeric);
  end if;
end $$;

-- ── Correção ──
select pg_temp.igual('nasce desligada', pg_temp.corrige('gestora@t.com', 'A', 1, 'PIX', 97003), 'ERRO correcao_desligada');
select pg_temp.igual('caixa não liga', pg_temp.fala('caixa@t.com', 'select public.app_tesouraria_definir_regra(9701, ''corrigirForma'', true)::text'), 'ERRO forbidden');
select pg_temp.igual('gestora liga', pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_definir_regra(9701, ''corrigirForma'', true)::text'), '{"confere": true, "corrigirForma": true, "mostrarValores": false}');
select pg_temp.igual('regra que não existe', pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_definir_regra(9701, ''x'', true)::text'), 'ERRO tesouraria_regra_invalida');
select pg_temp.igual('ver valores: a gestora liga', pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_definir_regra(9701, ''mostrarValores'', true)::text'), '{"confere": true, "corrigirForma": true, "mostrarValores": true}');
select pg_temp.igual('o operador lê a regra, sem conferir', pg_temp.fala('caixa@t.com', 'select public.app_tesouraria_regras(9701)::text'), '{"confere": false, "corrigirForma": true, "mostrarValores": true}');
select pg_temp.igual('garçom não lê', pg_temp.fala('garcom@t.com', 'select public.app_tesouraria_regras(9701)::text'), 'ERRO forbidden');
select pg_temp.igual('outra empresa não lê nem muda', pg_temp.fala('outra@t.com', 'select public.app_tesouraria_regras(9701)::text') || ' ' || pg_temp.fala('outra@t.com', 'select public.app_tesouraria_definir_regra(9701, ''mostrarValores'', false)::text'), 'ERRO forbidden ERRO forbidden');
select pg_temp.igual('mudanças na auditoria', (select string_agg(dados ->> 'regra' || '=' || (dados ->> 'depois'), ' ' order by id) from public.tab_auditoria where loja_id = 9701 and acao = 'regra_da_tesouraria'), 'corrigirForma=true mostrarValores=true');
select pg_temp.igual('operador não corrige', pg_temp.corrige('caixa@t.com', 'A', 1, 'PIX', 97003), 'ERRO correcao_venda_nao_encontrada');
select pg_temp.igual('outra empresa não corrige', pg_temp.corrige('outra@t.com', 'A', 1, 'PIX', 97003), 'ERRO correcao_venda_nao_encontrada');
select pg_temp.igual('sem motivo', pg_temp.corrige('gestora@t.com', 'A', 1, 'PIX', 97003, ' a  b '), 'ERRO correcao_motivo_obrigatorio');
select pg_temp.igual('tela desatualizada', pg_temp.corrige('gestora@t.com', 'A', 1, 'Crédito', 97003), 'ERRO correcao_venda_ja_mudou');
select pg_temp.igual('mesma forma', pg_temp.corrige('gestora@t.com', 'A', 1, 'PIX', 97002), 'ERRO correcao_mesma_forma');
select pg_temp.igual('para convênio', pg_temp.corrige('gestora@t.com', 'A', 1, 'PIX', 97004), 'ERRO correcao_forma_invalida');
select pg_temp.igual('para pontos', pg_temp.corrige('gestora@t.com', 'A', 1, 'PIX', 97005), 'ERRO correcao_forma_invalida');
select pg_temp.igual('para forma inativa', pg_temp.corrige('gestora@t.com', 'A', 1, 'PIX', 97006), 'ERRO correcao_forma_invalida');
select pg_temp.igual('para forma de outra empresa', pg_temp.corrige('gestora@t.com', 'A', 1, 'PIX', 97007), 'ERRO correcao_forma_invalida');
select pg_temp.igual('parcela que não existe', pg_temp.corrige('gestora@t.com', 'A', 2, 'PIX', 97003), 'ERRO correcao_venda_nao_encontrada');
select pg_temp.vale('PIX vira crédito', pg_temp.corrige('gestora@t.com', 'A', 1, 'PIX', 97003)::jsonb @> '{"de": "PIX", "para": "Crédito", "valor": 50, "por": "Gestora", "motivo": "Lançada errada no PDV"}');
select pg_temp.igual('pagamento', pg_temp.formas('A'), 'Crédito=50.00 troco=0.00');
select pg_temp.igual('pedido', (select pagamento_forma from public.tab_pedidos where id = 'A'), 'Crédito');
select pg_temp.igual('histórico da venda', (select formas -> 0 ->> 'forma' || ' ' || total from public.tab_venda where pagamento_id = pg_temp.pag('A')), 'Crédito 50.00');
select pg_temp.igual('caixa', (select string_agg(key || '=' || value, ' ' order by key) from jsonb_each_text(public.app_pp_caixa_por_forma(97011))), 'Crédito=120.00 Dinheiro=210.00');
select pg_temp.igual('descrição do lançamento', (select descricao from public.tab_caixa_mov where id = (select caixa_mov_id from public.tab_pagamento_correcao where pagamento_id = pg_temp.pag('A'))), 'Venda Crédito · Mesa 1');
select pg_temp.vale('dinheiro com troco vira PIX pelo valor da venda', pg_temp.corrige('gestora@t.com', 'B', 1, 'Dinheiro', 97002)::jsonb @> '{"valor": 80}');
select pg_temp.igual('sem troco', pg_temp.formas('B'), 'PIX=80.00 troco=0.00');
select pg_temp.vale('só a segunda parcela', pg_temp.corrige('gestora@t.com', 'C', 2, 'Crédito', 97002)::jsonb @> '{"valor": 40}');
select pg_temp.igual('a outra fica com o que entrou no caixa', pg_temp.formas('C'), 'Dinheiro=50.00 PIX=40.00 troco=0.00');
select pg_temp.igual('pedido com as duas', (select pagamento_forma from public.tab_pedidos where id = 'C'), 'Dinheiro + PIX');
select pg_temp.vale('corrige de novo', pg_temp.corrige('gestora@t.com', 'C', 2, 'PIX', 97003)::jsonb @> '{"de": "PIX", "para": "Crédito"}');
select pg_temp.vale('a primeira com troco vira PIX', pg_temp.corrige('gestora@t.com', 'C', 1, 'Dinheiro', 97002)::jsonb @> '{"valor": 50}');
select pg_temp.igual('total fecha', pg_temp.formas('C'), 'PIX=50.00 Crédito=40.00 troco=0.00');
select pg_temp.igual('soma do caixa não mudou', (select sum(value::numeric)::text from jsonb_each_text(public.app_pp_caixa_por_forma(97011))), '330.00');
select pg_temp.igual('histórico com todas', pg_temp.fala('gestora@t.com', 'select jsonb_array_length(public.app_pagamento_correcoes(9701))::text'), '5');
select pg_temp.igual('histórico fechado ao operador', pg_temp.fala('caixa@t.com', 'select public.app_pagamento_correcoes(9701)::text'), 'ERRO forbidden');
select pg_temp.igual('na auditoria', (select count(*)::text from public.tab_auditoria where loja_id = 9701 and acao = 'corrigir_forma_pagamento' and usuario_nome = 'Gestora'), '5');
create function pg_temp.erro(cmd text) returns text language plpgsql as $$ begin execute cmd; return 'ok'; exception when others then return sqlerrm; end $$;
select pg_temp.igual('correção não se altera', pg_temp.erro('update public.tab_pagamento_correcao set motivo = null'), 'registro_nao_se_altera');
select pg_temp.igual('correção não se apaga', pg_temp.erro('delete from public.tab_pagamento_correcao'), 'registro_nao_se_altera');
select pg_temp.igual('venda segue imutável', pg_temp.erro($$update public.tab_venda set formas = '[]' where loja_id = 9701$$), 'registro_de_venda_nao_se_altera');
select set_config('pp.corrige_forma', pg_temp.pag('A')::text, true);
select pg_temp.igual('nem na correção muda o total', pg_temp.erro(format('update public.tab_venda set total = 1 where pagamento_id = %s', pg_temp.pag('A'))), 'registro_de_venda_nao_se_altera');
select set_config('pp.corrige_forma', '', true);

-- O que não se corrige
select pg_temp.vende('E', 10, '[{"forma":"Pontos teste","valor":10}]') where false;
update public.tab_caixa_mov set descricao = 'Venda Crédito · iFood #12' where criado_em = (select criado_em from public.tab_pagamentos where id = pg_temp.pag('D'));
select pg_temp.igual('iFood', pg_temp.corrige('gestora@t.com', 'D', 1, 'Crédito', 97002), 'ERRO correcao_forma_do_ifood');
update public.tab_caixa_mov set descricao = 'Venda PIX · Mesa 1' where criado_em = (select criado_em from public.tab_pagamentos where id = pg_temp.pag('D'));
select pg_temp.igual('caixa não bate com a venda', pg_temp.corrige('gestora@t.com', 'D', 1, 'Crédito', 97002), 'ERRO correcao_venda_sem_ligacao_com_o_caixa');
update public.tab_caixa_mov set descricao = 'Venda Crédito · Mesa 1' where criado_em = (select criado_em from public.tab_pagamentos where id = pg_temp.pag('D'));

-- Conta com pagamento parcial, no mesmo caixa e em outro
insert into public.tab_pedidos (id, loja_id, mesa, comanda, itens, status, status_pagamento)
select x, 9701, 'Mesa ' || x, x, '[{"productId":97901,"name":"Item","price":1,"quantity":100}]', 'entregue', 'aberto' from unnest('{P,Q}'::text[]) x;
create function pg_temp.fecha_parcial(p text, p_caixa_parcial bigint) returns void language plpgsql as $$
declare k bigint; v jsonb; t timestamptz := now() - interval '1 hour' + (select count(*) from pg) * interval '1 minute';
begin
  perform pg_temp.fala('caixa@t.com', 'select 1');
  perform public.app_conta_receber_parcial('k' || p, array[p], 'PIX', 30, '[]', 'Ana', p_caixa_parcial);
  select id into k from public.tab_conta_parciais where chave = 'k' || p;
  update public.tab_caixa_mov set criado_em = t - interval '30 seconds' where id = (select caixa_mov_id from public.tab_conta_parciais where id = k);
  v := public.app_conta_fechar_com_parciais(array[k], array[p], '[{"forma":"Crédito","valor":70}]', 0, 0, true, null, null, 'interno', false, 97011);
  update public.tab_caixa_mov set criado_em = t where loja_id = 9701 and criado_em = now();
  update public.tab_pagamentos set criado_em = t where id = (v ->> 'pagamento_id')::bigint;
  insert into pg values (p, (v ->> 'pagamento_id')::bigint);
end $$;
select pg_temp.fecha_parcial('P', 97011), pg_temp.fecha_parcial('Q', 97012);
select pg_temp.vale('parcela que veio do parcial', pg_temp.corrige('gestora@t.com', 'P', 1, 'PIX', 97001)::jsonb @> '{"valor": 30}');
select pg_temp.igual('parcial acompanha', (select forma from public.tab_conta_parciais where chave = 'kP'), 'Dinheiro');
select pg_temp.igual('recebida em outro caixa', pg_temp.corrige('gestora@t.com', 'Q', 1, 'PIX', 97001), 'ERRO correcao_recebida_em_outro_caixa');

-- Troco do fechamento descontado do parcial de outra pessoa
insert into public.tab_pedidos (id, loja_id, mesa, comanda, itens, status, status_pagamento) values ('R', 9701, 'Mesa R', 'R', '[{"productId":97901,"name":"Item","price":1,"quantity":100}]', 'entregue', 'aberto');
do $$ declare k bigint; v jsonb; t timestamptz := now() - interval '10 minutes'; begin
  perform pg_temp.fala('caixa@t.com', 'select 1');
  perform public.app_conta_receber_parcial('kR', array['R'], 'Dinheiro', 30, '[]', 'Ana', 97012);
  select id into k from public.tab_conta_parciais where chave = 'kR';
  update public.tab_caixa_mov set criado_em = t - interval '30 seconds' where id = (select caixa_mov_id from public.tab_conta_parciais where id = k);
  v := public.app_conta_fechar_com_parciais(array[k], array['R'], '[{"forma":"Dinheiro","valor":100}]', 0, 0, true, null, null, 'interno', false, 97012);
  update public.tab_caixa_mov set criado_em = t where loja_id = 9701 and criado_em = now();
  update public.tab_pagamentos set criado_em = t where id = (v ->> 'pagamento_id')::bigint;
  insert into pg values ('R', (v ->> 'pagamento_id')::bigint);
end $$;
select pg_temp.igual('troco sobre o parcial', pg_temp.corrige('gestora@t.com', 'R', 2, 'Dinheiro', 97002), 'ERRO correcao_troco_em_pagamento_parcial');

-- ── Conferência ──
select pg_temp.igual('caixa aberto não se confere', pg_temp.fala('gestora@t.com', $$select public.app_tesouraria_contar(97011, '00000000-0000-0000-0000-000000000001', '{"Dinheiro": 1}')::text$$), 'ERRO tesouraria_caixa_aberto');
update public.tab_caixas set status = 'fechado', fechado_em = now(), valor_fechamento = 160, valor_esperado = 160, diferenca = 0, valores_informados = '{"Dinheiro": 160, "PIX": 130}', codigo_conferencia = 'FC-97011-01', tesouraria_status = 'pendente' where id = 97011;
create function pg_temp.lista(p boolean) returns jsonb language sql as $$ select pg_temp.fala('gestora@t.com', format('select public.app_tesouraria_caixas(9701, %L)::text', p))::jsonb $$;
select pg_temp.vale('a lista não traz nenhum valor', (pg_temp.lista(false) #> '{caixas,0}') @> '{"id": 97011, "contagens": 0, "resultado": null}' and pg_temp.lista(false)::text !~ '160|esperad|informad|diferen');
select pg_temp.igual('formas a contar', pg_temp.lista(false) #>> '{caixas,0,formas}', '["Dinheiro", "Convênio", "Crédito", "PIX"]');
select pg_temp.igual('resultado antes de contar', pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_resultado(97011)::text'), 'ERRO tesouraria_conte_antes');
select pg_temp.igual('concluir antes de contar', pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_concluir(97011, 1, 100)::text'), 'ERRO tesouraria_conte_antes');
select pg_temp.igual('operador não conta', pg_temp.fala('caixa@t.com', $$select public.app_tesouraria_contar(97011, '00000000-0000-0000-0000-000000000001', '{"Dinheiro": 1}')::text$$), 'ERRO tesouraria_caixa_nao_encontrado');
select pg_temp.igual('operador não marca conferido pela API', pg_temp.fala('caixa@t.com', $$update public.tab_caixas set tesouraria_status = 'conferido' where id = 97011 returning id::text$$), 'ERRO tesouraria_so_pela_funcao');
select pg_temp.igual('nem a gestora', pg_temp.fala('gestora@t.com', $$update public.tab_caixas set tesouraria_status = 'conferido' where id = 97011 returning id::text$$), 'ERRO tesouraria_so_pela_funcao');
create function pg_temp.conta(p_n int, p jsonb) returns text language sql as $$ select pg_temp.fala('gestora@t.com', format('select public.app_tesouraria_contar(97011, %L, %L)::text', lpad(p_n::text, 32, '0'), p)) $$;
select pg_temp.igual('valor negativo', pg_temp.conta(1, '{"Dinheiro": -1}'), 'ERRO tesouraria_contagem_invalida');
select pg_temp.igual('texto no lugar do valor', pg_temp.conta(1, '{"Dinheiro": "10"}'), 'ERRO tesouraria_contagem_invalida');
select pg_temp.igual('vazia', pg_temp.conta(1, '{}'), 'ERRO tesouraria_contagem_invalida');
create temp table r on commit drop as select pg_temp.conta(1, '{"Dinheiro": 110, "Crédito": 280, "PIX": 130}')::jsonb as j;
select pg_temp.igual('conta e só então mostra', (select string_agg(f ->> 'forma' || ' ' || (f ->> 'esperado') || '/' || coalesce(f ->> 'informado', '-') || '/' || (f ->> 'contado'), ', ' order by n)
  from r, jsonb_array_elements(j -> 'formas') with ordinality x(f, n)), 'Dinheiro 110.00/160.00/110.00, Crédito 260.00/-/280.00, PIX 130.00/130.00/130.00');
select pg_temp.igual('repetir o clique não conta de novo', pg_temp.conta(1, '{"Dinheiro": 110, "Crédito": 280, "PIX": 130}')::jsonb ->> 'contagens', '1');
select pg_temp.igual('nem finge que gravou outro valor', pg_temp.conta(1, '{"Dinheiro": 5}'), 'ERRO tesouraria_contagem_ja_gravada');
select pg_temp.vale('vendas do caixa com o motivo do que não corrige', (select count(*) = 6 and count(*) filter (where v #>> '{parcelas,0,motivo}' = 'recebida_em_outro_caixa') = 1 from r, jsonb_array_elements(j -> 'vendas') v));
select pg_temp.igual('concluir com diferença sem justificar', pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_concluir(97011, 1, 100)::text'), 'ERRO tesouraria_justifique_a_diferenca');
-- Aparece uma venda de 20 lançada em PIX que foi no crédito: corrigir com o caixa fechado e pendente.
select pg_temp.vende('F', 20, '[{"forma":"PIX","valor":20}]', 97012);
update public.tab_caixa_mov set caixa_id = 97011 where criado_em = (select criado_em from public.tab_pagamentos where id = pg_temp.pag('F'));
select pg_temp.vale('corrige com o caixa fechado', pg_temp.corrige('gestora@t.com', 'F', 1, 'PIX', 97003)::jsonb @> '{"caixaId": 97011}');
select pg_temp.igual('fechamento do operador não é reescrito', (select valor_esperado || ' ' || valor_fechamento || ' ' || diferenca from public.tab_caixas where id = 97011), '160.00 160.00 0.00');
select pg_temp.vale('nova contagem', pg_temp.conta(2, '{"Dinheiro": 110, "Crédito": 280, "PIX": 130}')::jsonb @> '{"contagens": 2}');
select pg_temp.igual('concluir sobre contagem que já mudou', pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_concluir(97011, 1, 150)::text'), 'ERRO tesouraria_contagem_mudou');
select pg_temp.vale('bateu: conclui sem justificar', pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_concluir(97011, 2, 150)::text')::jsonb @> '{"situacao": "conferido", "proximoFundo": 150, "conferidoPor": "Gestora"}');
select pg_temp.vale('sai dos pendentes e vai para os conferidos', pg_temp.lista(false) -> 'caixas' = '[]' and pg_temp.lista(true) #> '{caixas,0,resultado}' @> '{"bateu": true, "diferenca": 0}');
select pg_temp.igual('conferido não corrige', pg_temp.corrige('gestora@t.com', 'F', 1, 'Crédito', 97002), 'ERRO correcao_caixa_ja_conferido');
select pg_temp.igual('conferido não conta', pg_temp.conta(3, '{"Dinheiro": 1}'), 'ERRO tesouraria_ja_conferida');
select pg_temp.igual('reabrir sem motivo', pg_temp.fala('gestora@t.com', $$select public.app_tesouraria_reabrir(97011, 'x')::text$$), 'ERRO tesouraria_motivo_obrigatorio');
select pg_temp.igual('reabrir', pg_temp.fala('gestora@t.com', $$select public.app_tesouraria_reabrir(97011, 'Contei errado')::text$$), '{"ok": true}');
select pg_temp.vale('troca entre formas não passa como certo', pg_temp.conta(4, '{"Dinheiro": 110, "Crédito": 290, "PIX": 120}') is not null
  and pg_temp.fala('gestora@t.com', 'select public.app_tesouraria_concluir(97011, 3, 150)::text') = 'ERRO tesouraria_justifique_a_diferenca');
select pg_temp.vale('com justificativa', pg_temp.fala('gestora@t.com', $$select public.app_tesouraria_concluir(97011, 3, 150, 'Falta comprovante')::text$$)::jsonb @> '{"situacao": "conferido", "justificativa": "Falta comprovante"}');
select pg_temp.vale('e não bateu', pg_temp.lista(true) #> '{caixas,0,resultado}' @> '{"bateu": false, "diferenca": 0}');
select pg_temp.igual('auditoria da conferência', (select string_agg(acao, ' ' order by id) from public.tab_auditoria where loja_id = 9701 and entidade = 'caixa' and entidade_id = 97011),
  'tesouraria_contar tesouraria_contar conferir_tesouraria reabrir_tesouraria tesouraria_contar conferir_tesouraria');

-- Estorno depois da correção devolve pela forma certa e trava nova correção
update public.tab_caixas set status = 'fechado' where id <> 97012 and loja_id = 9701;
select pg_temp.fala('gestora@t.com', 'select 1');
select pg_temp.igual('estorno pela forma corrigida', (public.app_venda_estornar((select id from public.tab_venda where pagamento_id = pg_temp.pag('B')), 'Cliente devolveu toda a compra') #>> '{resumo,caixa}'), '[{"forma": "PIX", "valor": 80.00}]');
select pg_temp.igual('estornada não corrige', pg_temp.corrige('gestora@t.com', 'B', 1, 'PIX', 97001), 'ERRO correcao_venda_estornada');
do $$ begin -- com a 398, a taxa passa a ser a da forma corrigida
  if to_regclass('public.tab_forma_recebimento') is not null then
    perform pg_temp.vale('valores cobrados leem a forma corrigida', pg_temp.fala('gestora@t.com', 'select public.app_valores_cobrados(9701)::text') is not null);
  end if;
end $$;

-- ── Achados da revisão ──
insert into public.tab_caixas (id, loja_id, status, valor_abertura) overriding system value values (97013, 9701, 'aberto', 0);
insert into public.tab_formas_pagamento (id, loja_id, nome, tipo, permite_troco, ativo) overriding system value values (97008, 9701, 'Vale', 'outro', true, true);
create function pg_temp.caixa(p bigint) returns text language sql as $$ select string_agg(key || '=' || value, ' ' order by key) from jsonb_each_text(public.app_pp_caixa_por_forma(p)) where value::numeric <> 0 $$;
-- O troco está em outra parcela, e a forma nova também dá troco
select pg_temp.vende('V1', 90, '[{"forma":"Crédito","valor":40},{"forma":"Vale","valor":60}]', 97013);
select pg_temp.vale('crédito vira dinheiro', pg_temp.corrige('gestora@t.com', 'V1', 1, 'Crédito', 97001)::jsonb @> '{"valor": 40}');
select pg_temp.igual('caixa', pg_temp.caixa(97013), 'Dinheiro=40.00 Vale=50.00');
select pg_temp.fala('gestora@t.com', 'select 1');
do $$ declare r text; begin -- a 394 acrescentou o caixa à função
  execute format('select public.app_pp_estorno_plano(%s%s) ->> ''caixa''', (select id from public.tab_venda where pagamento_id = pg_temp.pag('V1')),
                 case when to_regprocedure('public.app_pp_estorno_plano(bigint,bigint)') is not null then ', 97013' else '' end) into r;
  perform pg_temp.igual('estorno igual ao caixa', r, '[{"forma": "Dinheiro", "valor": 40.00}, {"forma": "Vale", "valor": 50.00}]');
end $$;
select pg_temp.vende('V2', 60, '[{"forma":"PIX","valor":10},{"forma":"Dinheiro","valor":100}]', 97013);
select pg_temp.vale('PIX vira dinheiro', pg_temp.corrige('gestora@t.com', 'V2', 1, 'PIX', 97001)::jsonb @> '{"valor": 10}');
select pg_temp.vale('e dá para voltar atrás', pg_temp.corrige('gestora@t.com', 'V2', 1, 'Dinheiro', 97002)::jsonb @> '{"valor": 10}');
select pg_temp.igual('como estava antes, com o troco', (select antes ->> 'troco' || ' ' || (antes #>> '{parcelas,1,valor}') from public.tab_pagamento_correcao where pagamento_id = pg_temp.pag('V2') order by id limit 1), '50.00 100');
-- Convênio cuja forma foi renomeada depois da venda
insert into public.tab_empresas_convenio (id, loja_id, razao_social, cnpj) overriding system value values (97801, 9701, 'Empresa', '11222333000181');
select pg_temp.vende('V3', 5, '[{"forma":"Fiado antigo","valor":5}]', 97012);
insert into public.tab_lancamentos (loja_id, data, descricao, tipo, valor, status, pagamento_id, empresa_convenio_id) values (9701, current_date, 'Convênio', 'receita', 5, 'pendente', pg_temp.pag('V3'), 97801);
select pg_temp.igual('convênio com a forma renomeada', pg_temp.corrige('gestora@t.com', 'V3', 1, 'Fiado antigo', 97002), 'ERRO correcao_forma_convenio');
-- Dinheiro com outro nome no cadastro: uma linha só, na contagem e no sistema
update public.tab_formas_pagamento set nome = 'Dinheiro Loja' where id = 97001;
update public.tab_caixas set status = 'fechado', fechado_em = now(), valores_informados = '{"Dinheiro": 90}' where id = 97013;
select pg_temp.igual('uma linha de dinheiro para contar', (select c ->> 'formas' from jsonb_array_elements(pg_temp.lista(false) -> 'caixas') c where c ->> 'id' = '97013'), '["Dinheiro Loja", "Convênio", "Crédito", "PIX", "Vale"]');
select pg_temp.igual('e uma no sistema', pg_temp.caixa(97013), 'Dinheiro Loja=90.00 PIX=10.00 Vale=50.00');
-- Caixa que só devolveu em uma forma: espera zero, não um valor negativo
insert into public.tab_caixas (id, loja_id, status, valor_abertura) overriding system value values (97014, 9701, 'aberto', 0);
insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao) values (9701, 97014, 'estorno', 60, 'Estorno PIX · Mesa 1');
select pg_temp.igual('estorno de outro dia', public.app_pp_caixa_por_forma(97014) ->> 'PIX', '0');
do $$ begin raise notice 'TUDO OK 400-401'; end $$;
rollback;
