-- Teste da 393 em Postgres local descartável (nunca em HML/PROD), com as migrations reais do caixa.
-- Vale até a 393: com a 403 o suprimento pede PIN e é coberto por caixa-suprimento-403-integration.sql.
-- psql -v ON_ERROR_STOP=1 -d <base vazia> -f supabase/tests/caixa-fechamento-393-integration.sql   (raiz do repositório)
\set ON_ERROR_STOP on
set client_min_messages = warning;
do $$ begin
  if to_regclass('public.tab_pedidos') is not null then raise exception 'Este teste é só para um banco local vazio. Nada foi feito.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if;
end $$;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
grant usage on schema public, auth, extensions to anon, authenticated;
create table public.tab_lojas (id bigint primary key);
create table public.tab_usuarios (id bigint primary key, nome text, email text, loja_id bigint, ativo boolean,
  super_admin boolean, perfil text, ids_acesso text[], pin_supervisor_hash text);
create table public.tab_autorizadores_caixa (id bigint primary key, loja_id bigint, nome text, cargo text, ativo boolean, pin_hash text, cartao_hash text);
create table public.tab_pedidos (id text primary key, loja_id bigint);
create table public.tab_auditoria (id bigint generated always as identity primary key, loja_id bigint, usuario_id bigint,
  usuario_nome text, usuario_email text, acao text not null, entidade text, entidade_id bigint, dados jsonb, nivel_risco text, origem text);
create function public.app_caller_email() returns text language sql stable as $$ select nullif(current_setting('t.email', true), '') $$;
create function public.app_usuario_id() returns bigint language sql stable security definer as $$ select id from public.tab_usuarios where email = public.app_caller_email() $$;
create function public.app_loja_id() returns bigint language sql stable security definer as $$ select loja_id from public.tab_usuarios where email = public.app_caller_email() $$;
create function public.app_is_super() returns boolean language sql stable as $$ select false $$;
create function public.app_pode_receber_pagamento(p bigint) returns boolean language sql stable security definer as $$
  select exists (select 1 from public.tab_usuarios u where u.email = public.app_caller_email() and u.ativo and u.loja_id = p and u.ids_acesso && array['admin', 'cashier']) $$;
create function public.app_caixa_cancelar_conta(p_pedido_ids text[], p_motivo text, p_pin text)
returns jsonb language plpgsql as $$ begin raise exception 'pin_supervisor_invalido'; end $$;
create function public.app_conta_estornar_parcial(p_id bigint, p_pin text, p_caixa_id bigint default null)
returns jsonb language plpgsql as $$ begin raise exception 'pin_invalido'; end $$;

\i supabase/migrations/042_caixa.sql
\i supabase/migrations/266_operador_caixa.sql
\i supabase/migrations/277_caixa_fechamento_cego.sql
\i supabase/migrations/278_caixa_conferencia_tesouraria.sql
\i supabase/migrations/357_pin_supervisor_parametro.sql
\i supabase/migrations/358_pin_cancelamento_obrigatorio_padrao.sql
\i supabase/migrations/359_caixa_fechado_em_hora_do_servidor.sql
\i supabase/migrations/360_caixa_controle_financeiro_pdv_operador.sql
drop policy "tab_caixas_all" on public.tab_caixas; drop policy "tab_caixa_mov_all" on public.tab_caixa_mov;
create policy rls_loja_tab_caixas on public.tab_caixas for all using (loja_id = public.app_loja_id()) with check (loja_id = public.app_loja_id());
create policy rls_loja_tab_caixa_mov on public.tab_caixa_mov for all using (loja_id = public.app_loja_id()) with check (loja_id = public.app_loja_id());
grant select, insert, update on public.tab_caixas to authenticated; grant select, insert on public.tab_caixa_mov to authenticated;
\i supabase/migrations/378_pin_supervisor_exige_login_e_limita.sql
\i supabase/migrations/379_caixa_so_quem_opera_e_fechado_imutavel.sql
\i supabase/migrations/380_sangria_suprimento_no_servidor.sql
\i supabase/migrations/393_fechamento_no_servidor.sql
-- Segunda execução: tem de ser repetível.
\i supabase/migrations/393_fechamento_no_servidor.sql

insert into public.tab_lojas (id, exigir_pin_supervisor) values (1, true), (2, true);
insert into public.tab_usuarios values
  (10, 'Sup', 'sup@t', 1, true, false, 'Gestor', '{admin}', extensions.crypt('4321', extensions.gen_salt('bf', 4))),
  (11, 'Op',  'op@t',  1, true, false, 'Caixa', '{cashier}', null),
  (12, 'Op Dois', 'op2@t', 2, true, false, 'Caixa', '{cashier}', null),
  (13, 'Garçom', 'garcom@t', 1, true, false, 'Garçom', '{op_waiter}', null),
  (14, 'Op B', 'opb@t', 1, true, false, 'Caixa', '{cashier}', null);

create function public.t_confere(nome text, obtido text, esperado text) returns text language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: esperado %, veio %', nome, esperado, obtido; end if;
  return 'ok  ' || nome;
end $$;
create function public.t_res(r jsonb) returns text language sql as $$
  select case when r ->> 'ok' = 'true' then case when r ->> 'repetido' = 'true' then 'repetido' else 'ok' end else coalesce(r ->> 'erro', r ->> 'code') end $$;
create function public.t_direto(comando text) returns text language plpgsql as $$
begin execute comando; return 'ok'; exception when others then return case when sqlstate = '42501' then 'recusado' else sqlerrm end; end $$;
create function public.t_login(p text) returns void language sql as $$
  select set_config('t.uid', case when p = '' then '' else md5(p)::uuid::text end, false), set_config('t.email', p, false) $$;

-- Dois caixas abertos na loja 1 e um na loja 2.
set role authenticated;
select public.t_login('op@t');
select public.t_confere('abertura em nome de outro vira do logado', public.t_direto($c$insert into public.tab_caixas (loja_id, valor_abertura, aberto_por) values (1, 100, 10)$c$), 'ok');
select public.t_confere('segundo caixa aberto na mesma loja', public.t_direto($c$insert into public.tab_caixas (loja_id, valor_abertura) values (1, 50)$c$), 'ok');
select public.t_confere('abertura negativa', public.t_direto($c$insert into public.tab_caixas (loja_id, valor_abertura) values (1, -5)$c$), 'caixa_abertura_invalida');
select public.t_confere('abertura já fechada', public.t_direto($c$insert into public.tab_caixas (loja_id, status, valor_fechamento) values (1, 'fechado', 10)$c$), 'caixa_abertura_invalida');
select public.t_login('op2@t');
select public.t_confere('caixa da loja 2', public.t_direto($c$insert into public.tab_caixas (loja_id, valor_abertura) values (2, 100)$c$), 'ok');
reset role;
select public.t_confere('quem abriu', (select string_agg(loja_id || ':' || aberto_por, ' ' order by id) from public.tab_caixas), '1:11 1:11 2:12');

-- Repetição de lançamento.
set role authenticated;
select public.t_login('op@t');
select public.t_confere('suprimento com chave', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 40, 'troco', null, 'k1')), 'ok');
select public.t_confere('mesma chave não lança de novo', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 40, 'troco', null, 'k1')), 'repetido');
select public.t_confere('mesma chave com outro valor', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 41, 'troco', null, 'k1')), 'DUPLICATE_KEY');
select public.t_confere('mesma chave em outro caixa é outro lançamento', public.t_res(public.app_caixa_movimentar(2, 'suprimento', 7, 'troco', null, 'k1')), 'ok');
select public.t_confere('sem chave continua valendo (app antigo)', public.t_res(public.app_caixa_movimentar(p_caixa_id => 1, p_tipo => 'suprimento', p_valor => 10, p_descricao => 'troco', p_pin => null)), 'ok');
select public.t_confere('sangria com PIN', public.t_res(public.app_caixa_movimentar(1, 'sangria', 20, 'cofre', '4321', 'k2')), 'ok');
select public.t_confere('acima da gaveta', public.t_res(public.app_caixa_movimentar(1, 'sangria', 999, 'cofre', '4321', 'k3')), 'NOT_ENOUGH_CASH');
select public.t_login('opb@t');
select public.t_confere('chave de outro usuário', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 40, 'troco', null, 'k1')), 'DUPLICATE_KEY');
select public.t_login('op@t');
select public.t_confere('venda direta não usa chave', public.t_direto($c$insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, chave) values (1, 1, 'venda', 1, 'k9')$c$), 'recusado');
insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao) values
  (1, 1, 'venda', 30.55, 'Venda Dinheiro · Mesa 1'), (1, 1, 'venda', 500, 'Venda PIX · Mesa 2'), (1, 2, 'venda', 5, 'Venda Dinheiro · Balcão');
reset role;
insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao) values (1, 1, 'estorno', 10, 'Estorno Dinheiro · Mesa 1');
-- Caixa 1: 100 + 40 + 10 - 20 + 30,55 - 10 = 150,55. Caixa 2: 50 + 7 + 5 = 62.

-- Alteração direta com o caixa aberto.
set role authenticated;
select public.t_confere('direto: muda o valor de abertura', public.t_direto('update public.tab_caixas set valor_abertura = 1 where id = 1'), 'caixa_so_pela_funcao');
select public.t_confere('direto: fecha', public.t_direto($c$update public.tab_caixas set status = 'fechado', valor_fechamento = 0, valor_esperado = 0, diferenca = 0 where id = 1$c$), 'caixa_so_pela_funcao');

-- Recusas do fechamento.
select public.t_login('');
select public.t_confere('sem login', public.t_res(public.app_caixa_fechar(1, 100, null, null, null, '4321')), 'FORBIDDEN');
select public.t_login('garcom@t');
select public.t_confere('sem acesso ao caixa', public.t_res(public.app_caixa_fechar(1, 100, null, null, null, '4321')), 'CASH_NOT_FOUND');
select public.t_login('op2@t');
select public.t_confere('outra loja', public.t_res(public.app_caixa_fechar(1, 100, null, null, null, '4321')), 'CASH_NOT_FOUND');
select public.t_login('op@t');
select public.t_confere('valor nulo', public.t_res(public.app_caixa_fechar(1, null, null, null, null, '4321')), 'INVALID_VALUE');
select public.t_confere('valor negativo', public.t_res(public.app_caixa_fechar(1, -1, null, null, null, '4321')), 'INVALID_VALUE');
select public.t_confere('NaN', public.t_res(public.app_caixa_fechar(1, 'NaN', null, null, null, '4321')), 'INVALID_VALUE');
select public.t_confere('informado negativo', public.t_res(public.app_caixa_fechar(1, 100, '{"Pix": -3}', null, null, '4321')), 'INVALID_VALUE');
select public.t_confere('informado que não é número', public.t_res(public.app_caixa_fechar(1, 100, '{"Pix": "x"}', null, null, '4321')), 'INVALID_VALUE');
select public.t_confere('sem PIN', public.t_res(public.app_caixa_fechar(1, 100)), 'INVALID_INPUT');
select public.t_confere('PIN errado', public.t_res(public.app_caixa_fechar(1, 100, null, null, null, '0000')), 'INVALID_PIN');
select public.t_confere('operador que não existe na loja', public.t_res(public.app_caixa_fechar(1, 100, null, 999, null, '4321')), 'operador_invalido');
reset role;
select public.t_confere('nada fechou e o erro de PIN ficou contado',
  (select count(*) from public.tab_caixas where status = 'aberto') || '/' || (select count(*) from public.tab_pin_tentativas), '3/1');

-- Fechamento.
set role authenticated;
select public.t_confere('fecha o caixa 1', public.t_res(public.app_caixa_fechar(1, 150, '{"Dinheiro": 150, "Pix": 500}', null, null, '4321')), 'ok');
select public.t_confere('repetir o mesmo fechamento', public.t_res(public.app_caixa_fechar(1, 150, null, null, null, '4321')), 'repetido');
select public.t_confere('outro valor depois de fechado', public.t_res(public.app_caixa_fechar(1, 151, null, null, null, '4321')), 'CASH_CLOSED');
select public.t_login('opb@t');
select public.t_confere('outro aparelho não sobrescreve', public.t_res(public.app_caixa_fechar(1, 150, null, null, null, '4321')), 'CASH_CLOSED');
select public.t_login('op@t');
select public.t_confere('repetir sangria já gravada, com o caixa fechado', public.t_res(public.app_caixa_movimentar(1, 'sangria', 20, 'cofre', '4321', 'k2')), 'repetido');
select public.t_confere('lançamento novo em caixa fechado', public.t_res(public.app_caixa_movimentar(1, 'suprimento', 20, 'x', null, 'k5')), 'CASH_CLOSED');
select public.t_confere('direto: reabrir', public.t_direto($c$update public.tab_caixas set status = 'aberto' where id = 1$c$), 'caixa_ja_fechado');
select public.t_confere('direto: tesouraria confere', public.t_direto($c$update public.tab_caixas set tesouraria_status = 'conferido', proximo_fundo_troco = 100 where id = 1$c$), 'ok');
reset role;
select public.t_confere('esperado, diferença e autoria',
  (select concat_ws('/', status, valor_fechamento, valor_esperado, diferenca, fechado_por, fechamento_autorizado_por_id, fechamento_autorizado_por_nome, fechamento_fonte, codigo_conferencia, valores_informados ->> 'Pix') from public.tab_caixas where id = 1),
  'fechado/150.00/150.55/-0.55/11/10/Sup/supervisor/FC-0001-01/500');
select public.t_confere('o outro caixa da loja segue aberto', (select status from public.tab_caixas where id = 2), 'aberto');
select public.t_confere('auditoria uma vez só',
  (select string_agg(concat_ws('/', entidade_id, usuario_id, dados ->> 'esperado', dados ->> 'autorizadoPor'), ' ') from public.tab_auditoria where acao = 'fechar_caixa'), '1/11/150.55/Sup');

-- Loja que não exige PIN: fecha em nome de quem está logado. Gaveta zerada é aceita.
update public.tab_lojas set exigir_pin_supervisor = false where id = 1;
set role authenticated;
select public.t_confere('caixa 2 sem PIN, contado zero', public.t_res(public.app_caixa_fechar(2, 0)), 'ok');
reset role;
select public.t_confere('caixa 2', (select concat_ws('/', valor_esperado, diferenca, fechamento_autorizado_por_id, fechamento_fonte) from public.tab_caixas where id = 2), '62.00/-62.00/11/sem_pin');

-- Controle financeiro ligado (360): operador e senha continuam exigidos.
insert into public.tab_pdvs (loja_id, codigo, nome) values (1, 'P1', 'PDV 1');
insert into public.tab_caixa_politica (loja_id, controla) values (1, true);
insert into public.tab_operadores_caixa (loja_id, nome, codigo, senha_nova) values (1, 'Ana', '01', 'segredo');
set role authenticated;
select public.t_confere('abre com PDV e senha', public.t_direto($c$insert into public.tab_caixas (loja_id, valor_abertura, pdv_id, operador_abertura_id, senha_operador) values (1, 10, 1, 1, 'segredo')$c$), 'ok');
select public.t_confere('fecha sem operador', public.t_res(public.app_caixa_fechar((select max(id) from public.tab_caixas), 10)), 'operador_invalido');
select public.t_confere('fecha com senha errada', public.t_res(public.app_caixa_fechar((select max(id) from public.tab_caixas), 10, null, 1, 'errada')), 'operador_senha_incorreta');
select public.t_confere('fecha com senha certa', public.t_res(public.app_caixa_fechar((select max(id) from public.tab_caixas), 10, null, 1, 'segredo')), 'ok');
reset role;
select public.t_confere('senha nunca fica gravada', (select count(*)::text from public.tab_caixas where senha_operador is not null), '0');
set role anon;
select public.t_confere('visitante não fecha', public.t_direto('select public.app_caixa_fechar(3, 100)'), 'recusado');
reset role;
