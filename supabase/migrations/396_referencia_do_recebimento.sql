-- ════════════════════════════════════════════════════════════
--  396 — Referência em todo recebimento e pagamento parcial sem controle de caixa
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Aplicar só com autorização do Marco, primeiro em HML.
--
--  Antes: o recebimento não tinha número próprio (o do comprovante existia só na tela), e a
--  loja sem controle de caixa não conseguia receber pagamento parcial (caixa_invalido).
--
--  Agora:
--   * todo recebimento gravado, parcial ou final, ganha uma referência por loja
--     (REC-000001, REC-000002...), criada pelo banco, em ordem e sem pular número.
--     Venda recusada não gasta número. Um número faltando indica registro apagado;
--   * a referência não pode ser escolhida nem alterada por ninguém;
--   * o pagamento guarda também em qual caixa entrou (em branco = sem caixa);
--   * loja com "controla o caixa = Não" recebe e estorna parcial sem caixa. Loja que
--     controla, ou que ainda não definiu, continua exigindo caixa aberto;
--   * o histórico de vendas acha a venda pela referência, e o detalhe mostra a referência,
--     o caixa e quem autorizou desconto acima do limite (395).
--  Recebimentos anteriores não são alterados: ficam sem referência.
--  Decisão do Marco em 26/12/2026: todo recebimento com referência, para auditoria.
--
--  As funções de recebimento e de histórico são ajustadas nas versões instaladas.
--  Requer 324, 329, 360, 394 e 395; idempotente. Pode entrar antes ou depois do app.
--
--  Desfazer: bloco "Rollback" no fim. As referências já gravadas ficam.
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_pp_caixa_unico_aberto(bigint)') is null or to_regclass('public.tab_ajuste_autorizado') is null
     or to_regclass('public.tab_conta_parciais') is null or to_regclass('public.tab_caixa_politica') is null then
    raise exception 'precheck 396: aplique antes as migrations 324, 329, 360, 394 e 395.';
  end if;
end;
$pre$;

create table if not exists public.tab_recebimento_numero (
  loja_id bigint primary key references public.tab_lojas(id) on delete cascade,
  ultimo  bigint not null default 0
);
alter table public.tab_recebimento_numero enable row level security;
revoke all on public.tab_recebimento_numero from public, anon, authenticated;

alter table public.tab_pagamentos     add column if not exists referencia text;
alter table public.tab_pagamentos     add column if not exists caixa_id bigint;
alter table public.tab_conta_parciais add column if not exists referencia text;
create unique index if not exists idx_pagamentos_referencia on public.tab_pagamentos (loja_id, referencia) where referencia is not null;
create unique index if not exists idx_conta_parciais_referencia on public.tab_conta_parciais (loja_id, referencia) where referencia is not null;
comment on column public.tab_pagamentos.referencia is 'Número do recebimento na loja (396). Criado pelo banco e imutável.';

-- O número sai na mesma transação do recebimento: se ela falhar, o número volta.
create or replace function public.tg_recebimento_referencia()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_n bigint;
begin
  if tg_op = 'UPDATE' then
    if new.referencia is distinct from old.referencia then raise exception 'referencia_imutavel'; end if;
    return new;
  end if;
  new.referencia := null;
  if new.loja_id is null then return new; end if;
  insert into public.tab_recebimento_numero as r (loja_id, ultimo) values (new.loja_id, 1)
  on conflict (loja_id) do update set ultimo = r.ultimo + 1
  returning r.ultimo into v_n;
  new.referencia := 'REC-' || case when v_n < 1000000 then lpad(v_n::text, 6, '0') else v_n::text end;
  if tg_table_name = 'tab_pagamentos' then
    -- pp.caixa_id: o caixa que o fechamento está usando nesta transação (394).
    new.caixa_id := (select c.id from public.tab_caixas c where c.id = nullif(current_setting('pp.caixa_id', true), '')::bigint and c.loja_id = new.loja_id);
  end if;
  return new;
end;
$$;
revoke all on function public.tg_recebimento_referencia() from public, anon, authenticated;
drop trigger if exists trg_recebimento_referencia on public.tab_pagamentos;
create trigger trg_recebimento_referencia before insert or update on public.tab_pagamentos
  for each row execute function public.tg_recebimento_referencia();
drop trigger if exists trg_recebimento_referencia on public.tab_conta_parciais;
create trigger trg_recebimento_referencia before insert or update on public.tab_conta_parciais
  for each row execute function public.tg_recebimento_referencia();

create or replace function public.app_pp_sem_controle_de_caixa(p_loja_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tab_caixa_politica p where p.loja_id = p_loja_id and p.controla is false);
$$;
revoke all on function public.app_pp_sem_controle_de_caixa(bigint) from public, anon, authenticated;

create or replace function public.app_pp_parcial_json(p public.tab_conta_parciais)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'referencia', p.referencia, 'pedidoIds', to_jsonb(p.pedido_ids), 'mesa', p.mesa, 'forma', p.forma, 'valor', p.valor,
    'itens', p.itens, 'pagador', p.pagador, 'operador', p.usuario_nome, 'criadoEm', p.criado_em);
$$;

-- ── Ajustes nas funções instaladas ──
create or replace function pg_temp.troca(p_def text, p_velho text, p_novo text, p_onde text)
returns text language plpgsql as $t$
begin
  if (length(p_def) - length(replace(p_def, p_velho, ''))) <> length(p_velho) then
    raise exception 'funcao_diferente_do_esperado: %', p_onde;
  end if;
  return replace(p_def, p_velho, p_novo);
end;
$t$;
do $fechar$
declare v_def text := replace(pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure), chr(13), '');
begin
  if position('g.referencia' in v_def) > 0 then return; end if;
  v_def := pg_temp.troca(v_def, $a$return jsonb_build_object('ok', true, 'pagamento_id', v_pag, $a$, $b$return jsonb_build_object('ok', true, 'referencia', (select g.referencia from public.tab_pagamentos g where g.id = v_pag), 'pagamento_id', v_pag, $b$, 'app_fechar_conta');
  execute v_def;
end;
$fechar$;
do $receber$
declare v_def text := replace(pg_get_functiondef('public.app_conta_receber_parcial(text,text[],text,numeric,jsonb,text,bigint)'::regprocedure), chr(13), '');
begin
  if position('396' in v_def) > 0 then return; end if;
  v_def := pg_temp.troca(v_def, $a$  if p_caixa_id is null or not exists (
       select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_loja and c.status = 'aberto') then
    raise exception 'caixa_invalido';
  end if;
$a$, $b$  /* 396: loja sem controle de caixa recebe sem caixa; a referência do recebimento é o registro. */
  if p_caixa_id is null and public.app_pp_sem_controle_de_caixa(v_loja) then
    null;
  elsif p_caixa_id is null or not exists (
       select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_loja and c.status = 'aberto') then
    raise exception 'caixa_invalido';
  end if;
$b$, 'app_conta_receber_parcial');
  v_def := pg_temp.troca(v_def, $a$  insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
  values (v_loja, p_caixa_id, 'venda', v_valor / 100.0,
          'Venda ' || v_forma || ' · ' || coalesce(v_mesa, '') || ' · parcial', v_u.id)
  returning id into v_mov;
$a$, $b$  if p_caixa_id is not null then /* 396 */
  insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
  values (v_loja, p_caixa_id, 'venda', v_valor / 100.0,
          'Venda ' || v_forma || ' · ' || coalesce(v_mesa, '') || ' · parcial', v_u.id)
  returning id into v_mov;
  end if; /* 396 */
$b$, 'app_conta_receber_parcial');
  execute v_def;
end;
$receber$;
do $estornar$
declare v_def text := replace(pg_get_functiondef('public.app_conta_estornar_parcial(bigint,text,bigint)'::regprocedure), chr(13), '');
begin
  if position('396' in v_def) > 0 then return; end if;
  v_def := pg_temp.troca(v_def, $a$  if exists (select 1 from public.tab_caixas c where c.id = v_reg.caixa_id and c.status = 'aberto') then
$a$, $b$  if v_reg.caixa_id is null then
    null; /* 396: recebido sem caixa, não há lançamento a desfazer */
  elsif exists (select 1 from public.tab_caixas c where c.id = v_reg.caixa_id and c.status = 'aberto') then
$b$, 'app_conta_estornar_parcial');
  execute v_def;
end;
$estornar$;
do $detalhe$
declare v_def text := replace(pg_get_functiondef('public.app_venda_detalhe(bigint)'::regprocedure), chr(13), '');
begin
  if position('g.referencia' in v_def) > 0 then return; end if;
  v_def := pg_temp.troca(v_def, $a$    'venda', to_jsonb(v),
$a$, $b$    'venda', to_jsonb(v),
    'recebimento', (select jsonb_build_object('referencia', g.referencia, 'caixaId', g.caixa_id, 'pdv', (
                              select coalesce('PDV ' || d.numero, d.codigo) || ' · ' || d.nome from public.tab_caixas k join public.tab_pdvs d on d.id = k.pdv_id where k.id = g.caixa_id))
                      from public.tab_pagamentos g where g.id = v.pagamento_id and g.loja_id = v.loja_id),
    'autorizacoes', coalesce((select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'valor', a.valor, 'por', a.autorizado_por_nome, 'pediu', a.solicitado_por_nome, 'quando', a.criado_em) order by a.id)
                                from public.tab_ajuste_autorizado a where a.pagamento_id = v.pagamento_id and a.loja_id = v.loja_id), '[]'::jsonb),
$b$, 'app_venda_detalhe');
  v_def := pg_temp.troca(v_def, $a$'itens', c.itens, 'criadoEm', c.criado_em)$a$, $b$'itens', c.itens, 'referencia', c.referencia, 'criadoEm', c.criado_em)$b$, 'app_venda_detalhe');
  execute v_def;
end;
$detalhe$;
do $historico$
declare v_def text := replace(pg_get_functiondef('public.app_vendas_historico(bigint,timestamptz,timestamptz,text,text,integer,integer)'::regprocedure), chr(13), '');
begin
  if position('g.referencia' in v_def) > 0 then return; end if;
  v_def := pg_temp.troca(v_def, $a$            or v.cupom_codigo ilike v_busca or v.operador_nome ilike v_busca$a$, $b$            or exists (select 1 from public.tab_pagamentos g where g.id = v.pagamento_id and g.referencia ilike v_busca)
            or exists (select 1 from public.tab_conta_parciais c where c.loja_id = p_loja_id and c.pagamento_id = v.pagamento_id and c.referencia ilike v_busca)
            or v.cupom_codigo ilike v_busca or v.operador_nome ilike v_busca$b$, 'app_vendas_historico');
  execute v_def;
end;
$historico$;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: 2 | true | true | false
select
  (select count(*) from pg_trigger where tgname = 'trg_recebimento_referencia' and not tgisinternal) as gatilhos,
  position('g.referencia' in pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure)) > 0 as fechamento_devolve,
  position('396' in pg_get_functiondef('public.app_conta_receber_parcial(text,text[],text,numeric,jsonb,text,bigint)'::regprocedure)) > 0 as parcial_sem_caixa,
  has_function_privilege('authenticated', 'public.app_pp_sem_controle_de_caixa(bigint)', 'execute') as ajudante_exposto;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- do $v1$
-- declare v_def text := replace(pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure), chr(13), '');
-- begin
--   if position(E'return jsonb_build_object(''ok'', true, ''referencia'', (select g.referencia from public.tab_pagamentos g where g.id = v_pag), ''pagamento_id'', v_pag, ' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'return jsonb_build_object(''ok'', true, ''referencia'', (select g.referencia from public.tab_pagamentos g where g.id = v_pag), ''pagamento_id'', v_pag, ', E'return jsonb_build_object(''ok'', true, ''pagamento_id'', v_pag, ');
--   execute v_def;
-- end;
-- $v1$;
-- do $v2$
-- declare v_def text := replace(pg_get_functiondef('public.app_conta_receber_parcial(text,text[],text,numeric,jsonb,text,bigint)'::regprocedure), chr(13), '');
-- begin
--   if position(E'  if p_caixa_id is not null then /* 396 */\n  insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)\n  values (v_loja, p_caixa_id, ''venda'', v_valor / 100.0,\n          ''Venda '' || v_forma || '' · '' || coalesce(v_mesa, '''') || '' · parcial'', v_u.id)\n  returning id into v_mov;\n  end if; /* 396 */\n' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'  if p_caixa_id is not null then /* 396 */\n  insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)\n  values (v_loja, p_caixa_id, ''venda'', v_valor / 100.0,\n          ''Venda '' || v_forma || '' · '' || coalesce(v_mesa, '''') || '' · parcial'', v_u.id)\n  returning id into v_mov;\n  end if; /* 396 */\n', E'  insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)\n  values (v_loja, p_caixa_id, ''venda'', v_valor / 100.0,\n          ''Venda '' || v_forma || '' · '' || coalesce(v_mesa, '''') || '' · parcial'', v_u.id)\n  returning id into v_mov;\n');
--   if position(E'  /* 396: loja sem controle de caixa recebe sem caixa; a referência do recebimento é o registro. */\n  if p_caixa_id is null and public.app_pp_sem_controle_de_caixa(v_loja) then\n    null;\n  elsif p_caixa_id is null or not exists (\n       select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_loja and c.status = ''aberto'') then\n    raise exception ''caixa_invalido'';\n  end if;\n' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'  /* 396: loja sem controle de caixa recebe sem caixa; a referência do recebimento é o registro. */\n  if p_caixa_id is null and public.app_pp_sem_controle_de_caixa(v_loja) then\n    null;\n  elsif p_caixa_id is null or not exists (\n       select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_loja and c.status = ''aberto'') then\n    raise exception ''caixa_invalido'';\n  end if;\n', E'  if p_caixa_id is null or not exists (\n       select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_loja and c.status = ''aberto'') then\n    raise exception ''caixa_invalido'';\n  end if;\n');
--   execute v_def;
-- end;
-- $v2$;
-- do $v3$
-- declare v_def text := replace(pg_get_functiondef('public.app_conta_estornar_parcial(bigint,text,bigint)'::regprocedure), chr(13), '');
-- begin
--   if position(E'  if v_reg.caixa_id is null then\n    null; /* 396: recebido sem caixa, não há lançamento a desfazer */\n  elsif exists (select 1 from public.tab_caixas c where c.id = v_reg.caixa_id and c.status = ''aberto'') then\n' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'  if v_reg.caixa_id is null then\n    null; /* 396: recebido sem caixa, não há lançamento a desfazer */\n  elsif exists (select 1 from public.tab_caixas c where c.id = v_reg.caixa_id and c.status = ''aberto'') then\n', E'  if exists (select 1 from public.tab_caixas c where c.id = v_reg.caixa_id and c.status = ''aberto'') then\n');
--   execute v_def;
-- end;
-- $v3$;
-- do $v4$
-- declare v_def text := replace(pg_get_functiondef('public.app_venda_detalhe(bigint)'::regprocedure), chr(13), '');
-- begin
--   if position(E'''itens'', c.itens, ''referencia'', c.referencia, ''criadoEm'', c.criado_em)' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'''itens'', c.itens, ''referencia'', c.referencia, ''criadoEm'', c.criado_em)', E'''itens'', c.itens, ''criadoEm'', c.criado_em)');
--   if position(E'    ''venda'', to_jsonb(v),\n    ''recebimento'', (select jsonb_build_object(''referencia'', g.referencia, ''caixaId'', g.caixa_id, ''pdv'', (\n                              select coalesce(''PDV '' || d.numero, d.codigo) || '' · '' || d.nome from public.tab_caixas k join public.tab_pdvs d on d.id = k.pdv_id where k.id = g.caixa_id))\n                      from public.tab_pagamentos g where g.id = v.pagamento_id and g.loja_id = v.loja_id),\n    ''autorizacoes'', coalesce((select jsonb_agg(jsonb_build_object(''tipo'', a.tipo, ''valor'', a.valor, ''por'', a.autorizado_por_nome, ''pediu'', a.solicitado_por_nome, ''quando'', a.criado_em) order by a.id)\n                                from public.tab_ajuste_autorizado a where a.pagamento_id = v.pagamento_id and a.loja_id = v.loja_id), ''[]''::jsonb),\n' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'    ''venda'', to_jsonb(v),\n    ''recebimento'', (select jsonb_build_object(''referencia'', g.referencia, ''caixaId'', g.caixa_id, ''pdv'', (\n                              select coalesce(''PDV '' || d.numero, d.codigo) || '' · '' || d.nome from public.tab_caixas k join public.tab_pdvs d on d.id = k.pdv_id where k.id = g.caixa_id))\n                      from public.tab_pagamentos g where g.id = v.pagamento_id and g.loja_id = v.loja_id),\n    ''autorizacoes'', coalesce((select jsonb_agg(jsonb_build_object(''tipo'', a.tipo, ''valor'', a.valor, ''por'', a.autorizado_por_nome, ''pediu'', a.solicitado_por_nome, ''quando'', a.criado_em) order by a.id)\n                                from public.tab_ajuste_autorizado a where a.pagamento_id = v.pagamento_id and a.loja_id = v.loja_id), ''[]''::jsonb),\n', E'    ''venda'', to_jsonb(v),\n');
--   execute v_def;
-- end;
-- $v4$;
-- do $v5$
-- declare v_def text := replace(pg_get_functiondef('public.app_vendas_historico(bigint,timestamptz,timestamptz,text,text,integer,integer)'::regprocedure), chr(13), '');
-- begin
--   if position(E'            or exists (select 1 from public.tab_pagamentos g where g.id = v.pagamento_id and g.referencia ilike v_busca)\n            or exists (select 1 from public.tab_conta_parciais c where c.loja_id = p_loja_id and c.pagamento_id = v.pagamento_id and c.referencia ilike v_busca)\n            or v.cupom_codigo ilike v_busca or v.operador_nome ilike v_busca' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'            or exists (select 1 from public.tab_pagamentos g where g.id = v.pagamento_id and g.referencia ilike v_busca)\n            or exists (select 1 from public.tab_conta_parciais c where c.loja_id = p_loja_id and c.pagamento_id = v.pagamento_id and c.referencia ilike v_busca)\n            or v.cupom_codigo ilike v_busca or v.operador_nome ilike v_busca', E'            or v.cupom_codigo ilike v_busca or v.operador_nome ilike v_busca');
--   execute v_def;
-- end;
-- $v5$;
-- create or replace function public.app_pp_parcial_json(p public.tab_conta_parciais)
-- returns jsonb language sql stable set search_path = public as $$
--   select jsonb_build_object(
--     'id', p.id, 'pedidoIds', to_jsonb(p.pedido_ids), 'mesa', p.mesa, 'forma', p.forma, 'valor', p.valor,
--     'itens', p.itens, 'pagador', p.pagador, 'operador', p.usuario_nome, 'criadoEm', p.criado_em);
-- $$;
-- drop trigger if exists trg_recebimento_referencia on public.tab_pagamentos;
-- drop trigger if exists trg_recebimento_referencia on public.tab_conta_parciais;
-- drop function if exists public.tg_recebimento_referencia();
-- drop function if exists public.app_pp_sem_controle_de_caixa(bigint);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
