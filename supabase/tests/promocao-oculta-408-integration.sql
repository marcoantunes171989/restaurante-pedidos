-- Teste da 408 em Postgres local descartável (nunca em HML/PROD).
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/promocao-oculta-408-integration.sql
-- Com a trava de manutenção: acrescente  -v trava=hml  (corpo real de HML, 162 + 382)  ou  -v trava=169
-- (executar a partir da raiz do repositório)
\set ON_ERROR_STOP on
\if :{?trava}
\else
  \set trava nao
\endif
set client_min_messages = warning;

do $$ begin
  if to_regclass('public.tab_pedidos') is not null then raise exception 'Só para banco local vazio. Nada foi feito.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;

create table public.tab_lojas (id bigint, ativo boolean, licenca_bloqueada boolean, modo_uso text, config_externo jsonb, funcionamento jsonb, prefixo text, nome text);
create table public.tab_produtos (id bigint, loja_id bigint, nome text, preco numeric, preco_promocional numeric, ativo boolean, disponivel boolean, visivel_qr boolean, visivel_externo boolean, categoria text, categoria_id bigint, adicionais jsonb, ingredientes text[]);
create table public.tab_promocoes (id bigint, loja_id bigint, ativo boolean, tipo text, data_inicio date, data_fim date, dias_semana jsonb, hora_inicio time, hora_fim time, produto_ids jsonb, produto_id bigint, categoria_id bigint, desconto_percent numeric, desconto_valor numeric,
  mostrar_cardapio boolean not null default true, mostrar_tablet boolean not null default true);
create table public.tab_categorias (id bigint, loja_id bigint, nome text);
create table public.tab_grupos_opcoes (id bigint, loja_id bigint, produto_id bigint, nome text, ativo boolean, min_select int, max_select int, obrigatorio boolean);
create table public.tab_opcoes (id bigint, grupo_id bigint, loja_id bigint, nome text, preco_delta numeric, ativo boolean);
create table public.tab_mesas (id bigint, loja_id bigint, numero int, nome text, ativo boolean, permite_qr boolean);
create table public.tab_pedidos (id text primary key, mesa text, comanda text, cliente text, cliente_telefone text, status text, status_pagamento text, itens jsonb, loja_id bigint, pagamento_forma text, pagamento_momento text, pagamento_troco_para numeric);
insert into public.tab_lojas values (1, true, false, 'ambos', '{}', '{}', 'A', 'A'), (2, true, false, 'ambos', '{}', '{}', 'B', 'B');
insert into public.tab_categorias values (5, 1, 'Lanches');
insert into public.tab_produtos (id, loja_id, nome, preco, ativo, disponivel, visivel_qr, visivel_externo, categoria, categoria_id, adicionais, ingredientes) values
  (10, 1, 'Burger', 25, true, true, true, true, 'Lanches', 5, '[{"nome":"Bacon","preco":4}]', '{}'),
  (11, 1, 'Refri', 8, true, true, true, true, 'Bebidas', null, '[]', '{}'),
  (12, 1, 'Buffet kg', 79.90, true, true, true, true, 'Buffet', null, '[]', '{}'),
  (20, 2, 'Burger', 25, true, true, true, true, 'Lanches', null, '[]', '{}');
insert into public.tab_grupos_opcoes values (1, 1, 10, 'Tamanho', true, 0, 1, false);
insert into public.tab_opcoes values (7, 1, 1, 'Grande', 6, true);

\i supabase/migrations/166_pub_criar_pedido_v2_prod_exact.sql
\i supabase/migrations/382_madrugada_so_do_turno_de_ontem.sql
\i supabase/migrations/217_preco_do_pedido_no_servidor.sql

create temp table modo as select :'trava' <> 'nao' as trava, :'trava' as qual,
  case :'trava' when 'hml' then 'a59943f5b5b8dc6bb67b6189ee1737be' when '169' then 'b270d0b4c296240ae8ba76b0aba75d39' else '87c72c22e01e0c28f6b24e778efbd619' end as corpo;
do $$
declare
  m record;
  v_def text := pg_get_functiondef('public.pub_criar_pedido_v2'::regproc);
  v_guard constant text := E'  perform public.app_assert_business_write_allowed(null, null);\n';
begin
  select * into m from modo;
  if m.trava then
    create function public.app_assert_business_write_allowed(uuid, text) returns void language sql as 'select';
    if m.qual = 'hml' then
      execute replace(replace(v_def, E'\n\n', E'\n'), E'\nbegin\n  -- ── Loja ─',
        E'\nbegin\n  -- PDB-I2D1 write fence guard (migration 162)\n' || v_guard || '  -- ── Loja ─');
    else
      execute replace(v_def, E'\nbegin\n\n  -- ── Loja ─',
        E'\nbegin\n  -- PDB-I2D1 write fence guard (migration 169: guard da 162 reaplicado sobre o corpo PROD-exact da 166)\n' || v_guard || E'\n  -- ── Loja ─');
    end if;
    execute format('create function public.app_db_release_write_coverage_probe() returns text language sql as %L', format('select %L::text', m.corpo));
  end if;
  -- O md5 garante que o corpo em teste é o do ambiente, byte a byte.
  if (select md5(prosrc) from pg_proc where proname = 'pub_criar_pedido_v2') <> m.corpo then raise exception 'corpo de partida não é o esperado'; end if;
end $$;

-- Preço unitário que o banco grava (ou o motivo da recusa) para os itens pedidos, como o cardápio e o robô pedem.
create function pg_temp.grava(p_itens jsonb, p_loja bigint default 1, p_canal text default 'externo') returns text language plpgsql as $$
declare v_id text;
begin
  if p_canal = 'externo' then
    v_id := public.pub_criar_pedido_v2(p_loja, 'externo', p_itens, p_comanda => 'EXT-990000', p_cliente => 'Ana',
      p_telefone => '18999990000', p_tipo_entrega => 'retirada', p_forma_pagamento_id => 'pix');
  else
    v_id := public.pub_criar_pedido_v2(p_loja, 'interno', p_itens, p_mesa_numero => 3, p_mesa_id => 3, p_comanda => 'A-9900', p_cliente => 'Ana');
  end if;
  return (select string_agg((e ->> 'price')::numeric(10,2)::text, ' + ' order by n) from public.tab_pedidos p, jsonb_array_elements(p.itens) with ordinality x(e, n) where p.id = v_id);
exception when others then
  return sqlerrm;
end $$;
create function pg_temp.confere(nome text, obtido text, esperado text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  raise notice 'ok - %', nome;
end $$;
-- Deixa só esta promoção na loja 1 (20% no Burger, visível), com os ajustes pedidos.
create function pg_temp.promo(p jsonb default '{}') returns void language plpgsql as $$
begin
  delete from public.tab_promocoes where loja_id = 1;
  insert into public.tab_promocoes select * from jsonb_populate_record(null::public.tab_promocoes,
    '{"id":1,"loja_id":1,"ativo":true,"tipo":"percentual","produto_ids":[10],"desconto_percent":20,"mostrar_cardapio":true,"mostrar_tablet":true}'::jsonb || p);
end $$;
insert into public.tab_mesas values (3, 1, 3, 'Mesa 3', true, true);
\set burger '''[{"productId":10,"quantity":1}]'''
set client_min_messages = notice;

-- ── Antes da 408: o defeito ─────────────────────────────────
select pg_temp.promo('{"mostrar_cardapio":false}');
select pg_temp.confere('antes: oculta no cardápio (tela 25,00) era gravada a 20,00', pg_temp.grava(:burger), '20.00');
select pg_temp.promo('{"tipo":"combo","produto_ids":[10,11],"desconto_percent":null,"desconto_valor":22,"mostrar_cardapio":false}');
select pg_temp.confere('antes: combo oculto era aceito', pg_temp.grava('[{"productId":10,"quantity":1,"comboPromoId":1},{"productId":11,"quantity":1,"comboPromoId":1}]'), '16.67 + 5.33');

create temp table antes as select p.oid, p.proacl::text, p.prosecdef, p.proconfig::text, p.proowner, md5(p.prosrc) as corpo from pg_proc p where p.proname = 'pub_criar_pedido_v2';

\i supabase/migrations/408_promocao_oculta_fora_do_pedido.sql
create temp table depois as select md5(prosrc) as corpo from pg_proc where proname = 'pub_criar_pedido_v2';
\i supabase/migrations/408_promocao_oculta_fora_do_pedido.sql
select pg_temp.confere('rodar de novo não muda nada', (select md5(prosrc) from pg_proc where proname = 'pub_criar_pedido_v2'), (select corpo from depois));
select pg_temp.confere('uma só função, com permissões, dono, definer e search_path preservados',
  (select count(*)::text from antes a join pg_proc p using (oid) where (p.proacl::text, p.prosecdef, p.proconfig::text, p.proowner) is not distinct from (a.proacl, a.prosecdef, a.proconfig, a.proowner)
     and (select count(*) from pg_proc where proname = 'pub_criar_pedido_v2') = 1), '1');

-- ── Oculta: preço cheio, como na tela ───────────────────────
select pg_temp.promo('{"mostrar_cardapio":false}');
select pg_temp.confere('oculta no cardápio, visível no tablet: preço cheio', pg_temp.grava(:burger), '25.00');
select pg_temp.confere('oculta: preço cheio também no QR da mesa', pg_temp.grava(:burger, 1, 'interno'), '25.00');
select pg_temp.confere('oculta: adicional e opção somam sobre o preço cheio', pg_temp.grava('[{"productId":10,"quantity":2,"extraIngredients":["Bacon"],"optionIds":[7]}]'), '35.00');
select pg_temp.promo('{"mostrar_cardapio":false,"mostrar_tablet":false}');
select pg_temp.confere('oculta nos dois canais: preço cheio', pg_temp.grava(:burger), '25.00');
select pg_temp.promo('{"mostrar_cardapio":false,"produto_ids":[],"categoria_id":5}');
select pg_temp.confere('oculta por categoria: preço cheio', pg_temp.grava(:burger), '25.00');
select pg_temp.promo('{"mostrar_cardapio":false,"produto_ids":[],"tipo":"valor","desconto_percent":null,"desconto_valor":5}');
select pg_temp.confere('oculta geral em reais: preço cheio', pg_temp.grava(:burger), '25.00');

-- ── Visível continua valendo ────────────────────────────────
select pg_temp.promo();
select pg_temp.confere('visível: com desconto', pg_temp.grava(:burger), '20.00');
select pg_temp.confere('visível: com desconto no QR da mesa', pg_temp.grava(:burger, 1, 'interno'), '20.00');
select pg_temp.confere('visível: adicional e opção não têm desconto', pg_temp.grava('[{"productId":10,"quantity":1,"extraIngredients":["Bacon"],"optionIds":[7]}]'), '30.00');
select pg_temp.confere('visível: produto fora da promoção não muda', pg_temp.grava('[{"productId":11,"quantity":1}]'), '8.00');
select pg_temp.promo('{"mostrar_tablet":false}');
select pg_temp.confere('visível só no cardápio: com desconto', pg_temp.grava(:burger), '20.00');
insert into public.tab_promocoes (id, loja_id, ativo, tipo, produto_ids, desconto_percent, mostrar_cardapio) values (2, 1, true, 'percentual', '[10]', 50, false);
select pg_temp.confere('visível de 20% com oculta de 50%: vale a visível', pg_temp.grava(:burger), '20.00');

-- ── Vigência ────────────────────────────────────────────────
create temp table relogio as select (now() at time zone 'America/Sao_Paulo') as agora;
select pg_temp.promo(jsonb_build_object('data_fim', agora::date - 1)) from relogio;
select pg_temp.confere('vencida: preço cheio', pg_temp.grava(:burger), '25.00');
select pg_temp.promo(jsonb_build_object('data_inicio', agora::date + 1)) from relogio;
select pg_temp.confere('ainda não começou: preço cheio', pg_temp.grava(:burger), '25.00');
select pg_temp.promo(jsonb_build_object('dias_semana', jsonb_build_array(extract(dow from agora)::int))) from relogio;
select pg_temp.confere('dia da semana certo: com desconto', pg_temp.grava(:burger), '20.00');
select pg_temp.promo(jsonb_build_object('dias_semana', jsonb_build_array((extract(dow from agora)::int + 3) % 7))) from relogio;
select pg_temp.confere('outro dia da semana: preço cheio', pg_temp.grava(:burger), '25.00');
select pg_temp.promo('{"hora_inicio":"00:00","hora_fim":"23:59"}');
select pg_temp.confere('dentro do horário: com desconto', pg_temp.grava(:burger), '20.00');
select pg_temp.promo(case when extract(hour from agora) >= 12 then '{"hora_inicio":"00:00","hora_fim":"01:00"}'::jsonb else '{"hora_inicio":"22:00","hora_fim":"23:00"}' end) from relogio;
select pg_temp.confere('fora do horário: preço cheio', pg_temp.grava(:burger), '25.00');
select pg_temp.promo('{"ativo":false}');
select pg_temp.confere('pausada: preço cheio', pg_temp.grava(:burger), '25.00');

-- ── Item já no carrinho quando a promoção é ocultada (T-019) ─
select pg_temp.promo();
select pg_temp.confere('carrinho: pedido com a promoção à vista', pg_temp.grava(:burger), '20.00');
create temp table primeiro as select id from public.tab_pedidos where (itens -> 0 ->> 'price')::numeric = 20 limit 1;
update public.tab_promocoes set mostrar_cardapio = false where id = 1 and loja_id = 1;
select pg_temp.confere('carrinho: ocultada, vale o preço que a tela confere antes do envio', pg_temp.grava('[{"productId":10,"quantity":1,"price":20}]'), '25.00');
select pg_temp.confere('carrinho: o pedido já gravado não é recalculado', (select count(*)::text from public.tab_pedidos where id = (select id from primeiro) and (itens -> 0 ->> 'price')::numeric = 20), '1');
\set combo '''[{"productId":10,"quantity":1,"comboPromoId":1},{"productId":11,"quantity":1,"comboPromoId":1}]'''
select pg_temp.promo('{"tipo":"combo","produto_ids":[10,11],"desconto_percent":null,"desconto_valor":22}');
select pg_temp.confere('combo visível: preço fechado', pg_temp.grava(:combo), '16.67 + 5.33');
update public.tab_promocoes set mostrar_cardapio = false where id = 1 and loja_id = 1;
select pg_temp.confere('combo ocultado: recusado, como o encerrado', pg_temp.grava(:combo), 'PPV2: Combo inválido.');
select pg_temp.confere('combo ocultado: itens soltos pelo preço normal', pg_temp.grava('[{"productId":10,"quantity":1},{"productId":11,"quantity":1}]'), '25.00 + 8.00');

-- ── Duas lojas ──────────────────────────────────────────────
insert into public.tab_promocoes (id, loja_id, ativo, tipo, produto_ids, desconto_percent, mostrar_cardapio) values (90, 2, true, 'percentual', '[]', 10, true);
select pg_temp.promo('{"mostrar_cardapio":false}');
select pg_temp.confere('loja 2: a própria promoção visível vale', pg_temp.grava('[{"productId":20,"quantity":1}]', 2), '22.50');
select pg_temp.confere('loja 1: a promoção geral da loja 2 não vale', pg_temp.grava(:burger), '25.00');
update public.tab_promocoes set tipo = 'combo', produto_ids = '[10,11]', desconto_valor = 1 where id = 90;
select pg_temp.confere('loja 1: combo da loja 2 recusado', pg_temp.grava('[{"productId":10,"quantity":1,"comboPromoId":90},{"productId":11,"quantity":1,"comboPromoId":90}]'), 'PPV2: Combo inválido.');

-- ── Por peso ────────────────────────────────────────────────
select pg_temp.confere('por peso: o cardápio segue recusando quantidade quebrada', pg_temp.grava('[{"productId":12,"quantity":0.642}]'), 'PPV2: Item inválido.');

-- ── Tablet e caixa (logados) não mudam: a trava 217 segue igual ─
create function pg_temp.logado(p_item jsonb) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  insert into public.tab_pedidos (id, loja_id, itens) values (gen_random_uuid()::text, 1, jsonb_build_array(p_item));
  perform set_config('request.jwt.claims', '', true);
  return 'aceito';
exception when others then
  perform set_config('request.jwt.claims', '', true);
  return sqlerrm;
end $$;
select pg_temp.confere('tablet: promoção oculta só no cardápio vale no tablet', pg_temp.logado('{"productId":10,"name":"Burger","price":20,"quantity":1}'), 'aceito');
select pg_temp.confere('caixa: preço cheio aceito', pg_temp.logado('{"productId":10,"name":"Burger","price":25,"quantity":1}'), 'aceito');
select pg_temp.confere('caixa: item por peso aceito', pg_temp.logado('{"productId":12,"name":"Buffet kg","price":79.90,"quantity":0.642}'), 'aceito');
select pg_temp.confere('tablet: preço inventado recusado', pg_temp.logado('{"productId":10,"name":"Burger","price":1,"quantity":1}'), 'item_preco_abaixo_do_cadastro');

-- ── Desfazer por extenso, refazer e corpo desconhecido ──────
\i supabase/manual/408_desfazer_corpo_completo.sql
select pg_temp.confere('desfazer: corpo anterior exato e permissões iguais',
  (select count(*)::text from antes a join pg_proc p using (oid) where md5(p.prosrc) = a.corpo and p.proacl::text = a.proacl and p.proowner = a.proowner and p.prosecdef), '1');
select pg_temp.confere('desfazer: volta a aplicar a oculta', pg_temp.grava(:burger), '20.00');
\i supabase/migrations/408_promocao_oculta_fora_do_pedido.sql
select pg_temp.confere('refazer: preço cheio', pg_temp.grava(:burger), '25.00');
select pg_temp.confere('conferência de cobertura acompanha o corpo',
  case when (select trava from modo) then (select (position((select corpo from depois) in prosrc) > 0)::text from pg_proc where proname = 'app_db_release_write_coverage_probe') else 'true' end, 'true');
select 'TUDO CERTO: 408' as resultado;
