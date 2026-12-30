-- ════════════════════════════════════════════════════════════
--  394 — Vários caixas abertos: nenhuma rotina escolhe o caixa sozinha
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Aplicar só com autorização do Marco, primeiro em HML.
--
--  Antes, com mais de um caixa aberto na loja:
--   * o estorno de venda tirava o dinheiro do caixa mais novo;
--   * a venda do iFood entrava no caixa mais antigo;
--   * o pedido guardava o PDV do último caixa aberto, mesmo recebido em outro.
--
--  Agora:
--   * estorno, prévia do estorno e venda do iFood aceitam p_caixa_id. Sem ele, usam
--     o caixa da loja só quando há um único aberto; com vários, pedem a escolha;
--   * receber uma conta com vários caixas abertos exige dizer em qual;
--   * o pedido guarda o PDV do caixa que recebeu. Enquanto não é pago, e havendo
--     vários abertos, o PDV fica em branco em vez de um palpite;
--   * loja com um caixa só, ou sem controle de caixa, continua como antes.
--
--  app_fechar_conta e app_ifood_baixar são ajustadas na função instalada (a 363 também
--  ajustou assim), para não perder correções feitas nelas por outras migrations.
--  Decisões do Marco em 26/12/2026: a loja pode ter vários caixas abertos, e o
--  dinheiro do estorno sai do caixa do computador que está estornando.
--
--  Requer 226, 291 e 361; idempotente. O iFood (345) é opcional: sem ele, a parte do
--  iFood é pulada. Se a 345 entrar depois, rode esta de novo. O app antigo continua funcionando
--  enquanto a loja tiver um caixa aberto por vez.
--
--  Desfazer: bloco "Rollback" no fim.
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)') is null
     or to_regprocedure('public.tg_pedido_grava_pdv()') is null
     or (to_regprocedure('public.app_venda_estornar(bigint,text)') is null and to_regprocedure('public.app_venda_estornar(bigint,text,bigint)') is null) then
    raise exception 'precheck 394: aplique antes as migrations 226, 291 e 361.';
  end if;
end;
$pre$;

-- O caixa aberto da loja, se houver exatamente um.
create or replace function public.app_pp_caixa_unico_aberto(p_loja_id bigint)
returns bigint language sql stable security definer set search_path = public as $$
  select case when count(*) = 1 then min(c.id) end from public.tab_caixas c where c.loja_id = p_loja_id and c.status = 'aberto';
$$;
revoke all on function public.app_pp_caixa_unico_aberto(bigint) from public, anon, authenticated;

-- ── Estorno de venda (corpos da 226) ──
drop function if exists public.app_venda_estornar(bigint, text);
drop function if exists public.app_venda_estorno_previa(bigint);
drop function if exists public.app_pp_estorno_plano(bigint);
create or replace function public.app_pp_estorno_plano(p_venda_id bigint, p_caixa_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v          public.tab_venda%rowtype;
  p          public.tab_pagamentos%rowtype;
  v_bloq     jsonb := '[]'::jsonb;
  v_estoque  jsonb;
  v_pontos   jsonb;
  v_caixa    jsonb;
  v_caixa_id bigint;
  v_dinheiro numeric;
  v_notas    text;
  v_cupom    bigint;
  v_pagos    integer;
begin
  select * into v from public.tab_venda x where x.id = p_venda_id;
  if not found then return null; end if;
  select * into p from public.tab_pagamentos x where x.id = v.pagamento_id and x.loja_id = v.loja_id;

  if exists (select 1 from public.tab_venda_estorno e where e.venda_id = v.id) then
    v_bloq := v_bloq || jsonb_build_object('codigo', 'venda_ja_estornada');
  else
    select count(*) into v_pagos from public.tab_pedidos o
     where o.id = any(v.pedidos_ids) and o.loja_id = v.loja_id and o.status_pagamento = 'pago' and o.status is distinct from 'cancelado';
    if p.id is null or v_pagos <> cardinality(v.pedidos_ids) then
      v_bloq := v_bloq || jsonb_build_object('codigo', 'pedido_nao_consta_como_pago');
    end if;
  end if;

  -- Nota autorizada, em envio ou sem resposta definitiva impede o estorno. Rejeitada, cancelada e descartada não.
  select string_agg(case d.modelo when 55 then 'NF-e' else 'NFC-e' end || ' nº ' || d.numero || ' (' || d.status || ')', ', ' order by d.numero)
    into v_notas from public.loja_fiscal_documento d
   where d.loja_id = v.loja_id and d.pedidos_ids && v.pedidos_ids
     and d.status in ('reservado', 'assinado', 'enviado', 'autorizado', 'contingencia', 'erro');
  if v_notas is not null then
    v_bloq := v_bloq || jsonb_build_object('codigo', 'venda_com_nota_ativa', 'detalhe', v_notas);
  end if;

  -- Estoque: devolve exatamente o que a venda baixou (antes − depois de cada movimento dela).
  select coalesce(jsonb_agg(jsonb_build_object('produtoId', a.produto_id, 'produto', a.produto_nome, 'quantidade', a.qtd,
           'existe', exists (select 1 from public.tab_produtos x where x.id = a.produto_id and x.loja_id = v.loja_id)) order by a.produto_id), '[]'::jsonb)
    into v_estoque
    from (select m.produto_id, max(m.produto_nome) as produto_nome, sum(m.estoque_antes - m.estoque_depois)::integer as qtd
            from public.tab_estoque_mov m
           where m.loja_id = v.loja_id and m.pagamento_id = v.pagamento_id and m.tipo = 'venda'
           group by m.produto_id) a
   where a.qtd > 0;

  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'clienteId', t.cliente_id, 'cliente', c.nome, 'tipo', t.tipo, 'pontos', -t.pontos,
           'saldo', public.app_pp_saldo_pontos(v.loja_id, t.cliente_id)) order by t.id), '[]'::jsonb)
    into v_pontos
    from public.tab_fidelidade_transacoes t
    left join public.tab_clientes c on c.id = t.cliente_id
   where t.loja_id = v.loja_id and t.pagamento_id = v.pagamento_id;

  -- Saída no caixa: o que ficou de cada forma (o troco já tinha voltado ao cliente).
  with formas as (
    select trim(e ->> 'forma') as forma, sum(public.app_pp_numero(e -> 'valor')) as valor
      from jsonb_array_elements(coalesce(p.detalhes, '[]'::jsonb)) e group by 1
  ), marcadas as (
    select f.*, f.forma !~* 'pontos' and (f.forma ilike '%dinheiro%' or exists (
             select 1 from public.tab_formas_pagamento g where (g.loja_id = v.loja_id or g.loja_id is null) and g.nome = f.forma and g.permite_troco)) as da_troco
      from formas f
  ), somadas as (
    select *, coalesce(sum(valor) filter (where da_troco) over (order by (forma ilike '%dinheiro%') desc, forma rows between unbounded preceding and 1 preceding), 0) as antes
      from marcadas
  ), liquidas as (
    select forma, case when da_troco then valor - least(valor, greatest(0, coalesce(p.troco, 0) - antes)) else valor end as valor from somadas
  )
  select coalesce(jsonb_agg(jsonb_build_object('forma', forma, 'valor', round(valor, 2)) order by forma), '[]'::jsonb),
         coalesce(sum(valor) filter (where forma ilike '%dinheiro%'), 0)
    into v_caixa, v_dinheiro
    from liquidas where valor > 0;

  -- 394: o dinheiro sai do caixa informado; sem informar, só quando a loja tem um único aberto.
  if p_caixa_id is not null then
    select c.id into v_caixa_id from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v.loja_id and c.status = 'aberto';
    if v_caixa_id is null then v_bloq := v_bloq || jsonb_build_object('codigo', 'caixa_do_estorno_invalido'); end if;
  else
    v_caixa_id := public.app_pp_caixa_unico_aberto(v.loja_id);
    if v_caixa_id is null and jsonb_array_length(v_caixa) > 0
       and exists (select 1 from public.tab_caixas c where c.loja_id = v.loja_id and c.status = 'aberto') then
      v_bloq := v_bloq || jsonb_build_object('codigo', 'escolha_o_caixa_do_estorno');
    end if;
  end if;
  -- Empresa que usa o caixa só devolve dinheiro com um caixa aberto, para a saída ficar registrada.
  if v_dinheiro > 0 and p_caixa_id is null and exists (select 1 from public.tab_caixas c where c.loja_id = v.loja_id)
     and not exists (select 1 from public.tab_caixas c where c.loja_id = v.loja_id and c.status = 'aberto') then
    v_bloq := v_bloq || jsonb_build_object('codigo', 'abra_o_caixa_para_estornar');
  end if;

  select u.id into v_cupom from public.tab_cupom_usos u
   where v.cupom_codigo is not null and u.loja_id = v.loja_id and upper(u.codigo) = upper(v.cupom_codigo)
     and u.criado_em = p.criado_em and u.estornado_em is null
   order by u.id limit 1;

  return jsonb_build_object('vendaId', v.id, 'lojaId', v.loja_id, 'total', v.total, 'pedidos', v.pedidos_ids, 'bloqueios', v_bloq,
    'estoque', v_estoque, 'semRegistroDeEstoque', jsonb_array_length(v_estoque) = 0, 'pontos', v_pontos,
    'caixa', v_caixa, 'caixaId', v_caixa_id, 'cupom', v.cupom_codigo, 'cupomUsoId', v_cupom);
end;
$$;
revoke all on function public.app_pp_estorno_plano(bigint, bigint) from public, anon, authenticated;

create or replace function public.app_venda_estorno_previa(p_venda_id bigint, p_caixa_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_loja bigint;
begin
  select x.loja_id into v_loja from public.tab_venda x where x.id = p_venda_id;
  -- Venda de outra empresa responde como inexistente.
  if v_loja is null or not public.app_pp_gestor_da_loja(v_loja) then raise exception 'venda_nao_encontrada'; end if;
  return public.app_pp_estorno_plano(p_venda_id, p_caixa_id);
end;
$$;
revoke all on function public.app_venda_estorno_previa(bigint, bigint) from public, anon;
grant execute on function public.app_venda_estorno_previa(bigint, bigint) to authenticated;

create or replace function public.app_venda_estornar(p_venda_id bigint, p_motivo text, p_caixa_id bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u      public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v        public.tab_venda%rowtype;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_plano  jsonb;
  v_item   record;
  v_bloq   jsonb;
  v_id     bigint;
begin
  select * into v from public.tab_venda x where x.id = p_venda_id for update;
  if not found or not public.app_pp_gestor_da_loja(v.loja_id) then raise exception 'venda_nao_encontrada'; end if;
  if v_motivo is null or length(v_motivo) < 15 then raise exception 'justificativa_obrigatoria'; end if;
  v_motivo := left(v_motivo, 255);
  -- Onde existe a trava de manutenção, ela vale aqui também.
  if exists (select 1 from pg_proc f where f.pronamespace = 'public'::regnamespace and f.proname = 'app_assert_business_write_allowed' and f.pronargs = 2) then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;
  -- Trava os pedidos antes de conferir as notas: uma nota nova da venda espera este estorno terminar.
  perform 1 from public.tab_pedidos o where o.id = any(v.pedidos_ids) and o.loja_id = v.loja_id order by o.id for update;

  v_plano := public.app_pp_estorno_plano(v.id, p_caixa_id);
  v_bloq := v_plano -> 'bloqueios' -> 0;
  if v_bloq is not null then
    raise exception '%', v_bloq ->> 'codigo' using detail = coalesce(v_bloq ->> 'detalhe', '');
  end if;

  -- 1) Estoque (produtos em ordem fixa, para duas operações não se travarem uma à outra).
  perform set_config('pp.estoque', json_build_object('tipo', 'estorno', 'pagamento_id', v.pagamento_id, 'usuario_id', v_u.id,
                                                     'motivo', left('Estorno: ' || v_motivo, 200))::text, true);
  for v_item in
    select (e ->> 'produtoId')::bigint as produto_id, (e ->> 'quantidade')::integer as quantidade
      from jsonb_array_elements(v_plano -> 'estoque') e where (e ->> 'existe')::boolean order by 1
  loop
    update public.tab_produtos set estoque = coalesce(estoque, 0) + v_item.quantidade where id = v_item.produto_id and loja_id = v.loja_id;
  end loop;
  perform set_config('pp.estoque', '', true);

  -- 2) Pontos: lançamento contrário, do mesmo tipo, para os totais de emitidos e resgatados fecharem.
  insert into public.tab_fidelidade_transacoes (loja_id, cliente_id, pontos, tipo, descricao, usuario_id, pagamento_id)
  select t.loja_id, t.cliente_id, -t.pontos, t.tipo, left('Estorno: ' || coalesce(t.descricao, 'venda'), 200), v_u.id, t.pagamento_id
    from public.tab_fidelidade_transacoes t
   where t.id in (select (e ->> 'id')::bigint from jsonb_array_elements(v_plano -> 'pontos') e)
   order by t.id;

  -- 3) Saída no caixa aberto.
  if v_plano ->> 'caixaId' is not null then
    insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
    select v.loja_id, (v_plano ->> 'caixaId')::bigint, 'estorno', (e ->> 'valor')::numeric,
           trim('Estorno ' || (e ->> 'forma') || ' · ' || coalesce(v.mesa, '')), v_u.id
      from jsonb_array_elements(v_plano -> 'caixa') e;
  end if;

  -- 4) Uso do cupom devolvido.
  if v_plano ->> 'cupomUsoId' is not null then
    update public.tab_cupom_usos set estornado_em = now() where id = (v_plano ->> 'cupomUsoId')::bigint and loja_id = v.loja_id;
    update public.tab_cupons c set quantidade_usada = greatest(0, c.quantidade_usada - 1), atualizado_em = now()
      from public.tab_cupom_usos u where u.id = (v_plano ->> 'cupomUsoId')::bigint and c.id = u.cupom_id and c.loja_id = v.loja_id;
  end if;

  -- 5) Pedidos: passam a cancelados e sem pagamento, como qualquer venda que não existiu para os totais.
  update public.tab_pedidos set status = 'cancelado', status_pagamento = 'aberto', estornado_em = now(), motivo_cancelamento = 'Venda estornada'
   where id = any(v.pedidos_ids) and loja_id = v.loja_id;

  insert into public.tab_venda_estorno (loja_id, venda_id, pagamento_id, motivo, usuario_id, usuario_nome, caixa_id, valor, resumo)
  values (v.loja_id, v.id, v.pagamento_id, v_motivo, v_u.id, v_u.nome, (v_plano ->> 'caixaId')::bigint, v.total, v_plano - 'bloqueios')
  returning id into v_id;

  return jsonb_build_object('ok', true, 'estornoId', v_id, 'resumo', v_plano - 'bloqueios');
end;
$$;
revoke all on function public.app_venda_estornar(bigint, text, bigint) from public, anon;
grant execute on function public.app_venda_estornar(bigint, text, bigint) to authenticated;

-- ── Venda do iFood: ajuste na função instalada ──
-- Troca só o que é do caixa: outras correções da mesma função (como o arredondamento por item) ficam.
do $ifood$
declare
  v_def   text;
  v_pago  constant text := $a$  perform public.app_pedido_marcar_pago($a$;
  v_velho constant text := $a$  select id into v_caixa from public.tab_caixas where loja_id = r.loja_id and status = 'aberto' order by id limit 1;
$a$;
  v_novo  constant text := $b$  -- 394: a venda entra no caixa informado; sem informar, só quando a loja tem um único aberto.
  if p_caixa_id is not null then
    select x.id into v_caixa from public.tab_caixas x where x.id = p_caixa_id and x.loja_id = r.loja_id and x.status = 'aberto';
    if v_caixa is null then raise exception 'caixa_invalido'; end if;
  else
    v_caixa := public.app_pp_caixa_unico_aberto(r.loja_id);
    if v_caixa is null and exists (select 1 from public.tab_caixas x where x.loja_id = r.loja_id and x.status = 'aberto') then
      raise exception 'escolha_o_caixa';
    end if;
  end if;
  perform set_config('pp.caixa_id', coalesce(v_caixa::text, ''), true);
  -- 394 fim
$b$;
  v_nome  constant text := 'app_ifood_baixar(p_ifood_pedido_id bigint)';
begin
  if to_regprocedure('public.app_ifood_baixar(bigint,bigint)') is not null then return; end if;
  -- Banco sem o iFood (345): não há o que ajustar.
  if to_regprocedure('public.app_ifood_baixar(bigint)') is null then return; end if;
  v_def := replace(pg_get_functiondef('public.app_ifood_baixar(bigint)'::regprocedure), chr(13), '');
  if (length(v_def) - length(replace(v_def, v_pago, ''))) <> length(v_pago)
     or (length(v_def) - length(replace(v_def, v_velho, ''))) <> length(v_velho)
     or position(v_nome in v_def) = 0 then
    raise exception 'funcao_diferente_do_esperado: app_ifood_baixar';
  end if;
  v_def := replace(replace(v_def, v_velho, ''), v_pago, v_novo || v_pago);
  v_def := replace(v_def, v_nome, 'app_ifood_baixar(p_ifood_pedido_id bigint, p_caixa_id bigint default null)');
  drop function public.app_ifood_baixar(bigint);
  execute v_def;
end;
$ifood$;
do $ifood_acesso$
begin
  if to_regprocedure('public.app_ifood_baixar(bigint,bigint)') is null then return; end if;
  revoke all on function public.app_ifood_baixar(bigint, bigint) from public, anon;
  grant execute on function public.app_ifood_baixar(bigint, bigint) to authenticated, service_role;
end;
$ifood_acesso$;

-- ── Fechamento da conta: ajuste na função instalada ──
do $patch$
declare
  v_def text := replace(pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure), chr(13), '');
  v_laco constant text := $a$  foreach v_id in array v_ids loop$a$;
  v_novo constant text := $b$  -- 394: com mais de um caixa aberto, quem recebe diz qual; e o pedido guarda o PDV que recebeu.
  if p_caixa_id is null and public.app_pp_caixa_unico_aberto(v_loja) is null
     and exists (select 1 from public.tab_caixas x where x.loja_id = v_loja and x.status = 'aberto') then
    raise exception 'escolha_o_caixa';
  end if;
  perform set_config('pp.caixa_id', coalesce(p_caixa_id::text, ''), true);
  -- 394 fim
$b$;
begin
  if position('394 fim' in v_def) > 0 then return; end if;
  if (length(v_def) - length(replace(v_def, v_laco, ''))) <> length(v_laco) then
    raise exception 'funcao_diferente_do_esperado: app_fechar_conta';
  end if;
  execute replace(v_def, v_laco, v_novo || v_laco);
end;
$patch$;

-- ── PDV do pedido ──
create or replace function public.tg_pedido_grava_pdv()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_controla boolean;
begin
  if new.pdv_id is not null or new.loja_id is null then return new; end if;
  select pol.controla into v_controla from public.tab_caixa_politica pol where pol.loja_id = new.loja_id;
  if v_controla is false then
    select p.id into new.pdv_id from public.tab_pdvs p
     where p.loja_id = new.loja_id and p.ativo order by p.padrao desc, p.codigo limit 1;
  elsif v_controla is true then
    -- 394: com mais de um caixa aberto não adivinha; o PDV é gravado quando a conta é recebida.
    select c.pdv_id into new.pdv_id from public.tab_caixas c
     where c.id = public.app_pp_caixa_unico_aberto(new.loja_id);
  end if;
  return new;
end $$;

create or replace function public.tg_pedido_pdv_que_recebeu()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_caixa bigint := nullif(current_setting('pp.caixa_id', true), '')::bigint;
  v_pdv   bigint;
begin
  if v_caixa is not null then
    select c.pdv_id into v_pdv from public.tab_caixas c where c.id = v_caixa and c.loja_id = new.loja_id;
    new.pdv_id := coalesce(v_pdv, new.pdv_id);
  end if;
  return new;
end;
$$;
revoke all on function public.tg_pedido_pdv_que_recebeu() from public, anon, authenticated;
drop trigger if exists tg_pedido_pdv_que_recebeu on public.tab_pedidos;
create trigger tg_pedido_pdv_que_recebeu before update of status_pagamento on public.tab_pedidos
  for each row when (new.status_pagamento = 'pago' and old.status_pagamento is distinct from 'pago')
  execute function public.tg_pedido_pdv_que_recebeu();

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | true (vazio em banco sem o iFood) | true | false | 1
select
  has_function_privilege('authenticated', 'public.app_venda_estornar(bigint,text,bigint)', 'execute') as estorno_com_caixa,
  has_function_privilege('authenticated', to_regprocedure('public.app_ifood_baixar(bigint,bigint)'), 'execute') as ifood_com_caixa,
  position('394 fim' in pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure)) > 0 as conta_exige_caixa,
  has_function_privilege('authenticated', 'public.app_pp_caixa_unico_aberto(bigint)', 'execute')      as ajudante_exposto,
  (select count(*) from pg_trigger where tgname = 'tg_pedido_pdv_que_recebeu' and not tgisinternal)   as gatilho;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop trigger if exists tg_pedido_pdv_que_recebeu on public.tab_pedidos;
-- drop function if exists public.tg_pedido_pdv_que_recebeu();
-- create or replace function public.tg_pedido_grava_pdv()
-- returns trigger language plpgsql security definer set search_path = public as $$
-- declare v_controla boolean;
-- begin
--   if new.pdv_id is not null or new.loja_id is null then return new; end if;
--   select pol.controla into v_controla from public.tab_caixa_politica pol where pol.loja_id = new.loja_id;
--   if v_controla is false then
--     select p.id into new.pdv_id from public.tab_pdvs p
--      where p.loja_id = new.loja_id and p.ativo order by p.padrao desc, p.codigo limit 1;
--   elsif v_controla is true then
--     select c.pdv_id into new.pdv_id from public.tab_caixas c
--      where c.loja_id = new.loja_id and c.status = 'aberto' order by c.aberto_em desc limit 1;
--   end if;
--   return new;
-- end $$;
-- do $volta$
-- declare
--   v_def text := pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure);
--   i int := position('  -- 394: com mais de um caixa' in v_def);
--   f int := position('  -- 394 fim' in v_def);
-- begin
--   if i > 0 and f > i then execute substr(v_def, 1, i - 1) || substr(v_def, f + length('  -- 394 fim') + 1); end if;
-- end;
-- $volta$;
-- do $volta_ifood$
-- declare
--   v_def text;
--   i int;
--   f int;
-- begin
--   if to_regprocedure('public.app_ifood_baixar(bigint,bigint)') is null then return; end if;
--   v_def := pg_get_functiondef('public.app_ifood_baixar(bigint,bigint)'::regprocedure);
--   i := position('  -- 394: a venda entra no caixa' in v_def);
--   f := position('  -- 394 fim' in v_def);
--   if i = 0 or f < i then raise exception 'funcao_diferente_do_esperado: app_ifood_baixar'; end if;
--   v_def := substr(v_def, 1, i - 1) || substr(v_def, f + length('  -- 394 fim') + 1);
--   v_def := replace(v_def, 'p_ifood_pedido_id bigint, p_caixa_id bigint DEFAULT NULL::bigint', 'p_ifood_pedido_id bigint');
--   v_def := replace(v_def, '  if v_caixa is not null then', $a$  select id into v_caixa from public.tab_caixas where loja_id = r.loja_id and status = 'aberto' order by id limit 1;
--   if v_caixa is not null then$a$);
--   drop function public.app_ifood_baixar(bigint, bigint);
--   execute v_def;
-- end;
-- $volta_ifood$;
-- do $volta_ifood_acesso$
-- begin
--   if to_regprocedure('public.app_ifood_baixar(bigint)') is null then return; end if;
--   revoke all on function public.app_ifood_baixar(bigint) from public, anon;
--   grant execute on function public.app_ifood_baixar(bigint) to authenticated, service_role;
-- end;
-- $volta_ifood_acesso$;
-- drop function if exists public.app_venda_estornar(bigint, text, bigint);
-- drop function if exists public.app_venda_estorno_previa(bigint, bigint);
-- drop function if exists public.app_pp_estorno_plano(bigint, bigint);
-- create or replace function public.app_pp_estorno_plano(p_venda_id bigint)
-- returns jsonb language plpgsql stable security definer set search_path = public as $$
-- declare
--   v          public.tab_venda%rowtype;
--   p          public.tab_pagamentos%rowtype;
--   v_bloq     jsonb := '[]'::jsonb;
--   v_estoque  jsonb;
--   v_pontos   jsonb;
--   v_caixa    jsonb;
--   v_caixa_id bigint;
--   v_dinheiro numeric;
--   v_notas    text;
--   v_cupom    bigint;
--   v_pagos    integer;
-- begin
--   select * into v from public.tab_venda x where x.id = p_venda_id;
--   if not found then return null; end if;
--   select * into p from public.tab_pagamentos x where x.id = v.pagamento_id and x.loja_id = v.loja_id;
--   if exists (select 1 from public.tab_venda_estorno e where e.venda_id = v.id) then
--     v_bloq := v_bloq || jsonb_build_object('codigo', 'venda_ja_estornada');
--   else
--     select count(*) into v_pagos from public.tab_pedidos o
--      where o.id = any(v.pedidos_ids) and o.loja_id = v.loja_id and o.status_pagamento = 'pago' and o.status is distinct from 'cancelado';
--     if p.id is null or v_pagos <> cardinality(v.pedidos_ids) then
--       v_bloq := v_bloq || jsonb_build_object('codigo', 'pedido_nao_consta_como_pago');
--     end if;
--   end if;
--   select string_agg(case d.modelo when 55 then 'NF-e' else 'NFC-e' end || ' nº ' || d.numero || ' (' || d.status || ')', ', ' order by d.numero)
--     into v_notas from public.loja_fiscal_documento d
--    where d.loja_id = v.loja_id and d.pedidos_ids && v.pedidos_ids
--      and d.status in ('reservado', 'assinado', 'enviado', 'autorizado', 'contingencia', 'erro');
--   if v_notas is not null then
--     v_bloq := v_bloq || jsonb_build_object('codigo', 'venda_com_nota_ativa', 'detalhe', v_notas);
--   end if;
--   select coalesce(jsonb_agg(jsonb_build_object('produtoId', a.produto_id, 'produto', a.produto_nome, 'quantidade', a.qtd,
--            'existe', exists (select 1 from public.tab_produtos x where x.id = a.produto_id and x.loja_id = v.loja_id)) order by a.produto_id), '[]'::jsonb)
--     into v_estoque
--     from (select m.produto_id, max(m.produto_nome) as produto_nome, sum(m.estoque_antes - m.estoque_depois)::integer as qtd
--             from public.tab_estoque_mov m
--            where m.loja_id = v.loja_id and m.pagamento_id = v.pagamento_id and m.tipo = 'venda'
--            group by m.produto_id) a
--    where a.qtd > 0;
--   select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'clienteId', t.cliente_id, 'cliente', c.nome, 'tipo', t.tipo, 'pontos', -t.pontos,
--            'saldo', public.app_pp_saldo_pontos(v.loja_id, t.cliente_id)) order by t.id), '[]'::jsonb)
--     into v_pontos
--     from public.tab_fidelidade_transacoes t
--     left join public.tab_clientes c on c.id = t.cliente_id
--    where t.loja_id = v.loja_id and t.pagamento_id = v.pagamento_id;
--   with formas as (
--     select trim(e ->> 'forma') as forma, sum(public.app_pp_numero(e -> 'valor')) as valor
--       from jsonb_array_elements(coalesce(p.detalhes, '[]'::jsonb)) e group by 1
--   ), marcadas as (
--     select f.*, f.forma !~* 'pontos' and (f.forma ilike '%dinheiro%' or exists (
--              select 1 from public.tab_formas_pagamento g where (g.loja_id = v.loja_id or g.loja_id is null) and g.nome = f.forma and g.permite_troco)) as da_troco
--       from formas f
--   ), somadas as (
--     select *, coalesce(sum(valor) filter (where da_troco) over (order by (forma ilike '%dinheiro%') desc, forma rows between unbounded preceding and 1 preceding), 0) as antes
--       from marcadas
--   ), liquidas as (
--     select forma, case when da_troco then valor - least(valor, greatest(0, coalesce(p.troco, 0) - antes)) else valor end as valor from somadas
--   )
--   select coalesce(jsonb_agg(jsonb_build_object('forma', forma, 'valor', round(valor, 2)) order by forma), '[]'::jsonb),
--          coalesce(sum(valor) filter (where forma ilike '%dinheiro%'), 0)
--     into v_caixa, v_dinheiro
--     from liquidas where valor > 0;
--   select c.id into v_caixa_id from public.tab_caixas c where c.loja_id = v.loja_id and c.status = 'aberto' order by c.id desc limit 1;
--   if v_dinheiro > 0 and v_caixa_id is null and exists (select 1 from public.tab_caixas c where c.loja_id = v.loja_id) then
--     v_bloq := v_bloq || jsonb_build_object('codigo', 'abra_o_caixa_para_estornar');
--   end if;
--   select u.id into v_cupom from public.tab_cupom_usos u
--    where v.cupom_codigo is not null and u.loja_id = v.loja_id and upper(u.codigo) = upper(v.cupom_codigo)
--      and u.criado_em = p.criado_em and u.estornado_em is null
--    order by u.id limit 1;
--   return jsonb_build_object('vendaId', v.id, 'lojaId', v.loja_id, 'total', v.total, 'pedidos', v.pedidos_ids, 'bloqueios', v_bloq,
--     'estoque', v_estoque, 'semRegistroDeEstoque', jsonb_array_length(v_estoque) = 0, 'pontos', v_pontos,
--     'caixa', v_caixa, 'caixaId', v_caixa_id, 'cupom', v.cupom_codigo, 'cupomUsoId', v_cupom);
-- end;
-- $$;
-- revoke all on function public.app_pp_estorno_plano(bigint) from public, anon, authenticated;
-- create or replace function public.app_venda_estorno_previa(p_venda_id bigint)
-- returns jsonb language plpgsql stable security definer set search_path = public as $$
-- declare v_loja bigint;
-- begin
--   select x.loja_id into v_loja from public.tab_venda x where x.id = p_venda_id;
--   if v_loja is null or not public.app_pp_gestor_da_loja(v_loja) then raise exception 'venda_nao_encontrada'; end if;
--   return public.app_pp_estorno_plano(p_venda_id);
-- end;
-- $$;
-- revoke all on function public.app_venda_estorno_previa(bigint) from public, anon;
-- grant execute on function public.app_venda_estorno_previa(bigint) to authenticated;
-- create or replace function public.app_venda_estornar(p_venda_id bigint, p_motivo text)
-- returns jsonb language plpgsql security definer set search_path = public as $$
-- declare
--   v_u      public.tab_usuarios%rowtype := public.app_pp_quem_chama();
--   v        public.tab_venda%rowtype;
--   v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
--   v_plano  jsonb;
--   v_item   record;
--   v_bloq   jsonb;
--   v_id     bigint;
-- begin
--   select * into v from public.tab_venda x where x.id = p_venda_id for update;
--   if not found or not public.app_pp_gestor_da_loja(v.loja_id) then raise exception 'venda_nao_encontrada'; end if;
--   if v_motivo is null or length(v_motivo) < 15 then raise exception 'justificativa_obrigatoria'; end if;
--   v_motivo := left(v_motivo, 255);
--   if exists (select 1 from pg_proc f where f.pronamespace = 'public'::regnamespace and f.proname = 'app_assert_business_write_allowed' and f.pronargs = 2) then
--     execute 'select public.app_assert_business_write_allowed(null, null)';
--   end if;
--   perform 1 from public.tab_pedidos o where o.id = any(v.pedidos_ids) and o.loja_id = v.loja_id order by o.id for update;
--   v_plano := public.app_pp_estorno_plano(v.id);
--   v_bloq := v_plano -> 'bloqueios' -> 0;
--   if v_bloq is not null then
--     raise exception '%', v_bloq ->> 'codigo' using detail = coalesce(v_bloq ->> 'detalhe', '');
--   end if;
--   perform set_config('pp.estoque', json_build_object('tipo', 'estorno', 'pagamento_id', v.pagamento_id, 'usuario_id', v_u.id,
--                                                      'motivo', left('Estorno: ' || v_motivo, 200))::text, true);
--   for v_item in
--     select (e ->> 'produtoId')::bigint as produto_id, (e ->> 'quantidade')::integer as quantidade
--       from jsonb_array_elements(v_plano -> 'estoque') e where (e ->> 'existe')::boolean order by 1
--   loop
--     update public.tab_produtos set estoque = coalesce(estoque, 0) + v_item.quantidade where id = v_item.produto_id and loja_id = v.loja_id;
--   end loop;
--   perform set_config('pp.estoque', '', true);
--   insert into public.tab_fidelidade_transacoes (loja_id, cliente_id, pontos, tipo, descricao, usuario_id, pagamento_id)
--   select t.loja_id, t.cliente_id, -t.pontos, t.tipo, left('Estorno: ' || coalesce(t.descricao, 'venda'), 200), v_u.id, t.pagamento_id
--     from public.tab_fidelidade_transacoes t
--    where t.id in (select (e ->> 'id')::bigint from jsonb_array_elements(v_plano -> 'pontos') e)
--    order by t.id;
--   if v_plano ->> 'caixaId' is not null then
--     insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
--     select v.loja_id, (v_plano ->> 'caixaId')::bigint, 'estorno', (e ->> 'valor')::numeric,
--            trim('Estorno ' || (e ->> 'forma') || ' · ' || coalesce(v.mesa, '')), v_u.id
--       from jsonb_array_elements(v_plano -> 'caixa') e;
--   end if;
--   if v_plano ->> 'cupomUsoId' is not null then
--     update public.tab_cupom_usos set estornado_em = now() where id = (v_plano ->> 'cupomUsoId')::bigint and loja_id = v.loja_id;
--     update public.tab_cupons c set quantidade_usada = greatest(0, c.quantidade_usada - 1), atualizado_em = now()
--       from public.tab_cupom_usos u where u.id = (v_plano ->> 'cupomUsoId')::bigint and c.id = u.cupom_id and c.loja_id = v.loja_id;
--   end if;
--   update public.tab_pedidos set status = 'cancelado', status_pagamento = 'aberto', estornado_em = now(), motivo_cancelamento = 'Venda estornada'
--    where id = any(v.pedidos_ids) and loja_id = v.loja_id;
--   insert into public.tab_venda_estorno (loja_id, venda_id, pagamento_id, motivo, usuario_id, usuario_nome, caixa_id, valor, resumo)
--   values (v.loja_id, v.id, v.pagamento_id, v_motivo, v_u.id, v_u.nome, (v_plano ->> 'caixaId')::bigint, v.total, v_plano - 'bloqueios')
--   returning id into v_id;
--   return jsonb_build_object('ok', true, 'estornoId', v_id, 'resumo', v_plano - 'bloqueios');
-- end;
-- $$;
-- revoke all on function public.app_venda_estornar(bigint, text) from public, anon;
-- grant execute on function public.app_venda_estornar(bigint, text) to authenticated;
-- drop function if exists public.app_pp_caixa_unico_aberto(bigint);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
