-- Teste da 407 em Postgres local descartável (nunca em HML/PROD). Roda antes o teste da 399, que prepara a base.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/fornecedores-407-integration.sql   (a partir da raiz do projeto)
-- Usa psql e o `sed` do sistema para rodar o bloco Rollback da própria migration.
\i supabase/tests/series-399-integration.sql
set client_min_messages = warning;
-- No lugar da função da 326: só o bloqueio de tela.
create table public.tab_loja_liberacoes (loja_id bigint, alvo text);
create function public.app_tela_bloqueada(p_loja_id bigint, p_tela text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.tab_loja_liberacoes where loja_id = p_loja_id and alvo = p_tela) $$;
select setval(pg_get_serial_sequence('public.tab_lancamentos', 'id'), 5000);  -- a base usa números fixos
insert into public.tab_usuarios (id, nome, email, loja_id, ativo, super_admin, perfil, ids_acesso) values
  (91, 'Gerente', 'gerente@t', 1, true, false, 'Gerente', '{cashier}'), (92, 'Saiu', 'inativa@t', 1, false, false, 'gestor', '{admin}'), (93, 'Bia', 'bia@t', 1, true, false, 'gestor', '{admin}');
create temp table antes407 as select md5(string_agg(to_jsonb(t)::text, '|' order by id)) m from public.tab_lancamentos t;
create temp table corpos as select proname, md5(regexp_replace(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')) m from pg_proc
 where proname in ('app_pp_serie_gerar', 'app_lancamento_serie_criar', 'app_lancamento_serie_alterar', 'app_pp_lancamento_auditar');
\i supabase/migrations/407_fornecedores.sql
\i supabase/migrations/407_fornecedores.sql
set client_min_messages = notice;
select pg_temp.confere('aplicar duas vezes não muda conta', (select ((select m from antes407) = md5(string_agg((to_jsonb(t) - 'fornecedor_id')::text, '|' order by id)))::text from public.tab_lancamentos t), 'true');

create function pg_temp.salvar(p_email text, p_loja bigint, p_id bigint, p jsonb, p_hora text default null) returns text language sql as
$$ select pg_temp.fala(p_email, format('select public.app_fornecedor_salvar(%L, %L, %L, %L)::text', p_loja, p_id, p, p_hora)) $$;
create function pg_temp.ativar(p_email text, p_loja bigint, p_id bigint, p_ativo boolean, p_hora text) returns text language sql as
$$ select pg_temp.fala(p_email, format('select public.app_fornecedor_ativar(%L, %L, %L, %L)::text', p_loja, p_id, p_ativo, p_hora)) $$;
create function pg_temp.lista(p_email text, p_loja bigint) returns text language sql as $$ select pg_temp.fala(p_email, format('select public.app_fornecedores(%L)::text', p_loja)) $$;
create function pg_temp.id(p_nome text) returns bigint language sql as $$ select id from public.tab_fornecedores where nome = p_nome order by id limit 1 $$;
create function pg_temp.hora(p_id bigint) returns text language sql as $$ select to_jsonb(atualizado_em) #>> '{}' from public.tab_fornecedores where id = p_id $$;  -- texto, como o app recebe
create function pg_temp.auds() returns bigint language sql as $$ select count(*) from public.tab_auditoria $$;

-- Cadastro
select pg_temp.confere('cria e devolve', (pg_temp.salvar('gestora@t', 1, null, '{"nome":"  Distribuidora   Exemplo ","telefone":"(18) 99999-1234","email":"ana@exemplo.com","contato":"João"}')::jsonb - 'atualizadoEm' - 'id')::text,
  '{"nome": "Distribuidora Exemplo", "ativo": true, "email": "ana@exemplo.com", "contato": "João", "telefone": "(18) 99999-1234", "documento": null, "observacao": null}');
select pg_temp.confere('auditoria mascarada', (select usuario_nome || ' ' || acao || ' ' || dados::text from public.tab_auditoria where entidade = 'fornecedor'),
  'Ana criar {"nome": "Distribuidora Exemplo", "email": "a***@exemplo.com", "contato": "João", "telefone": "***34"}');
select pg_temp.confere('clique duplo devolve o mesmo', (pg_temp.salvar('gestora@t', 1, null, '{"nome":"distribuidora exemplo"}')::jsonb ->> 'jaExistia') || ' ' || (select count(*) from public.tab_fornecedores) || ' ' || (select count(*) from public.tab_auditoria where entidade = 'fornecedor'), 'true 1 1');
select pg_temp.confere('nome curto', pg_temp.salvar('gestora@t', 1, null, '{"nome":" a "}'), 'fornecedor_nome_curto');
select pg_temp.confere('nome só com espaço invisível', pg_temp.salvar('gestora@t', 1, null, jsonb_build_object('nome', U&'\200B\200B\00A0')), 'fornecedor_nome_curto');
select pg_temp.confere('campo longo demais', pg_temp.salvar('gestora@t', 1, null, jsonb_build_object('nome', 'Longo', 'contato', repeat('x', 81))), 'fornecedor_dados_invalidos');

-- Documento
select pg_temp.confere('dígitos conferidos', (select string_agg(public.app_pp_documento_valido(d)::text, ' ' order by n) from unnest(array['52998224725', '11222333000181', '12ABC34501DE35', '52998224724', '11222333000180', '12ABC34501DE36', '11111111111', '123', '']) with ordinality x(d, n)),
  'true true true false false false false false false');
select pg_temp.confere('CNPJ com letras é gravado inteiro', pg_temp.salvar('gestora@t', 1, null, '{"nome":"Frigorífico","documento":"12.abc.345/01de-35"}')::jsonb ->> 'documento', '12ABC34501DE35');
select pg_temp.confere('N dígito errado', pg_temp.salvar('gestora@t', 1, null, '{"nome":"Outro","documento":"12.ABC.345/01DE-36"}'), 'fornecedor_documento_invalido');
select pg_temp.confere('mesmo documento, outro nome: devolve o que existe', pg_temp.salvar('gestora@t', 1, null, '{"nome":"Frigo","documento":"12ABC34501DE35"}')::jsonb ->> 'nome', 'Frigorífico');
select pg_temp.confere('filial: mesmo nome, documentos diferentes', coalesce(pg_temp.salvar('gestora@t', 1, null, '{"nome":"Frigorífico","documento":"11222333000181"}')::jsonb ->> 'jaExistia', 'novo'), 'novo');
select pg_temp.confere('N editar para nome repetido', pg_temp.salvar('gestora@t', 1, pg_temp.id('Frigorífico'), '{"nome":"DISTRIBUIDORA EXEMPLO"}', pg_temp.hora(pg_temp.id('Frigorífico'))), 'fornecedor_repetido');
select pg_temp.confere('N tirar o documento da filial', pg_temp.salvar('gestora@t', 1, pg_temp.id('Frigorífico'), '{"documento":""}', pg_temp.hora(pg_temp.id('Frigorífico'))), 'fornecedor_repetido');

-- Completar cadastro
select pg_temp.confere('mesmo nome, com documento: devolve o sem documento e a hora',
  (select concat_ws(' ', r ->> 'jaExistia', coalesce(r ->> 'documento', 'sem'), (r ->> 'atualizadoEm') = pg_temp.hora(pg_temp.id('Distribuidora Exemplo'))) from (select pg_temp.salvar('gestora@t', 1, null, '{"nome":"Distribuidora Exemplo","documento":"52998224725"}')::jsonb r) x), 'true sem t');
create temp table au as select pg_temp.auds() n;
select pg_temp.confere('N completar com documento de outro', pg_temp.salvar('gestora@t', 1, pg_temp.id('Distribuidora Exemplo'), '{"documento":"12ABC34501DE35","completar":true}', pg_temp.hora(pg_temp.id('Distribuidora Exemplo'))), 'fornecedor_repetido');
select pg_temp.confere('N sem a hora', pg_temp.salvar('gestora@t', 1, pg_temp.id('Distribuidora Exemplo'), '{"documento":"52998224725"}'), 'fornecedor_alterado_por_outro');
select pg_temp.confere('N inativar sem a hora', pg_temp.ativar('gestora@t', 1, pg_temp.id('Distribuidora Exemplo'), false, null), 'fornecedor_alterado_por_outro');
select pg_temp.confere('nada gravado nem auditado', (select coalesce(documento, 'sem') || ' ' || ativo from public.tab_fornecedores where id = pg_temp.id('Distribuidora Exemplo')) || ' ' || (pg_temp.auds() = (select n from au)), 'sem true true');
create temp table h1 as select pg_temp.hora(pg_temp.id('Distribuidora Exemplo')) h;
select pg_temp.confere('completa e mantém o resto', (select concat_ws(' ', r ->> 'documento', r ->> 'telefone', r ->> 'contato') from (select pg_temp.salvar('gestora@t', 1, pg_temp.id('Distribuidora Exemplo'), '{"documento":"529.982.247-25","completar":true}', (select h from h1))::jsonb r) x), '52998224725 (18) 99999-1234 João');
select pg_temp.confere('auditoria só com o que mudou', (select dados_anteriores::text || dados_novos::text from public.tab_auditoria where entidade = 'fornecedor' order by id desc limit 1), '{"documento": null}{"documento": "***25"}');
update au set n = pg_temp.auds();
select pg_temp.confere('clique duplo no salvar: já está como pedido', (pg_temp.salvar('gestora@t', 1, pg_temp.id('Distribuidora Exemplo'), '{"documento":"52998224725","completar":true}', (select h from h1))::jsonb ->> 'documento') || ' ' || (pg_temp.auds() = (select n from au)), '52998224725 true');

-- Duas pessoas no mesmo cadastro
select pg_temp.confere('N a segunda a salvar é recusada', pg_temp.salvar('bia@t', 1, pg_temp.id('Distribuidora Exemplo'), '{"telefone":"1"}', (select h from h1)), 'fornecedor_alterado_por_outro');
select pg_temp.confere('N a segunda a inativar', pg_temp.ativar('bia@t', 1, pg_temp.id('Distribuidora Exemplo'), false, (select h from h1)), 'fornecedor_alterado_por_outro');
select pg_temp.confere('fica o dado da primeira', (select telefone || ' ' || ativo from public.tab_fornecedores where id = pg_temp.id('Distribuidora Exemplo')), '(18) 99999-1234 true');
select pg_temp.confere('com a hora certa passa', pg_temp.salvar('bia@t', 1, pg_temp.id('Distribuidora Exemplo'), '{"telefone":"(18) 98888-1234","observacao":""}', pg_temp.hora(pg_temp.id('Distribuidora Exemplo')))::jsonb ->> 'telefone', '(18) 98888-1234');
select pg_temp.confere('máscara igual ainda registra a troca', (select dados_anteriores::text || dados_novos::text from public.tab_auditoria order by id desc limit 1), '{"telefone": "***34"}{"telefone": "***34"}');

-- Inativar, reativar
select pg_temp.confere('cria outro', pg_temp.salvar('gestora@t', 1, null, '{"nome":"Parado"}')::jsonb ->> 'nome', 'Parado');
select pg_temp.confere('inativa', pg_temp.ativar('gestora@t', 1, pg_temp.id('Parado'), false, pg_temp.hora(pg_temp.id('Parado')))::jsonb ->> 'ativo', 'false');
select pg_temp.confere('repetir não audita', pg_temp.ativar('gestora@t', 1, pg_temp.id('Parado'), false, null)::jsonb ->> 'ativo' || (select count(*) from public.tab_auditoria where acao = 'inativar'), 'false1');
select pg_temp.confere('N completar inativo', pg_temp.salvar('gestora@t', 1, pg_temp.id('Parado'), '{"documento":"11444777000161","completar":true}', pg_temp.hora(pg_temp.id('Parado'))), 'fornecedor_inativo');
select pg_temp.confere('criar repetido de inativo diz que está inativo', (select concat_ws(' ', r ->> 'jaExistia', r ->> 'ativo') from (select pg_temp.salvar('gestora@t', 1, null, '{"nome":"parado"}')::jsonb r) x), 'true false');
select pg_temp.confere('reativa', (pg_temp.ativar('gestora@t', 1, pg_temp.id('Parado'), true, pg_temp.hora(pg_temp.id('Parado')))::jsonb ->> 'ativo'), 'true');
select pg_temp.confere('reativar na Auditoria', (select acao || ' ' || (dados ->> 'nome') from public.tab_auditoria order by id desc limit 1), 'reativar Parado');
select pg_temp.confere('e inativa de novo', pg_temp.ativar('gestora@t', 1, pg_temp.id('Parado'), false, pg_temp.hora(pg_temp.id('Parado')))::jsonb ->> 'ativo', 'false');

-- Quem pode: nenhuma recusa grava nem audita
select pg_temp.confere('fornecedor da outra loja', pg_temp.salvar('outra@t', 2, null, '{"nome":"Da outra"}')::jsonb ->> 'nome', 'Da outra');
select pg_temp.confere('uma parcelada', (pg_temp.criar('gestora@t', 101, pg_temp.d('{}')) = pg_temp.serie(101)::text)::text, 'true');
create function pg_temp.cinco(p_email text, p_loja bigint) returns text language sql as $$
  select string_agg(distinct left(coalesce(r, 'passou'), 24), ',') from unnest(array[
    pg_temp.lista(p_email, p_loja), pg_temp.salvar(p_email, p_loja, null, '{"nome":"Invasor"}'), pg_temp.salvar(p_email, p_loja, pg_temp.id('Parado'), '{"nome":"Invasor"}', pg_temp.hora(pg_temp.id('Parado'))),
    pg_temp.ativar(p_email, p_loja, pg_temp.id('Parado'), true, pg_temp.hora(pg_temp.id('Parado'))),
    pg_temp.fala(p_email, format('select public.app_lancamento_serie_compras(%L)::text', p_loja)),
    pg_temp.fala(p_email, format('select public.app_lancamento_serie_compra_corrigir(%L, %s, %L, null)::text', p_loja, pg_temp.serie(101), '2026-12-10'))]) r $$;
create temp table foto as select pg_temp.auds() n, (select md5(string_agg(to_jsonb(f)::text, '|' order by id)) from public.tab_fornecedores f) m_forn, (select md5(string_agg(to_jsonb(s)::text, '|' order by id)) from public.tab_lancamento_serie s) m_serie;
select pg_temp.confere('N ' || e || ' nas cinco funções', pg_temp.cinco(e, 1), 'forbidden') from unnest(array['garcom@t', 'caixa@t', 'gerente@t', 'inativa@t', 'outra@t', 'ninguem@t', '']) e;
select pg_temp.confere('N loja vazia, até o administrador geral', pg_temp.cinco('super@t', null) || ' ' || pg_temp.cinco('gestora@t', null), 'forbidden forbidden');
select pg_temp.confere('N visitante não executa nenhuma', (select count(*) || ' ' || bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where proname in ('app_fornecedores', 'app_fornecedor_salvar', 'app_fornecedor_ativar', 'app_lancamento_serie_compras', 'app_lancamento_serie_compra_corrigir')), '5 false');
select pg_temp.confere('N função interna fechada ao usuário', (select coalesce(string_agg(proname, ','), 'nenhuma') from pg_proc p where pronamespace = 'public'::regnamespace and proname ~ '^app_pp_(fornecedor|documento_valido|data_da_compra|lancamento_fornecedor)' and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))), 'nenhuma');
-- A própria loja com o número alheio
select pg_temp.confere('N salvar com número alheio', pg_temp.salvar('outra@t', 2, pg_temp.id('Parado'), '{"nome":"Invasor"}', pg_temp.hora(pg_temp.id('Parado'))), 'fornecedor_invalido');
select pg_temp.confere('N ativar com número alheio', pg_temp.ativar('outra@t', 2, pg_temp.id('Parado'), true, pg_temp.hora(pg_temp.id('Parado'))), 'fornecedor_invalido');
select pg_temp.confere('N corrigir série alheia', pg_temp.fala('outra@t', format('select public.app_lancamento_serie_compra_corrigir(2, %s, %L, null)::text', pg_temp.serie(101), '2026-12-10')), 'serie_nao_encontrada');
select pg_temp.confere('N administrador geral com a loja errada', pg_temp.salvar('super@t', 2, pg_temp.id('Parado'), '{"nome":"Invasor"}', pg_temp.hora(pg_temp.id('Parado'))), 'fornecedor_invalido');
select pg_temp.confere('cada loja lê só os seus', (select string_agg(x ->> 'nome', ',') from jsonb_array_elements(pg_temp.lista('outra@t', 2)::jsonb -> 'fornecedores') x), 'Da outra');
insert into public.tab_loja_liberacoes values (1, 'contas-pagar');
select pg_temp.confere('N módulo bloqueado', pg_temp.cinco('gestora@t', 1), 'Este módulo não está lib');
delete from public.tab_loja_liberacoes;
create function public.app_assert_business_write_allowed(uuid, text) returns void language plpgsql as $$ begin raise exception 'MAINTENANCE_FENCE_ACTIVE'; end $$;  -- no lugar da função da 142
select pg_temp.confere('N manutenção', concat_ws(' ', pg_temp.salvar('gestora@t', 1, null, '{"nome":"Invasor"}'), pg_temp.ativar('gestora@t', 1, pg_temp.id('Parado'), true, pg_temp.hora(pg_temp.id('Parado'))),
  pg_temp.fala('gestora@t', format('select public.app_lancamento_serie_compra_corrigir(1, %s, %L, null)::text', pg_temp.serie(101), '2026-12-10'))), 'MAINTENANCE_FENCE_ACTIVE MAINTENANCE_FENCE_ACTIVE MAINTENANCE_FENCE_ACTIVE');
select pg_temp.confere('manutenção deixa ler', (pg_temp.lista('gestora@t', 1)::jsonb ->> 'vinculo'), 'true');
drop function public.app_assert_business_write_allowed(uuid, text);
select pg_temp.confere('nenhuma recusa gravou nem auditou', (select (n = pg_temp.auds())::text || ' ' || (m_forn = (select md5(string_agg(to_jsonb(f)::text, '|' order by id)) from public.tab_fornecedores f)) || ' ' || (m_serie = (select md5(string_agg(to_jsonb(s)::text, '|' order by id)) from public.tab_lancamento_serie s)) from foto), 'true true true');
select pg_temp.confere('N tabela fechada', concat_ws(' | ', pg_temp.fala('gestora@t', 'select count(*)::text from public.tab_fornecedores'), pg_temp.como('gestora@t', $q$insert into public.tab_fornecedores (loja_id, nome) values (1, 'Direto')$q$)), 'permission denied for table tab_fornecedores | permission denied for table tab_fornecedores');
-- A tabela está no tempo real, que aplica estas mesmas regras de leitura.
select pg_temp.confere('N garçom não lê fornecedor na Auditoria; a gestão lê', concat_ws(' ', pg_temp.fala('garcom@t', $q$select count(*)::text from public.tab_auditoria where entidade = 'fornecedor'$q$), pg_temp.fala('gestora@t', $q$select (count(*) > 3)::text from public.tab_auditoria where entidade = 'fornecedor'$q$)), '0 true');
select pg_temp.confere('N o app não forja registro (' || e || ')', (pg_temp.como('gestora@t', format('insert into public.tab_auditoria (loja_id, acao, entidade) values (1, %L, %L)', 'criar', e)) like '%row-level security%')::text, 'true') from unnest(array['fornecedor', 'Fornecedor ', 'fornecédor', U&'forn\0435cedor']) e;
select pg_temp.confere('outros registros seguem', pg_temp.como('gestora@t', $q$insert into public.tab_auditoria (loja_id, acao, entidade) values (1, 'criar', 'produto')$q$), 'linhas=1');

-- Fornecedor na conta
create function pg_temp.f(p int) returns text language sql as $$ select string_agg(coalesce((select left(f.nome, 6) from public.tab_fornecedores f where f.id = l.fornecedor_id), '-'), ' ' order by parcela) from public.tab_lancamentos l where serie_id = pg_temp.serie(p) $$;
create function pg_temp.up(p_id bigint, p_set text) returns text language sql as $$ select pg_temp.como('gestora@t', format('update public.tab_lancamentos set %s where id = %s', p_set, p_id)) $$;
create function pg_temp.comp(p int) returns text language sql as $$ select coalesce(data_compra::text, 'vazia') from public.tab_lancamento_serie where id = pg_temp.serie(p) $$;
create function pg_temp.par(p_nome text, p jsonb default '{}') returns jsonb language sql as $$ select pg_temp.d(jsonb_build_object('fornecedorId', pg_temp.id(p_nome)) || p) $$;
select pg_temp.confere('conta única', pg_temp.como('gestora@t', format($q$insert into public.tab_lancamentos (loja_id, descricao, tipo, valor, fornecedor_id) values (1, 'Bebidas', 'despesa', 10, %s)$q$, pg_temp.id('Distribuidora Exemplo'))), 'linhas=1');
select pg_temp.confere('auditoria da conta nova traz o nome', (select dados ->> 'fornecedor' from public.tab_auditoria order by id desc limit 1), 'Distribuidora Exemplo');
select pg_temp.confere('N inativo em conta nova', pg_temp.como('gestora@t', format($q$insert into public.tab_lancamentos (loja_id, descricao, tipo, valor, fornecedor_id) values (1, 'x', 'despesa', 10, %s)$q$, pg_temp.id('Parado'))), 'fornecedor_inativo');
select pg_temp.confere('N receita com fornecedor', pg_temp.como('gestora@t', format($q$insert into public.tab_lancamentos (loja_id, descricao, tipo, valor, fornecedor_id) values (1, 'x', 'receita', 10, %s)$q$, pg_temp.id('Distribuidora Exemplo'))), 'fornecedor_so_em_despesa');
select pg_temp.confere('N conta sem loja', pg_temp.como('super@t', format($q$insert into public.tab_lancamentos (loja_id, descricao, tipo, valor, fornecedor_id) values (null, 'x', 'despesa', 1, %s)$q$, pg_temp.id('Distribuidora Exemplo'))), 'fornecedor_invalido');
select pg_temp.confere('parcelada', (pg_temp.criar('gestora@t', 100, pg_temp.par('Distribuidora Exemplo', '{"dataCompra":"2026-12-20"}')) = pg_temp.serie(100)::text)::text || ' ' || pg_temp.f(100) || ' ' || pg_temp.comp(100), 'true Distri Distri Distri 2026-12-20');
select pg_temp.confere('reenvio igual', (pg_temp.criar('gestora@t', 100, pg_temp.par('Distribuidora Exemplo', '{"dataCompra":"2026-12-20"}')) = pg_temp.serie(100)::text)::text, 'true');
select pg_temp.confere('reenvio com outra compra ou fornecedor', pg_temp.criar('gestora@t', 100, pg_temp.par('Distribuidora Exemplo', '{"dataCompra":"2026-12-19"}')) || ' ' || pg_temp.criar('gestora@t', 100, pg_temp.par('Frigorífico', '{"dataCompra":"2026-12-20"}')), 'serie_ja_criada serie_ja_criada');
select pg_temp.confere('N série com ' || n, pg_temp.criar('gestora@t', 102, pg_temp.d(p)), r) from (values
  ('inativo', jsonb_build_object('fornecedorId', pg_temp.id('Parado')), 'fornecedor_inativo'), ('inexistente', '{"fornecedorId":99999}', 'fornecedor_invalido'),
  ('fornecedor de outra loja', jsonb_build_object('fornecedorId', pg_temp.id('Da outra')), 'fornecedor_invalido'), ('receita', jsonb_build_object('tipo', 'receita', 'fornecedorId', pg_temp.id('Frigorífico')), 'fornecedor_so_em_despesa'),
  ('compra futura', jsonb_build_object('dataCompra', pg_temp.h() + 1), 'serie_compra_futura'), ('compra antiga', jsonb_build_object('dataCompra', (pg_temp.h() - interval '5 years 1 day')::date), 'serie_compra_antiga'),
  ('compra em recorrente', '{"modo":"recorrente","dataCompra":"2026-12-20"}', 'serie_compra_so_parcelada'), ('compra em receita', '{"tipo":"receita","dataCompra":"2026-12-20"}', 'serie_compra_so_parcelada')) x(n, p, r);
select pg_temp.confere('nada sobrou das recusas', coalesce(pg_temp.serie(102)::text, 'nada'), 'nada');
select pg_temp.confere('data e fornecedor vazios valem como não informados', (pg_temp.criar('gestora@t', 105, pg_temp.d('{"dataCompra":"","fornecedorId":""}')) = pg_temp.serie(105)::text)::text || ' ' || pg_temp.comp(105) || ' ' || pg_temp.f(105), 'true vazia - - -');

-- Só esta conta; esta e as próximas
select pg_temp.confere('só a segunda troca', pg_temp.up(pg_temp.conta(100, 2), 'fornecedor_id = ' || pg_temp.id('Frigorífico')), 'linhas=1');
select pg_temp.confere('auditoria da troca', (select dados_anteriores ->> 'fornecedor' || ' > ' || (dados_novos ->> 'fornecedor') || ' ' || (dados ->> 'data_compra') from public.tab_auditoria order by id desc limit 1), 'Distribuidora Exemplo > Frigorífico 2026-12-20');
select pg_temp.confere('N vínculo com ' || n, pg_temp.up(pg_temp.conta(101, 1), 'fornecedor_id = ' || i), r) from (values ('inativo', pg_temp.id('Parado'), 'fornecedor_inativo'), ('outra loja', pg_temp.id('Da outra'), 'fornecedor_invalido'), ('inexistente', 99999::bigint, 'fornecedor_invalido')) x(n, i, r);
select pg_temp.confere('só o valor das próximas', pg_temp.alterar('gestora@t', pg_temp.conta(100, 1), '{"descricao":"Forno","valor":31,"vencimento":"2027-01-31"}') || ' ' || pg_temp.f(100), '3 Distri Frigor Distri');
select pg_temp.confere('mudar o vencimento não muda a compra', pg_temp.alterar('gestora@t', pg_temp.conta(100, 1), '{"descricao":"Forno","valor":31,"vencimento":"2027-01-10"}') || ' ' || pg_temp.comp(100) || ' ' || pg_temp.contas(100), '3 2026-12-20 1:10/01/27:31.00:pendente 2:10/02/27:31.00:pendente 3:10/03/27:31.00:pendente');
select pg_temp.confere('N alterar série para ' || n, pg_temp.alterar('gestora@t', pg_temp.conta(100, 1), jsonb_build_object('descricao', 'Forno', 'valor', 31, 'vencimento', '2027-01-10', 'fornecedorId', i)), r) from (values ('inativo', pg_temp.id('Parado'), 'fornecedor_inativo'), ('outra loja', pg_temp.id('Da outra'), 'fornecedor_invalido'), ('inexistente', 99999::bigint, 'fornecedor_invalido')) x(n, i, r);
select pg_temp.confere('conta vira receita e perde o fornecedor', pg_temp.up(pg_temp.conta(100, 3), $q$tipo = 'receita'$q$) || ' ' || pg_temp.f(100), 'linhas=1 Distri Frigor -');
select pg_temp.confere('e isso vai para a Auditoria', (select (dados_anteriores ->> 'fornecedor') || ' > ' || coalesce(dados_novos ->> 'fornecedor', 'vazio') from public.tab_auditoria order by id desc limit 1), 'Distribuidora Exemplo > vazio');
select pg_temp.confere('N nas próximas, a receita não recebe', pg_temp.alterar('gestora@t', pg_temp.conta(100, 1), jsonb_build_object('descricao', 'Forno', 'valor', 31, 'vencimento', '2027-01-10', 'fornecedorId', pg_temp.id('Frigorífico'))) || ' ' || pg_temp.f(100), '3 Frigor Frigor -');
select pg_temp.confere('N alterar a partir da receita', pg_temp.alterar('gestora@t', pg_temp.conta(100, 3), jsonb_build_object('descricao', 'Forno', 'valor', 31, 'vencimento', '2027-03-10', 'fornecedorId', pg_temp.id('Frigorífico'))), 'fornecedor_so_em_despesa');
select pg_temp.confere('N série de receita com uma conta que virou despesa não recebe', (pg_temp.criar('gestora@t', 106, pg_temp.d('{"tipo":"receita"}')) is not null)::text || ' ' || pg_temp.up(pg_temp.conta(106, 1), $q$tipo = 'despesa'$q$) || ' ' ||
  pg_temp.alterar('gestora@t', pg_temp.conta(106, 1), jsonb_build_object('descricao', 'Forno', 'valor', 31, 'vencimento', '2027-01-31', 'fornecedorId', pg_temp.id('Frigorífico'))) || ' ' || pg_temp.f(106), 'true linhas=1 3 Frigor - -');
select pg_temp.confere('tirar das próximas', pg_temp.alterar('gestora@t', pg_temp.conta(100, 2), '{"descricao":"Forno","valor":31,"vencimento":"2027-02-10","fornecedorId":null}') || ' ' || pg_temp.f(100), '2 Frigor - -');

-- Fornecedor inativado depois
select pg_temp.confere('inativa o Frigorífico', pg_temp.ativar('gestora@t', 1, pg_temp.id('Frigorífico'), false, pg_temp.hora(pg_temp.id('Frigorífico')))::jsonb ->> 'ativo', 'false');
select pg_temp.confere('editar conta com inativo mantém', pg_temp.up(pg_temp.conta(100, 1), format('valor = 30, fornecedor_id = %s', pg_temp.id('Frigorífico'))) || ' ' || pg_temp.f(100), 'linhas=1 Frigor - -');
select pg_temp.confere('baixa mantém', pg_temp.up(pg_temp.conta(100, 1), $q$status = 'pago', data_pagamento = pg_temp.h()$q$) || ' ' || pg_temp.f(100), 'linhas=1 Frigor - -');
select pg_temp.confere('N trocar em conta paga sem motivo', pg_temp.up(pg_temp.conta(100, 1), 'fornecedor_id = ' || pg_temp.id('Distribuidora Exemplo')), 'lancamento_motivo_da_alteracao');
select pg_temp.confere('com motivo passa', pg_temp.up(pg_temp.conta(100, 1), format($q$fornecedor_id = %s, motivo_alteracao = 'Nota trocada'$q$, pg_temp.id('Distribuidora Exemplo'))), 'linhas=1');
select pg_temp.confere('e o motivo fica na Auditoria', (select (dados_novos ->> 'fornecedor') || ' ' || (dados ->> 'motivo') from public.tab_auditoria order by id desc limit 1), 'Distribuidora Exemplo Nota trocada');
select pg_temp.confere('cancelar mantém', pg_temp.up(pg_temp.conta(100, 1), $q$status = 'cancelado', motivo_cancelamento = 'Em dobro', fornecedor_id = null$q$) || ' ' || pg_temp.f(100), 'linhas=1 Distri - -');

-- Recorrente mantém o fornecedor depois de 60 dias, mesmo inativo
select pg_temp.confere('semanal', (pg_temp.criar('gestora@t', 103, pg_temp.par('Distribuidora Exemplo', jsonb_build_object('modo', 'recorrente', 'intervalo', 'semanal', 'vencimento', pg_temp.h()))) = pg_temp.serie(103)::text)::text, 'true');
select pg_temp.confere('inativa a Distribuidora', pg_temp.ativar('gestora@t', 1, pg_temp.id('Distribuidora Exemplo'), false, pg_temp.hora(pg_temp.id('Distribuidora Exemplo')))::jsonb ->> 'ativo', 'false');
select pg_temp.confere('reenvio igual segue valendo', (pg_temp.criar('gestora@t', 103, pg_temp.par('Distribuidora Exemplo', jsonb_build_object('modo', 'recorrente', 'intervalo', 'semanal', 'vencimento', pg_temp.h()))) = pg_temp.serie(103)::text)::text, 'true');
update public.tab_lancamento_serie set ancora = ancora - 63 where id = pg_temp.serie(103);
select pg_temp.confere('nove semanas depois', pg_temp.fala('gestora@t', 'select public.app_lancamento_series_completar(1)::text'), '9');
select pg_temp.confere('todas com o fornecedor', (select bool_and(fornecedor_id = pg_temp.id('Distribuidora Exemplo'))::text from public.tab_lancamentos where serie_id = pg_temp.serie(103)), 'true');

-- Data da compra
create function pg_temp.cor(p_e text, p_d text, p_m text) returns text language sql as $$ select coalesce(nullif(pg_temp.fala(p_e, format('select public.app_lancamento_serie_compra_corrigir(1, %s, %L, %L)::text', pg_temp.serie(101), p_d, p_m)), ''), 'ok') $$;
select pg_temp.confere('baixa da primeira parcela', pg_temp.up(pg_temp.conta(101, 1), $q$status = 'pago', data_pagamento = pg_temp.h()$q$), 'linhas=1');
create temp table ct as select md5(string_agg(to_jsonb(t)::text, '|' order by id)) m from public.tab_lancamentos t;
select pg_temp.confere('informar a que faltava, sem motivo', pg_temp.cor('gestora@t', '2026-12-10', null) || ' ' || pg_temp.comp(101), 'ok 2026-12-10');
select pg_temp.confere('N outra pessoa informando junto: vale a primeira', pg_temp.cor('bia@t', '2026-12-11', null) || ' ' || pg_temp.comp(101), 'serie_motivo_da_data 2026-12-10');
select pg_temp.confere('N motivo curto', pg_temp.cor('gestora@t', '2026-12-11', ' a b c d '), 'serie_motivo_da_data');
select pg_temp.confere('N motivo com espaço invisível', pg_temp.cor('gestora@t', '2026-12-11', U&'nota\200B\200B\00A0'), 'serie_motivo_da_data');
select pg_temp.confere('N vazia, futura e antiga', concat_ws(' ', pg_temp.cor('gestora@t', null, 'Data da nota'), pg_temp.cor('gestora@t', (pg_temp.h() + 1)::text, 'Data da nota'), pg_temp.cor('gestora@t', '0202-12-11', 'Data da nota')), 'serie_compra_vazia serie_compra_futura serie_compra_antiga');
select pg_temp.confere('N recorrente não tem data da compra', pg_temp.fala('gestora@t', format('select public.app_lancamento_serie_compra_corrigir(1, %s, %L, null)::text', pg_temp.serie(103), '2026-12-10')), 'serie_compra_so_parcelada');
select pg_temp.confere('trocar com motivo', pg_temp.cor('gestora@t', '2026-12-11', 'Data da nota') || ' ' || pg_temp.comp(101), 'ok 2026-12-11');
select pg_temp.confere('auditoria da troca', (select usuario_nome || ' ' || entidade || ' ' || dados::text || dados_anteriores::text || dados_novos::text from public.tab_auditoria order by id desc limit 1), 'Ana lancamento {"motivo": "Data da nota", "descricao": "Forno"}{"data_compra": "2026-12-10"}{"data_compra": "2026-12-11"}');
update au set n = pg_temp.auds();
select pg_temp.confere('a mesma data outra vez não audita', pg_temp.cor('gestora@t', '2026-12-11', null) || ' ' || (pg_temp.auds() = (select n from au)), 'ok true');
select pg_temp.confere('nenhuma conta mudou, nem a paga', (select ((select m from ct) = md5(string_agg(to_jsonb(t)::text, '|' order by id)))::text from public.tab_lancamentos t), 'true');
select pg_temp.confere('lê as compras', pg_temp.fala('gestora@t', 'select public.app_lancamento_serie_compras(1)::text')::jsonb ->> pg_temp.serie(101)::text, '2026-12-11');

-- Site antigo: grava a linha inteira sem citar o fornecedor
select pg_temp.confere('N site antigo não apaga o vínculo', pg_temp.up((select id from public.tab_lancamentos where descricao = 'Bebidas'), $q$descricao = 'Bebidas', valor = 12, tipo = 'despesa', categoria = 'Insumos'$q$) || ' ' || (select (fornecedor_id is not null)::text from public.tab_lancamentos where descricao = 'Bebidas'), 'linhas=1 true');

-- Desfazer duas vezes e aplicar de novo
create temp table v0 as select (select md5(string_agg(id || ':' || fornecedor_id, ',' order by id)) from public.tab_lancamentos) m_conta, (select md5(string_agg(to_jsonb(f)::text, ',' order by id)) from public.tab_fornecedores f) m_forn;
create function pg_temp.igual() returns text language sql as $$ select ((select md5(string_agg(id || ':' || fornecedor_id, ',' order by id)) from public.tab_lancamentos) = m_conta and (select md5(string_agg(to_jsonb(f)::text, ',' order by id)) from public.tab_fornecedores f) = m_forn)::text from v0 $$;
\! (echo '\\set ON_ERROR_STOP on'; echo 'begin;'; sed -n '/^-- Rollback:/,$p' supabase/migrations/407_fornecedores.sql | sed '1d;/═/d;s/^-- \{0,1\}//'; echo 'commit;') > /tmp/desfazer-407.sql
\i /tmp/desfazer-407.sql
\i /tmp/desfazer-407.sql
select pg_temp.confere('os corpos da 390 e da 399 voltaram', (select count(*)::text from corpos c join pg_proc p using (proname) where md5(regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')) = c.m), '4');
select pg_temp.confere('as cinco funções saíram; os dados ficam', pg_temp.lista('gestora@t', 1) || ' ' || pg_temp.igual(), 'function public.app_fornecedores(unknown) does not exist true');
select pg_temp.confere('desfeita, a série nasce sem fornecedor', pg_temp.fala('gestora@t', format('select public.app_lancamento_serie_criar(1, %L, %L)::text', lpad('104', 32, '0'), pg_temp.d('{"dataCompra":"2026-12-20"}'))) || ' ' || pg_temp.f(104), pg_temp.serie(104) || ' - - -');
select pg_temp.confere('conta ligada ainda edita', pg_temp.up(pg_temp.conta(103, 1), 'valor = 9'), 'linhas=1');
update public.tab_lancamento_serie set ancora = ancora - 14 where id = pg_temp.serie(103);
select pg_temp.confere('a recorrente gera duas sem fornecedor', pg_temp.fala('gestora@t', 'select public.app_lancamento_series_completar(1)::text'), '2');
set client_min_messages = warning;
\o /tmp/conferencia-407.txt
\i supabase/migrations/407_fornecedores.sql
\o
set client_min_messages = notice;
create temp table saida (n int generated always as identity, linha text);
\copy saida (linha) from '/tmp/conferencia-407.txt' with (format csv, delimiter E'\x01', quote E'\x02')
select pg_temp.confere('a conferência lista as duas', (select count(*)::text from saida where linha like '%Distribuidora Exemplo%'), '2');
select pg_temp.confere('reaplicada mantém os vínculos', pg_temp.igual() || ' ' || (pg_temp.lista('gestora@t', 1)::jsonb ->> 'vinculo'), 'true true');

-- 399 aplicada por cima: o app fica sabendo; a 407 de novo resolve
set client_min_messages = warning;
\i supabase/migrations/399_contas_parceladas_e_recorrentes.sql
set client_min_messages = notice;
select pg_temp.confere('399 por cima desliga o vínculo', pg_temp.lista('gestora@t', 1)::jsonb ->> 'vinculo', 'false');
set client_min_messages = warning;
\i supabase/migrations/407_fornecedores.sql
set client_min_messages = notice;
select pg_temp.confere('e a 407 liga de novo', pg_temp.lista('gestora@t', 1)::jsonb ->> 'vinculo', 'true');

-- Apagar a empresa no banco (manutenção)
create function pg_temp.apagar() returns text language plpgsql as $$ begin delete from public.tab_lojas where id = 1; raise exception 'apagou'; exception when others then return sqlerrm; end $$;
select pg_temp.confere('apagar a loja não falha', pg_temp.apagar(), 'apagou');

-- Precheck: para diante de função mudada por outra frente, mesmo citando fornecedor, e aceita só fim de linha do Windows
do $$ declare v text; begin
  select replace(pg_get_functiondef('public.app_pp_serie_gerar(bigint)'::regprocedure), E'\n', E'\r\n') into v; execute v;
end $$;
set client_min_messages = warning;
\i supabase/migrations/407_fornecedores.sql
do $$ declare v text; begin
  select replace(pg_get_functiondef('public.app_pp_serie_gerar(bigint)'::regprocedure), 'return v_criou;', 'perform 1; return v_criou; /* outra frente, cita fornecedor_id */') into v; execute v;
end $$;
create temp table outra as select prosrc from pg_proc where proname = 'app_pp_serie_gerar';
\! sed -n '/^do \$pre\$/,/^\$pre\$;/p' supabase/migrations/407_fornecedores.sql > /tmp/precheck-407.sql
\echo 'O próximo ERROR é esperado: precheck 407, app_pp_serie_gerar.'
\set ON_ERROR_STOP off
\i /tmp/precheck-407.sql
\echo parou: :SQLSTATE
select pg_temp.confere('N o precheck para a migration', :'LAST_ERROR_MESSAGE', 'precheck 407: app_pp_serie_gerar foi mudada por outra migration. Nada foi alterado.');
\set ON_ERROR_STOP on
set client_min_messages = notice;
select pg_temp.confere('N a função da outra frente ficou', (select (p.prosrc = o.prosrc)::text from pg_proc p, outra o where p.proname = 'app_pp_serie_gerar'), 'true');
\echo 'TUDO OK 407'
