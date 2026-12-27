-- ════════════════════════════════════════════════════════════
--  395 — Desconto e acréscimo acima do limite com autorização do supervisor
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Aplicar só com autorização do Marco, primeiro em HML.
--
--  Antes: o supervisor autorizava na tela, mas app_fechar_conta recusava a venda no fim
--  (desconto_acima_do_limite), e a autorização não ficava no banco.
--
--  Agora:
--   * app_ajuste_autorizar confere o PIN no banco e grava a autorização: valor máximo,
--     pedidos, motivo, quem pediu e quem autorizou. Vale por 12 horas e uma só venda;
--   * app_fechar_conta passa do limite só com uma autorização válida que cubra o valor
--     e os pedidos da conta. Sem ela, recusa como antes;
--   * a autorização usada fica ligada ao pagamento, para auditoria;
--   * PIN errado conta no limite de tentativas da 378. Loja com "Exigir PIN" desligado
--     continua registrando no nome de quem está logado.
--  Decisão do Marco em 26/12/2026.
--
--  app_fechar_conta é ajustada na função instalada, para não perder outras correções.
--  Requer 324, 358 e 378; idempotente. Pode entrar antes ou depois do app.
--
--  Desfazer: bloco "Rollback" no fim. A tabela fica: é registro de auditoria.
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_pp_exige_caixa(bigint)') is null or to_regprocedure('public.app_caixa_conferir_supervisor(bigint,text)') is null
     or to_regprocedure('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)') is null then
    raise exception 'precheck 395: aplique antes as migrations 324, 358 e 378.';
  end if;
end;
$pre$;

create table if not exists public.tab_ajuste_autorizado (
  id                  bigint generated always as identity primary key,
  loja_id             bigint not null references public.tab_lojas(id) on delete cascade,
  tipo                text not null check (tipo in ('desconto', 'acrescimo')),
  pedido_ids          text[] not null,
  valor               numeric(10,2) not null check (valor > 0),
  motivo              text not null,
  solicitado_por_id   bigint,
  solicitado_por_nome text,
  autorizado_por_id   bigint,
  autorizado_por_nome text not null,
  fonte               text not null,
  criado_em           timestamptz not null default now(),
  valido_ate          timestamptz not null default now() + interval '12 hours',
  usado_em            timestamptz,
  pagamento_id        bigint
);
create index if not exists idx_ajuste_autorizado_livre on public.tab_ajuste_autorizado (loja_id, tipo) where usado_em is null;
create index if not exists idx_ajuste_autorizado_pagamento on public.tab_ajuste_autorizado (pagamento_id) where pagamento_id is not null;
-- Só as funções abaixo leem e gravam.
alter table public.tab_ajuste_autorizado enable row level security;
revoke all on public.tab_ajuste_autorizado from public, anon, authenticated;
grant select on public.tab_ajuste_autorizado to service_role;

create or replace function public.app_ajuste_autorizar(p_pedido_ids text[], p_tipo text, p_valor numeric, p_motivo text, p_pin text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ids    text[];
  v_qtd    integer;
  v_lojas  integer;
  v_loja   bigint;
  v_u      public.tab_usuarios%rowtype;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_aut    jsonb;
  v_id     bigint;
begin
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_pedido_ids, '{}'::text[])) x where x is not null;
  if v_ids is null then raise exception 'conta_sem_pedidos'; end if;
  select count(*), count(distinct coalesce(p.loja_id, -1)), max(p.loja_id) into v_qtd, v_lojas, v_loja
    from public.tab_pedidos p where p.id = any(v_ids);
  if v_qtd <> cardinality(v_ids) then raise exception 'pedido_nao_encontrado'; end if;
  if v_lojas <> 1 then raise exception 'conta_de_empresas_diferentes'; end if;
  v_u := public.app_pp_exige_caixa(v_loja);
  if p_tipo is null or p_tipo not in ('desconto', 'acrescimo') or coalesce(round(p_valor, 2), 0) <= 0 then raise exception 'parametro_invalido'; end if;
  if v_motivo is null or length(v_motivo) < 3 then raise exception 'motivo_do_ajuste_obrigatorio'; end if;

  -- Recusa sem erro: um erro desfaria a contagem de tentativas do PIN (378).
  v_aut := public.app_caixa_conferir_supervisor(v_loja, p_pin);
  if not coalesce((v_aut ->> 'ok')::boolean, false) then return jsonb_build_object('ok', false, 'code', v_aut ->> 'code'); end if;

  insert into public.tab_ajuste_autorizado (loja_id, tipo, pedido_ids, valor, motivo, solicitado_por_id, solicitado_por_nome,
                                            autorizado_por_id, autorizado_por_nome, fonte)
  values (v_loja, p_tipo, v_ids, round(p_valor, 2), left(v_motivo, 200), v_u.id, v_u.nome,
          (v_aut #>> '{autorizador,id}')::bigint, coalesce(v_aut #>> '{autorizador,nome}', v_u.nome), v_aut ->> 'fonte')
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'valor', round(p_valor, 2), 'autorizadoPor', coalesce(v_aut #>> '{autorizador,nome}', v_u.nome));
end;
$$;
revoke all on function public.app_ajuste_autorizar(text[], text, numeric, text, text) from public, anon;
grant execute on function public.app_ajuste_autorizar(text[], text, numeric, text, text) to authenticated;

-- Usa a autorização, se houver uma que cubra o valor e só tenha pedidos desta conta. Se a venda falhar, a transação devolve o uso.
create or replace function public.app_pp_ajuste_autorizado(p_loja_id bigint, p_pedido_ids text[], p_tipo text, p_centavos numeric)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  select a.id into v_id from public.tab_ajuste_autorizado a
   where a.loja_id = p_loja_id and a.tipo = p_tipo and a.usado_em is null and a.valido_ate > now()
     and a.pedido_ids <@ p_pedido_ids and round(a.valor * 100) >= p_centavos
   order by a.id desc limit 1 for update;
  if v_id is null then return false; end if;
  update public.tab_ajuste_autorizado set usado_em = now() where id = v_id;
  return true;
end;
$$;
revoke all on function public.app_pp_ajuste_autorizado(bigint, text[], text, numeric) from public, anon, authenticated;

-- ── Fechamento da conta: ajuste na função instalada ──
create or replace function pg_temp.troca(p_def text, p_velho text, p_novo text, p_onde text)
returns text language plpgsql as $t$
begin
  if (length(p_def) - length(replace(p_def, p_velho, ''))) <> length(p_velho) then
    raise exception 'funcao_diferente_do_esperado: %', p_onde;
  end if;
  return replace(p_def, p_velho, p_novo);
end;
$t$;
do $patch$
declare v_def text := replace(pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure), chr(13), '');
begin
  if position('app_pp_ajuste_autorizado' in v_def) > 0 then return; end if;
  v_def := pg_temp.troca(v_def, $a$  if v_desc > v_max then raise exception 'desconto_acima_do_limite'$a$, $b$  if v_desc > v_max and not public.app_pp_ajuste_autorizado(v_loja, v_ids, 'desconto', v_desc) then raise exception 'desconto_acima_do_limite'$b$, 'app_fechar_conta');
  v_def := pg_temp.troca(v_def, $a$  if v_acr > v_max then raise exception 'acrescimo_acima_do_limite'$a$, $b$  if v_acr > v_max and not public.app_pp_ajuste_autorizado(v_loja, v_ids, 'acrescimo', v_acr) then raise exception 'acrescimo_acima_do_limite'$b$, 'app_fechar_conta');
  v_def := pg_temp.troca(v_def, $a$  if v_valor_convenio > 0 then
    v_vencimento_conv :=$a$, $b$  /* 395: liga a autorização usada ao pagamento. */
  update public.tab_ajuste_autorizado set pagamento_id = v_pag where loja_id = v_loja and pagamento_id is null and usado_em = now() and pedido_ids <@ v_ids;
  if v_valor_convenio > 0 then
    v_vencimento_conv :=$b$, 'app_fechar_conta');
  execute v_def;
end;
$patch$;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | false | true
select
  has_function_privilege('authenticated', 'public.app_ajuste_autorizar(text[],text,numeric,text,text)', 'execute')      as logado_autoriza,
  has_function_privilege('authenticated', 'public.app_pp_ajuste_autorizado(bigint,text[],text,numeric)', 'execute')     as ajudante_exposto,
  position('app_pp_ajuste_autorizado' in pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure)) > 0 as fechamento_usa;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- do $volta$
-- declare v_def text := replace(pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure), chr(13), '');
-- begin
--   if position(E'  if v_desc > v_max and not public.app_pp_ajuste_autorizado(v_loja, v_ids, ''desconto'', v_desc) then raise exception ''desconto_acima_do_limite''' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'  if v_desc > v_max and not public.app_pp_ajuste_autorizado(v_loja, v_ids, ''desconto'', v_desc) then raise exception ''desconto_acima_do_limite''', E'  if v_desc > v_max then raise exception ''desconto_acima_do_limite''');
--   if position(E'  if v_acr > v_max and not public.app_pp_ajuste_autorizado(v_loja, v_ids, ''acrescimo'', v_acr) then raise exception ''acrescimo_acima_do_limite''' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'  if v_acr > v_max and not public.app_pp_ajuste_autorizado(v_loja, v_ids, ''acrescimo'', v_acr) then raise exception ''acrescimo_acima_do_limite''', E'  if v_acr > v_max then raise exception ''acrescimo_acima_do_limite''');
--   if position(E'  /* 395: liga a autorização usada ao pagamento. */\n  update public.tab_ajuste_autorizado set pagamento_id = v_pag where loja_id = v_loja and pagamento_id is null and usado_em = now() and pedido_ids <@ v_ids;\n  if v_valor_convenio > 0 then\n    v_vencimento_conv :=' in v_def) = 0 then raise exception 'funcao_diferente_do_esperado'; end if;
--   v_def := replace(v_def, E'  /* 395: liga a autorização usada ao pagamento. */\n  update public.tab_ajuste_autorizado set pagamento_id = v_pag where loja_id = v_loja and pagamento_id is null and usado_em = now() and pedido_ids <@ v_ids;\n  if v_valor_convenio > 0 then\n    v_vencimento_conv :=', E'  if v_valor_convenio > 0 then\n    v_vencimento_conv :=');
--   execute v_def;
-- end;
-- $volta$;
-- drop function if exists public.app_pp_ajuste_autorizado(bigint, text[], text, numeric);
-- drop function if exists public.app_ajuste_autorizar(text[], text, numeric, text, text);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
