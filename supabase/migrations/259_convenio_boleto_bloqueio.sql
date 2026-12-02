-- ════════════════════════════════════════════════════════════════════════
--  259_convenio_boleto_bloqueio.sql — Boleto do fechamento de Convênio +
--  bloqueio de inadimplência
--
--  Estende o Convênio (258): o fechamento (tab_fechamento_convenio) passa a
--  ter vencimento próprio e campos de boleto bancário (emitido por um
--  provedor externo — ver server/boleto/coraClient.js — e gravado aqui
--  depois pela RPC app_convenio_registrar_boleto). "Gerar fechamento"
--  continua SEM dar baixa (decisão do usuário) — a baixa só acontece quando
--  o boleto é realmente pago: manualmente (app_convenio_dar_baixa, já
--  existente) ou automaticamente, via webhook do provedor
--  (app_convenio_boleto_confirmar_pagamento).
--
--  Bloqueio de inadimplência (decisão do usuário): se a empresa conveniada
--  tem algum fechamento faturado com boleto vencido e não pago,
--  app_fechar_conta passa a RECUSAR novas vendas em Convênio para essa
--  empresa (outras formas de pagamento continuam liberadas normalmente).
--
--  Requer a 258. Tudo aditivo e idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_fechamento_convenio') is null
     or to_regprocedure('public.app_pp_vencimento_convenio(bigint, date)') is null
     or to_regprocedure('public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean)') is null then
    raise exception 'precheck 259: falta a migration 258 (Convênio); nada foi alterado.';
  end if;
end $$;

-- ── Fechamento: vencimento próprio + dados do boleto ───────────────────
alter table public.tab_fechamento_convenio
  add column if not exists vencimento            date,
  add column if not exists boleto_status         text not null default 'nao_emitido'
    check (boleto_status in ('nao_emitido', 'emitido', 'pago', 'vencido', 'cancelado')),
  add column if not exists boleto_id              text,   -- id do boleto no provedor (Cora)
  add column if not exists boleto_url             text,   -- link do boleto/fatura p/ o cliente
  add column if not exists boleto_linha_digitavel text,
  add column if not exists boleto_codigo_barras   text,
  add column if not exists boleto_emitido_em      timestamptz;

-- ── Empresa bloqueada por boleto vencido sem pagamento ──────────────────
create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tab_fechamento_convenio f
     where f.empresa_convenio_id = p_empresa_id
       and f.status = 'faturado'
       and f.boleto_status in ('emitido', 'vencido')
       and f.vencimento is not null
       and f.vencimento < current_date
  );
$$;
revoke all on function public.app_convenio_empresa_bloqueada(bigint) from public, anon;
grant execute on function public.app_convenio_empresa_bloqueada(bigint) to authenticated;

-- ── app_fechar_conta: mesmo corpo da 258, só acrescentando a checagem de
--    inadimplência logo após resolver v_empresa_conv (bloqueia só a venda
--    em Convênio — outras formas de pagamento da mesma conta não são afetadas,
--    porque essa checagem só roda quando v_valor_convenio > 0). ──────────
create or replace function public.app_fechar_conta(
  p_pedido_ids     text[],
  p_parcelas       jsonb,
  p_desconto       numeric default 0,
  p_acrescimo      numeric default 0,
  p_taxa_removida  boolean default false,
  p_motivo         text    default null,
  p_cupom_codigo   text    default null,
  p_canal          text    default 'interno',
  p_manter_status  boolean default false,
  p_caixa_id       bigint  default null,
  p_pontos_no_servidor boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u         public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_ids       text[];
  v_qtd       integer;
  v_lojas     integer;
  v_loja      bigint;
  v_mesa      text;
  v_comandas  text[];
  v_telefone  text;
  v_tel_conta text;
  v_cfg       jsonb;
  v_pct       numeric;
  v_pct_taxa  numeric := 0;
  v_compra    bigint;
  v_base_taxa bigint;
  v_taxa      bigint := 0;
  v_desc      bigint := round(coalesce(p_desconto, 0) * 100);
  v_acr       bigint := round(coalesce(p_acrescimo, 0) * 100);
  v_max       bigint;
  v_antes     bigint;
  v_cupom     bigint := 0;
  v_cupom_r   json;
  v_total     bigint;
  v_recebido  bigint;
  v_em_dinheiro bigint;
  v_troco     bigint;
  v_forma     text;
  v_motivo    text := nullif(trim(coalesce(p_motivo, '')), '');
  v_codigo    text := nullif(trim(coalesce(p_cupom_codigo, '')), '');
  v_comp      jsonb;
  v_pag       bigint;
  v_id        text;
  -- Pontos de fidelidade
  v_regra     public.tab_fidelidade_regras%rowtype;
  v_em_pontos bigint;
  v_usados    bigint := 0;
  v_cliente   bigint;
  v_saldo     bigint;
  v_no_servidor boolean;
  v_por_ponto bigint;
  v_lanc      public.tab_fidelidade_transacoes%rowtype;
  v_lancados  jsonb := '[]'::jsonb;
  v_parte     record;
  -- Convênio (258/259)
  v_valor_convenio bigint;
  v_cliente_conv   bigint;
  v_empresa_conv   bigint;
  v_vencimento_conv date;
begin
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_pedido_ids, '{}'::text[])) x where x is not null;
  if v_ids is null then raise exception 'conta_sem_pedidos'; end if;

  -- Trava os pedidos até o fim: dois caixas não fecham a mesma conta.
  perform 1 from public.tab_pedidos p where p.id = any(v_ids) order by p.id for update;
  select count(*), count(distinct coalesce(p.loja_id, -1)), max(p.loja_id), (array_agg(p.mesa order by p.criado_em))[1],
         array_remove(array_agg(distinct p.comanda), null), max(p.cliente_telefone),
         (array_agg(p.cliente_telefone order by p.criado_em desc, p.id desc) filter (where nullif(trim(p.cliente_telefone), '') is not null))[1],
         round(coalesce(sum(i.valor), 0) * 100),
         round(coalesce(sum(i.valor) filter (where coalesce(p.mesa, '') !~* '^\s*Externo · (Retirada|Entrega)\y'), 0) * 100)
    into v_qtd, v_lojas, v_loja, v_mesa, v_comandas, v_telefone, v_tel_conta, v_compra, v_base_taxa
    from public.tab_pedidos p
    cross join lateral (
      select coalesce(sum(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0)), 0) as valor
        from jsonb_array_elements(case when jsonb_typeof(p.itens) = 'array' then p.itens else '[]'::jsonb end) e) i
   where p.id = any(v_ids);
  if v_qtd <> cardinality(v_ids) then raise exception 'pedido_nao_encontrado'; end if;
  if v_lojas <> 1 or v_loja is null then raise exception 'conta_de_empresas_diferentes'; end if;
  if not coalesce(v_u.super_admin, false)
     and (v_u.loja_id is distinct from v_loja or not ('cashier' = any(coalesce(v_u.ids_acesso, '{}'::text[])))) then
    raise exception 'forbidden';
  end if;
  if exists (select 1 from public.tab_pedidos p where p.id = any(v_ids) and p.status_pagamento = 'pago') then
    raise exception 'pedido_ja_pago';
  end if;
  if exists (select 1 from public.tab_pedidos p where p.id = any(v_ids) and p.status = 'cancelado') then
    raise exception 'pedido_cancelado_nao_pode_ser_pago';
  end if;

  select public.app_pp_config_caixa(l.config_caixa) into v_cfg from public.tab_lojas l where l.id = v_loja;
  if (v_cfg #>> '{taxaServico,enabled}')::boolean and v_cfg #>> '{taxaServico,chargingRule}' <> 'nao_cobrar' then
    v_pct_taxa := (v_cfg #>> '{taxaServico,percent}')::numeric; -- peso de cada pedido no rateio dos pontos
    if not coalesce(p_taxa_removida, false) then
      v_pct := v_pct_taxa;
      v_taxa := round(v_base_taxa * v_pct / 100);
    end if;
  end if;

  if v_desc < 0 or v_acr < 0 then raise exception 'parametro_invalido' using detail = 'desconto ou acréscimo negativo'; end if;
  v_max := public.app_pp_limite_centavos(v_cfg -> 'desconto', v_compra);
  if v_desc > v_max then raise exception 'desconto_acima_do_limite' using detail = to_char(v_max / 100.0, 'FM999999990.00'); end if;
  v_max := public.app_pp_limite_centavos(v_cfg -> 'acrescimo', v_compra);
  if v_acr > v_max then raise exception 'acrescimo_acima_do_limite' using detail = to_char(v_max / 100.0, 'FM999999990.00'); end if;
  if (v_desc > 0 or v_acr > 0) and (v_motivo is null or length(v_motivo) < 3) then raise exception 'motivo_do_ajuste_obrigatorio'; end if;

  v_antes := greatest(0, v_compra + v_taxa + v_acr - v_desc);
  if v_codigo is not null then
    v_cupom_r := public.cupom_validar(v_loja, v_codigo, v_antes / 100.0, case when p_canal = 'externo' then 'externo' else 'interno' end);
    if coalesce((v_cupom_r ->> 'ok')::boolean, false) is not true then
      raise exception 'cupom_recusado' using detail = coalesce(v_cupom_r ->> 'motivo', 'Cupom indisponível.');
    end if;
    v_cupom := least(v_antes, round(coalesce((v_cupom_r ->> 'desconto')::numeric, 0) * 100));
  end if;
  v_total := v_antes - v_cupom;
  if v_total < 1 then raise exception 'venda_nao_pode_zerar'; end if;

  if p_parcelas is null or jsonb_typeof(p_parcelas) <> 'array' or jsonb_array_length(p_parcelas) = 0 then
    raise exception 'pagamento_sem_parcelas';
  end if;
  if exists (select 1 from jsonb_array_elements(p_parcelas) e
              where coalesce(public.app_pp_numero(e -> 'valor'), 0) <= 0 or nullif(trim(coalesce(e ->> 'forma', '')), '') is null) then
    raise exception 'parcela_invalida';
  end if;
  -- Troco só sai de dinheiro (ou de forma cadastrada como "permite troco"); pontos nunca viram troco.
  select coalesce(sum(round(public.app_pp_numero(e -> 'valor') * 100)), 0),
         coalesce(sum(round(public.app_pp_numero(e -> 'valor') * 100)) filter (where e ->> 'forma' !~* 'pontos' and (e ->> 'forma' ilike '%dinheiro%' or exists (
           select 1 from public.tab_formas_pagamento f
            where (f.loja_id = v_loja or f.loja_id is null) and f.nome = e ->> 'forma' and f.permite_troco))), 0),
         coalesce(sum(round(public.app_pp_numero(e -> 'valor') * 100)) filter (where e ->> 'forma' ~* 'pontos'), 0)
    into v_recebido, v_em_dinheiro, v_em_pontos
    from jsonb_array_elements(p_parcelas) e;
  if v_recebido < v_total then raise exception 'valor_recebido_insuficiente' using detail = to_char((v_total - v_recebido) / 100.0, 'FM999999990.00'); end if;
  v_troco := v_recebido - v_total;
  if v_troco > v_em_dinheiro then raise exception 'troco_acima_do_permitido'; end if;

  -- Convênio: alguma parcela usa forma marcada tipo='convenio'? Precisa de cliente
  -- identificado (pelo telefone da conta) vinculado a uma empresa conveniada, e essa
  -- empresa não pode estar bloqueada por boleto vencido sem pagamento (259).
  select coalesce(sum(round(public.app_pp_numero(e -> 'valor') * 100)), 0)
    into v_valor_convenio
    from jsonb_array_elements(p_parcelas) e
   where exists (select 1 from public.tab_formas_pagamento f
                  where (f.loja_id = v_loja or f.loja_id is null) and f.nome = e ->> 'forma' and f.tipo = 'convenio');
  if v_valor_convenio > 0 then
    v_cliente_conv := public.app_pp_cliente_do_telefone(v_loja, v_tel_conta);
    if v_cliente_conv is null then raise exception 'convenio_sem_cliente'; end if;
    select c.empresa_convenio_id into v_empresa_conv from public.tab_clientes c where c.id = v_cliente_conv;
    if v_empresa_conv is null then raise exception 'convenio_sem_empresa'; end if;
    if public.app_convenio_empresa_bloqueada(v_empresa_conv) then raise exception 'convenio_bloqueado_inadimplencia'; end if;
  end if;

  -- Programa de fidelidade da empresa (ligado e com as duas conversões preenchidas).
  select * into v_regra from public.tab_fidelidade_regras r
   where r.loja_id = v_loja and r.ativo is not false and r.valor_por_ponto > 0 and r.pontos_por_real > 0
   order by r.id limit 1;

  -- Pagamento com pontos: só com saldo. A trava no cliente impede gastar o mesmo saldo em duas contas ao mesmo tempo.
  if v_em_pontos > 0 then
    if v_regra.id is null then raise exception 'pontos_indisponiveis'; end if;
    v_cliente := public.app_pp_cliente_do_telefone(v_loja, v_tel_conta);
    if v_cliente is null then raise exception 'pontos_sem_cliente'; end if;
    perform 1 from public.tab_clientes c where c.id = v_cliente for update;
    v_saldo := public.app_pp_saldo_pontos(v_loja, v_cliente);
    v_usados := round(v_em_pontos / 100.0 * v_regra.pontos_por_real);
    if v_usados > v_saldo then
      raise exception 'saldo_de_pontos_insuficiente'
        using detail = to_char(greatest(0, floor(v_saldo * 100 / v_regra.pontos_por_real)) / 100.0, 'FM999999990.00');
    end if;
  end if;

  select string_agg(forma, ' + ' order by valor desc, forma) into v_forma from (
    select trim(e ->> 'forma') as forma, sum(public.app_pp_numero(e -> 'valor')) as valor
      from jsonb_array_elements(p_parcelas) e group by 1) f;

  if v_codigo is not null then
    v_cupom_r := public.cupom_consumir((v_cupom_r ->> 'id')::bigint, v_loja, v_antes / 100.0, v_cupom / 100.0, v_mesa, v_comandas, v_telefone,
                                       case when p_canal = 'externo' then 'externo' else 'interno' end);
    if coalesce((v_cupom_r ->> 'ok')::boolean, false) is not true then
      raise exception 'cupom_recusado' using detail = coalesce(v_cupom_r ->> 'motivo', 'Cupom indisponível.');
    end if;
  end if;

  foreach v_id in array v_ids loop
    perform public.app_pedido_marcar_pago(v_id, v_forma, case when coalesce(p_manter_status, false) then null else 'entregue' end);
  end loop;

  v_comp := jsonb_build_object(
    'subtotal', v_compra / 100.0, 'taxaServico', v_taxa / 100.0, 'acrescimo', v_acr / 100.0, 'descontoManual', v_desc / 100.0,
    'descontoCupom', v_cupom / 100.0, 'total', v_total / 100.0, 'cupom', v_codigo, 'motivoAjuste', v_motivo,
    'taxaRemovida', coalesce(p_taxa_removida, false), 'pedidos', to_jsonb(v_ids));
  insert into public.tab_pagamentos (mesa, comandas, total, troco, detalhes, loja_id, composicao, usuario_id)
  values (v_mesa, coalesce(v_comandas, '{}'::text[]), v_total / 100.0, v_troco / 100.0, p_parcelas, v_loja, v_comp, v_u.id)
  returning id into v_pag;

  -- Convênio (258): gera o título a receber dessa venda, se houve parcela de convênio.
  if v_valor_convenio > 0 then
    v_vencimento_conv := public.app_pp_vencimento_convenio(v_empresa_conv, current_date);
    insert into public.tab_lancamentos (loja_id, data, vencimento, descricao, tipo, categoria, valor, status, forma_pagamento, cliente_id, empresa_convenio_id, pagamento_id)
    values (v_loja, current_date, v_vencimento_conv, 'Venda em convênio · ' || coalesce(v_mesa, ''), 'receita', 'Convênio',
            v_valor_convenio / 100.0, 'pendente', 'Convênio', v_cliente_conv, v_empresa_conv, v_pag);
  end if;

  if p_caixa_id is not null then
    if not exists (select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_loja and c.status = 'aberto') then
      raise exception 'caixa_invalido';
    end if;
    -- No caixa entra o que ficou: o troco já voltou ao cliente (227). Parcela toda devolvida não gera lançamento.
    insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
    select v_loja, p_caixa_id, 'venda', c.valor, trim('Venda ' || c.forma || ' · ' || coalesce(v_mesa, '')), v_u.id
      from public.app_pp_parcelas_no_caixa(v_loja, p_parcelas, v_troco / 100.0) c
     where c.valor > 0
     order by c.posicao;
  end if;

  -- O banco grava os pontos quando o app pede ou quando o navegador já não pode gravar (migration 223).
  v_no_servidor := coalesce(p_pontos_no_servidor, false)
                   or not has_table_privilege('authenticated', 'public.tab_fidelidade_transacoes', 'insert');
  if v_no_servidor and v_regra.id is not null then
    if v_usados > 0 then
      insert into public.tab_fidelidade_transacoes (loja_id, cliente_id, pontos, tipo, descricao, usuario_id, pagamento_id)
      values (v_loja, v_cliente, -v_usados, 'redeem',
              'Pagamento com pontos R$ ' || translate(to_char(v_em_pontos / 100.0, 'FM999,999,990.00'), ',.', '.,'), v_u.id, v_pag)
      returning * into v_lanc;
      v_lancados := v_lancados || to_jsonb(v_lanc);
    end if;

    -- Ganho sobre o total pago: o total é repartido entre os pedidos (itens + taxa) e a parte paga com pontos sai do
    -- primeiro cliente identificado. Como na tela, a ordem é do pedido mais recente para o mais antigo.
    v_por_ponto := round(v_regra.valor_por_ponto * 100);
    for v_parte in
      with pedidos as (
        select p.cliente_telefone as telefone, regexp_replace(coalesce(p.cliente_telefone, ''), '\D', '', 'g') as digitos,
               row_number() over (order by p.criado_em desc, p.id desc) as n, count(*) over () as qtd,
               greatest(0, round(i.valor * 100)
                 + case when coalesce(p.mesa, '') !~* '^\s*Externo · (Retirada|Entrega)\y'
                        then round(round(i.valor * 100) * v_pct_taxa / 100) else 0 end) as peso
          from public.tab_pedidos p
          cross join lateral (
            select coalesce(sum(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0)), 0) as valor
              from jsonb_array_elements(case when jsonb_typeof(p.itens) = 'array' then p.itens else '[]'::jsonb end) e) i
         where p.id = any(v_ids)
      ), somados as (
        select *, sum(peso) over () as soma from pedidos
      ), partes as (
        select *, case when n < qtd then case when soma > 0 then round(v_total * peso / soma) else 0 end end as parte from somados
      ), fechadas as (
        select *, coalesce(parte, v_total - coalesce(sum(parte) over (), 0)) as centavos from partes
      ), clientes as (
        select digitos, (array_agg(telefone order by n))[1] as telefone, min(n) as primeiro, sum(centavos) as centavos
          from fechadas where digitos <> '' group by digitos
      )
      select telefone,
             greatest(0, centavos - case when primeiro = min(primeiro) over () then v_em_pontos else 0 end) as centavos
        from clientes order by primeiro
    loop
      v_cliente := public.app_pp_cliente_do_telefone(v_loja, v_parte.telefone);
      if v_cliente is not null and floor(v_parte.centavos / v_por_ponto) > 0 then
        insert into public.tab_fidelidade_transacoes (loja_id, cliente_id, pontos, tipo, descricao, usuario_id, pagamento_id)
        values (v_loja, v_cliente, floor(v_parte.centavos / v_por_ponto), 'earn',
                'Compra R$ ' || translate(to_char(v_parte.centavos / 100.0, 'FM999,999,990.00'), ',.', '.,'), v_u.id, v_pag)
        returning * into v_lanc;
        v_lancados := v_lancados || to_jsonb(v_lanc);
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'pagamento_id', v_pag, 'total', v_total / 100.0, 'troco', v_troco / 100.0,
                            'forma', v_forma, 'composicao', v_comp,
                            'pontos', jsonb_build_object('noServidor', v_no_servidor, 'lancamentos', v_lancados));
end;
$$;

revoke all on function public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean) from public, anon;
grant execute on function public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean) to authenticated;

-- ── app_convenio_gerar_fechamento: mesmo corpo da 258, só passa a gravar o
--    vencimento do fechamento (mesma regra do título: dia fixo/prazo da empresa) ──
create or replace function public.app_convenio_gerar_fechamento(p_empresa_id bigint, p_titulo_ids bigint[])
returns public.tab_fechamento_convenio
language plpgsql security definer set search_path = public as $$
declare
  v_qtd_invalida integer;
  v_total  numeric;
  v_ini    date;
  v_fim    date;
  v_loja   bigint;
  v_fech   public.tab_fechamento_convenio%rowtype;
begin
  if p_titulo_ids is null or cardinality(p_titulo_ids) = 0 then raise exception 'sem_titulos'; end if;
  perform 1 from public.tab_lancamentos l where l.id = any(p_titulo_ids) order by l.id for update;

  select count(*) into v_qtd_invalida
    from public.tab_lancamentos l
   where l.id = any(p_titulo_ids)
     and (l.empresa_convenio_id is distinct from p_empresa_id or l.status <> 'pendente' or l.fechamento_convenio_id is not null);
  if v_qtd_invalida > 0 then raise exception 'titulo_invalido_para_fechamento'; end if;

  select sum(l.valor), min(l.data), max(l.data), max(l.loja_id)
    into v_total, v_ini, v_fim, v_loja
    from public.tab_lancamentos l
   where l.id = any(p_titulo_ids);
  if coalesce(v_total, 0) <= 0 then raise exception 'sem_titulos'; end if;

  insert into public.tab_fechamento_convenio (loja_id, empresa_convenio_id, periodo_inicio, periodo_fim, valor_total, vencimento, criado_por)
  values (v_loja, p_empresa_id, v_ini, v_fim, v_total, public.app_pp_vencimento_convenio(p_empresa_id, v_fim), auth.uid())
  returning * into v_fech;

  update public.tab_lancamentos set fechamento_convenio_id = v_fech.id, atualizado_em = now()
   where id = any(p_titulo_ids);

  return v_fech;
end;
$$;
revoke all on function public.app_convenio_gerar_fechamento(bigint, bigint[]) from public, anon;
grant execute on function public.app_convenio_gerar_fechamento(bigint, bigint[]) to authenticated;

-- ── Grava o retorno do provedor de boleto no fechamento (depois de emitir) ──
create or replace function public.app_convenio_registrar_boleto(
  p_fechamento_id bigint, p_boleto_id text, p_boleto_url text,
  p_linha_digitavel text default null, p_codigo_barras text default null, p_vencimento date default null
) returns public.tab_fechamento_convenio
language plpgsql security definer set search_path = public as $$
declare
  v_fech public.tab_fechamento_convenio%rowtype;
begin
  update public.tab_fechamento_convenio
     set boleto_id = p_boleto_id, boleto_url = p_boleto_url, boleto_linha_digitavel = p_linha_digitavel,
         boleto_codigo_barras = p_codigo_barras, boleto_status = 'emitido', boleto_emitido_em = now(),
         vencimento = coalesce(p_vencimento, vencimento)
   where id = p_fechamento_id and status = 'faturado'
  returning * into v_fech;
  if v_fech.id is null then raise exception 'fechamento_invalido'; end if;
  return v_fech;
end;
$$;
revoke all on function public.app_convenio_registrar_boleto(bigint, text, text, text, text, date) from public, anon;
grant execute on function public.app_convenio_registrar_boleto(bigint, text, text, text, text, date) to authenticated;

-- ── Confirmação automática de pagamento (webhook do provedor) — mesmo
--    efeito de app_convenio_dar_baixa, + marca o boleto como pago ────────
create or replace function public.app_convenio_boleto_confirmar_pagamento(p_fechamento_id bigint)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.tab_fechamento_convenio
     set status = 'pago', pago_em = now(), boleto_status = 'pago'
   where id = p_fechamento_id and status = 'faturado';
  if not found then raise exception 'fechamento_invalido'; end if;

  update public.tab_lancamentos
     set status = 'pago', atualizado_em = now()
   where fechamento_convenio_id = p_fechamento_id;
end;
$$;
-- Só o service_role chama esta (via webhook no servidor) — nunca o navegador autenticado como lojista.
revoke all on function public.app_convenio_boleto_confirmar_pagamento(bigint) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | false | false
select
  (select p.prosrc like '%convenio_bloqueado_inadimplencia%' from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'app_fechar_conta' limit 1) as bloqueia_inadimplente,
  (select count(*) > 0 from information_schema.columns where table_schema = 'public' and table_name = 'tab_fechamento_convenio' and column_name = 'boleto_status') as tem_coluna_boleto,
  has_function_privilege('authenticated', 'public.app_convenio_boleto_confirmar_pagamento(bigint)', 'execute') as navegador_pode_confirmar_boleto,
  has_function_privilege('anon', 'public.app_convenio_empresa_bloqueada(bigint)', 'execute') as visitante_ve_bloqueio;

-- Rollback:
-- drop function if exists public.app_convenio_boleto_confirmar_pagamento(bigint);
-- drop function if exists public.app_convenio_registrar_boleto(bigint, text, text, text, text, date);
-- drop function if exists public.app_convenio_empresa_bloqueada(bigint);
-- alter table public.tab_fechamento_convenio
--   drop column if exists boleto_emitido_em,
--   drop column if exists boleto_codigo_barras,
--   drop column if exists boleto_linha_digitavel,
--   drop column if exists boleto_url,
--   drop column if exists boleto_id,
--   drop column if exists boleto_status,
--   drop column if exists vencimento;

-- Restaura app_fechar_conta e app_convenio_gerar_fechamento sem as mudanças desta migration —
-- copiar os dois CREATE OR REPLACE FUNCTION da 258_convenio_titulos_a_receber.sql e executar aqui, se precisar.
