-- ════════════════════════════════════════════════════════════
--  291 — Taxa de entrega cobrada no total do pedido (cardápio externo)
--
--  Roda no HOMOLOGAÇÃO e na PRODUÇÃO; rode primeiro no HOMOLOGAÇÃO.
--  PROPOSTA, NÃO EXECUTADA — aplicar só com autorização do Marco, junto com
--  o front que mostra a taxa no caixa e no cardápio (fases 2 e 3). Com o
--  banco novo e o caixa antigo, o fechamento de um pedido de entrega com
--  taxa recusa o valor (o caixa ainda não soma a taxa).
--
--  Antes: a taxa (config_externo.taxaEntrega, cadastrada em Cardápio externo
--  › Entrega e retirada) era só um aviso no cardápio; ninguém cobrava.
--
--  Agora:
--   1) tab_pedidos.taxa_entrega — valor da taxa GUARDADO no pedido na hora
--      em que ele é criado (se a loja mudar a taxa depois, o pedido não muda).
--   2) Gatilho trg_pp_pedido_taxa_entrega (antes de gravar o pedido): pedido
--      "Externo · Entrega" recebe a taxa da loja; qualquer outro fica com 0.
--      O valor vindo de fora é ignorado e não pode ser trocado depois.
--      Vale para todos os caminhos (cardápio, entrega com endereço, robô do
--      WhatsApp) SEM mexer em pub_criar_pedido_v2.
--      Troco: se o cliente informou "troco para", precisa cobrir itens + taxa.
--   3) app_fechar_conta (corpo da 260 + taxa): soma a taxa de entrega ao
--      total, DEPOIS do cupom (cupom não abate a entrega), fora da taxa de
--      serviço e fora da base dos limites de desconto/acréscimo. Pontos de
--      fidelidade NÃO incidem sobre a taxa. Grava "taxaEntrega" na
--      composição do pagamento.
--   4) tab_venda.taxa_entrega + app_pp_registrar_venda (corpo da 225 + taxa)
--      e app_valores_cobrados (corpo da 226 + taxaEntrega) para relatórios.
--
--  Decisões provisórias (aguardam o Marco; fáceis de trocar): taxa fixa por
--  loja; pedido mínimo só sobre os itens (a v2 já faz assim); cupom não abate
--  a taxa; pontos não incidem sobre a taxa; o caixa ainda não remove a taxa.
--
--  Write fence (PDB-I2D1): NÃO muda o manifesto. O gatilho não faz
--  INSERT/UPDATE/DELETE (só ajusta a linha que está sendo gravada) e o probe
--  ignora funções de gatilho; app_fechar_conta e app_pp_registrar_venda já
--  estão em excludedWriters; app_valores_cobrados e o ajudante só leem.
--  pub_criar_pedido_v2 não é tocada.
--
--  Para desfazer: tira o gatilho e o ajudante. As colunas ficam (padrão 0) e as
--  funções novas somam 0 — o comportamento volta a ser o de antes para os
--  pedidos novos. Pedido aberto que já recebeu taxa continua com ela.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop trigger if exists trg_pp_pedido_taxa_entrega on public.tab_pedidos;
-- drop function if exists public.app_pp_pedido_taxa_entrega();
-- drop function if exists public.app_pp_taxa_entrega_da_loja(bigint);

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regprocedure('public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean)') is null
     or to_regprocedure('public.app_pp_registrar_venda(public.tab_pagamentos, text)') is null
     or to_regprocedure('public.app_valores_cobrados(bigint)') is null
     or to_regprocedure('public.app_convenio_empresa_bloqueada(bigint)') is null
     or to_regclass('public.tab_venda') is null then
    raise exception 'precheck 291: faltam as migrations 225/226/260 (caixa, histórico de vendas, convênio); nada foi alterado.';
  end if;
end $$;

-- ── 1) Colunas ─────────────────────────────────────────────
alter table public.tab_pedidos add column if not exists taxa_entrega numeric(10,2) not null default 0;
alter table public.tab_venda  add column if not exists taxa_entrega numeric(14,2) not null default 0;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tab_pedidos_taxa_entrega_chk') then
    alter table public.tab_pedidos add constraint tab_pedidos_taxa_entrega_chk check (taxa_entrega >= 0);
  end if;
end $$;

-- ── 2) Taxa de entrega cadastrada pela loja, em reais ("5,99", "7", 5.5…). Inválida ou ausente = 0. ──
create or replace function public.app_pp_taxa_entrega_da_loja(p_loja_id bigint)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  v_cfg jsonb;
  v_raw text;
  v_s   text;
  v_val numeric := 0;
begin
  select coalesce(l.config_externo, '{}'::jsonb) into v_cfg from public.tab_lojas l where l.id = p_loja_id;
  if v_cfg is null then return 0; end if;
  if jsonb_typeof(v_cfg -> 'taxaEntrega') = 'number' then
    v_val := (v_cfg ->> 'taxaEntrega')::numeric;
  else
    v_raw := coalesce(v_cfg ->> 'taxaEntrega', '');
    v_s := regexp_replace(v_raw, '[^0-9,.]', '', 'g');
    if v_s <> '' then
      if position(',' in v_s) > 0 then
        v_s := replace(replace(v_s, '.', ''), ',', '.');
      end if;
      begin
        v_val := v_s::numeric;
      exception when others then
        v_val := 0;
      end;
    end if;
  end if;
  if v_val is null or v_val < 0 or v_val > 99999999 then return 0; end if;
  return round(v_val, 2);
end;
$$;

-- ── 3) Gatilho: guarda a taxa no pedido de entrega e protege o valor ──
create or replace function public.app_pp_pedido_taxa_entrega()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_itens numeric;
begin
  if tg_op = 'UPDATE' then
    new.taxa_entrega := old.taxa_entrega;   -- valor guardado na criação não muda
    return new;
  end if;

  if coalesce(new.mesa, '') ~* '^\s*Externo · Entrega\y' and new.loja_id is not null then
    new.taxa_entrega := public.app_pp_taxa_entrega_da_loja(new.loja_id);
  else
    new.taxa_entrega := 0;
  end if;

  -- "Troco para" precisa cobrir itens + taxa (a pub_criar_pedido_v2 só confere os itens).
  if new.taxa_entrega > 0 and new.pagamento_troco_para is not null then
    select coalesce(sum(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0)), 0)
      into v_itens
      from jsonb_array_elements(case when jsonb_typeof(new.itens) = 'array' then new.itens else '[]'::jsonb end) e;
    if new.pagamento_troco_para < round(v_itens, 2) + new.taxa_entrega then
      raise exception 'PPV2: O valor deve ser de pelo menos % (total do pedido com a taxa de entrega).',
        ('R$ ' || replace(trim(to_char(round(v_itens, 2) + new.taxa_entrega, '999999990.00')), '.', ','));
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.app_pp_taxa_entrega_da_loja(bigint) from public, anon, authenticated;
revoke all on function public.app_pp_pedido_taxa_entrega() from public, anon, authenticated;

drop trigger if exists trg_pp_pedido_taxa_entrega on public.tab_pedidos;
create trigger trg_pp_pedido_taxa_entrega
  before insert or update of taxa_entrega on public.tab_pedidos
  for each row execute function public.app_pp_pedido_taxa_entrega();

-- ── 4) Histórico de vendas: mesmo corpo da 225, gravando a taxa de entrega ──
create or replace function public.app_pp_registrar_venda(p public.tab_pagamentos, p_origem text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c        jsonb := p.composicao;
  v_ids    text[];
  v_venda  bigint;
  v_tel    text;
  v_nome   text;
  v_qtd    numeric;
  v_custo  numeric;
  v_sem    bigint;
begin
  if p.loja_id is null or c is null or coalesce(jsonb_typeof(c -> 'pedidos'), '') <> 'array' then return; end if;
  if exists (select 1 from public.tab_venda v where v.pagamento_id = p.id) then return; end if;
  select array_agg(x) into v_ids from jsonb_array_elements_text(c -> 'pedidos') x;
  if v_ids is null then return; end if;

  select o.cliente_telefone, o.cliente into v_tel, v_nome from public.tab_pedidos o
   where o.id = any(v_ids) and o.loja_id = p.loja_id
   order by (nullif(trim(coalesce(o.cliente_telefone, '')), '') is null), o.criado_em desc limit 1;

  with itens as (
    select o.id as pedido_id, e as item
      from public.tab_pedidos o
      cross join lateral jsonb_array_elements(case when jsonb_typeof(o.itens) = 'array' then o.itens else '[]'::jsonb end) e
     where o.id = any(v_ids) and o.loja_id = p.loja_id
  ), calculados as (
    select coalesce(public.app_pp_numero(item -> 'quantity'), 0) as quantidade, pr.custo
      from itens i
      left join lateral (
        select nullif(x.custo, 0) as custo from public.tab_produtos x
         where x.loja_id = p.loja_id and (x.id::text = i.item ->> 'productId' or x.nome = i.item ->> 'name')
         order by (x.id::text = i.item ->> 'productId') desc nulls last, x.id limit 1) pr on true
  )
  select coalesce(sum(quantidade), 0), sum(quantidade * custo), count(*) filter (where custo is null)
    into v_qtd, v_custo, v_sem from calculados;

  insert into public.tab_venda (loja_id, pagamento_id, origem, vendido_em, pedidos_ids, mesa, comandas, canal,
    cliente_id, cliente_nome, cliente_telefone, operador_id, operador_nome, formas, subtotal, taxa_servico, taxa_entrega, acrescimo,
    desconto_manual, desconto_cupom, total, troco, cupom_codigo, motivo_ajuste, taxa_removida, qtd_itens, custo_total)
  values (p.loja_id, p.id, p_origem, coalesce(p.criado_em, now()), v_ids, p.mesa, coalesce(p.comandas, '{}'),
    case when coalesce(p.mesa, '') ~* '^\s*Externo · Retirada\y' then 'retirada'
         when coalesce(p.mesa, '') ~* '^\s*Externo · Entrega\y' then 'entrega'
         when coalesce(p.mesa, '') ~* '^\s*Externo' then 'consumo_local' else 'mesa' end,
    public.app_pp_cliente_do_telefone(p.loja_id, v_tel), v_nome, v_tel,
    p.usuario_id, (select u.nome from public.tab_usuarios u where u.id = p.usuario_id), coalesce(p.detalhes, '[]'::jsonb),
    coalesce(public.app_pp_numero(c -> 'subtotal'), 0), coalesce(public.app_pp_numero(c -> 'taxaServico'), 0),
    coalesce(public.app_pp_numero(c -> 'taxaEntrega'), 0),
    coalesce(public.app_pp_numero(c -> 'acrescimo'), 0), coalesce(public.app_pp_numero(c -> 'descontoManual'), 0),
    coalesce(public.app_pp_numero(c -> 'descontoCupom'), 0), p.total, coalesce(p.troco, 0),
    nullif(c ->> 'cupom', ''), nullif(c ->> 'motivoAjuste', ''), coalesce(c ->> 'taxaRemovida', 'false') = 'true',
    v_qtd, case when p_origem = 'venda' and v_sem = 0 then round(v_custo, 2) end)
  returning id into v_venda;

  insert into public.tab_venda_item (venda_id, loja_id, pedido_id, produto_id, produto_nome, categoria, quantidade,
    preco_unitario, total, custo_unitario, detalhes)
  select v_venda, p.loja_id, o.id, pr.id, coalesce(nullif(e ->> 'name', ''), pr.nome, 'Item sem nome'), pr.categoria,
         coalesce(public.app_pp_numero(e -> 'quantity'), 0), coalesce(public.app_pp_numero(e -> 'price'), 0),
         round(coalesce(public.app_pp_numero(e -> 'quantity'), 0) * coalesce(public.app_pp_numero(e -> 'price'), 0), 2),
         case when p_origem = 'venda' then pr.custo end,
         e - 'name' - 'quantity' - 'price' - 'productId'
    from public.tab_pedidos o
    cross join lateral jsonb_array_elements(case when jsonb_typeof(o.itens) = 'array' then o.itens else '[]'::jsonb end) with ordinality as t(e, posicao)
    left join lateral (
      select x.id, x.nome, x.categoria, nullif(x.custo, 0) as custo from public.tab_produtos x
       where x.loja_id = p.loja_id and (x.id::text = e ->> 'productId' or x.nome = e ->> 'name')
       order by (x.id::text = e ->> 'productId') desc nulls last, x.id limit 1) pr on true
   where o.id = any(v_ids) and o.loja_id = p.loja_id
   order by o.criado_em, o.id, t.posicao;
end;
$$;
revoke all on function public.app_pp_registrar_venda(public.tab_pagamentos, text) from public, anon, authenticated;

-- ── 5) Fechamento da conta: mesmo corpo da 260, somando a taxa de entrega ──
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
  v_valor_convenio bigint;
  v_cliente_conv   bigint;
  v_empresa_conv   bigint;
  v_vencimento_conv date;
  v_titulo_conv    bigint;
  v_entrega   bigint := 0;  -- 291: taxa de entrega gravada nos pedidos (centavos)
begin
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_pedido_ids, '{}'::text[])) x where x is not null;
  if v_ids is null then raise exception 'conta_sem_pedidos'; end if;

  perform 1 from public.tab_pedidos p where p.id = any(v_ids) order by p.id for update;
  select count(*), count(distinct coalesce(p.loja_id, -1)), max(p.loja_id), (array_agg(p.mesa order by p.criado_em))[1],
         array_remove(array_agg(distinct p.comanda), null), max(p.cliente_telefone),
         (array_agg(p.cliente_telefone order by p.criado_em desc, p.id desc) filter (where nullif(trim(p.cliente_telefone), '') is not null))[1],
         round(coalesce(sum(i.valor), 0) * 100),
         round(coalesce(sum(i.valor) filter (where coalesce(p.mesa, '') !~* '^\s*Externo · (Retirada|Entrega)\y'), 0) * 100),
         round(coalesce(sum(coalesce(p.taxa_entrega, 0)), 0) * 100)
    into v_qtd, v_lojas, v_loja, v_mesa, v_comandas, v_telefone, v_tel_conta, v_compra, v_base_taxa, v_entrega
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
    v_pct_taxa := (v_cfg #>> '{taxaServico,percent}')::numeric;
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
  -- 291: a taxa de entrega entra depois do cupom (o cupom não abate a entrega).
  v_total := v_antes - v_cupom + v_entrega;
  if v_total < 1 then raise exception 'venda_nao_pode_zerar'; end if;

  if p_parcelas is null or jsonb_typeof(p_parcelas) <> 'array' or jsonb_array_length(p_parcelas) = 0 then
    raise exception 'pagamento_sem_parcelas';
  end if;
  if exists (select 1 from jsonb_array_elements(p_parcelas) e
              where coalesce(public.app_pp_numero(e -> 'valor'), 0) <= 0 or nullif(trim(coalesce(e ->> 'forma', '')), '') is null) then
    raise exception 'parcela_invalida';
  end if;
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

  select * into v_regra from public.tab_fidelidade_regras r
   where r.loja_id = v_loja and r.ativo is not false and r.valor_por_ponto > 0 and r.pontos_por_real > 0
   order by r.id limit 1;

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
    'subtotal', v_compra / 100.0, 'taxaServico', v_taxa / 100.0, 'taxaEntrega', v_entrega / 100.0, 'acrescimo', v_acr / 100.0, 'descontoManual', v_desc / 100.0,
    'descontoCupom', v_cupom / 100.0, 'total', v_total / 100.0, 'cupom', v_codigo, 'motivoAjuste', v_motivo,
    'taxaRemovida', coalesce(p_taxa_removida, false), 'pedidos', to_jsonb(v_ids));
  insert into public.tab_pagamentos (mesa, comandas, total, troco, detalhes, loja_id, composicao, usuario_id)
  values (v_mesa, coalesce(v_comandas, '{}'::text[]), v_total / 100.0, v_troco / 100.0, p_parcelas, v_loja, v_comp, v_u.id)
  returning id into v_pag;

  if v_valor_convenio > 0 then
    v_vencimento_conv := public.app_pp_vencimento_convenio(v_empresa_conv, current_date);
    insert into public.tab_lancamentos (loja_id, data, vencimento, descricao, tipo, categoria, valor, status, forma_pagamento, cliente_id, empresa_convenio_id, pagamento_id)
    values (v_loja, current_date, v_vencimento_conv, 'Venda em convênio · ' || coalesce(v_mesa, ''), 'receita', 'Convênio',
            v_valor_convenio / 100.0, 'pendente', 'Convênio', v_cliente_conv, v_empresa_conv, v_pag)
    returning id into v_titulo_conv;
  end if;

  if p_caixa_id is not null then
    if not exists (select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_loja and c.status = 'aberto') then
      raise exception 'caixa_invalido';
    end if;
    insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
    select v_loja, p_caixa_id, 'venda', c.valor, trim('Venda ' || c.forma || ' · ' || coalesce(v_mesa, '')), v_u.id
      from public.app_pp_parcelas_no_caixa(v_loja, p_parcelas, v_troco / 100.0) c
     where c.valor > 0
     order by c.posicao;
  end if;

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
        select *, case when n < qtd then case when soma > 0 then round((v_total - v_entrega) * peso / soma) else 0 end end as parte from somados
      ), fechadas as (
        select *, coalesce(parte, (v_total - v_entrega) - coalesce(sum(parte) over (), 0)) as centavos from partes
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
                            'forma', v_forma, 'composicao', v_comp, 'tituloConvenioId', v_titulo_conv,
                            'pontos', jsonb_build_object('noServidor', v_no_servidor, 'lancamentos', v_lancados));
end;
$$;

revoke all on function public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean) from public, anon;
grant execute on function public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean) to authenticated;

-- ── 6) Valores cobrados (relatórios): mesmo corpo da 226, devolvendo também a taxa de entrega ──
create or replace function public.app_valores_cobrados(p_loja_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  if not coalesce(v_u.super_admin, false) and (
       p_loja_id is null or v_u.loja_id is distinct from p_loja_id
       or not (lower(coalesce(v_u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
               or coalesce(v_u.ids_acesso, '{}'::text[]) && array['admin', 'cashier'])) then
    raise exception 'forbidden';
  end if;
  return coalesce((
    select jsonb_agg(t.valor order by t.id desc)
      from (select g.id, jsonb_build_object('pedidos', g.composicao -> 'pedidos', 'taxaServico', g.composicao -> 'taxaServico',
                                            'taxaEntrega', coalesce(g.composicao -> 'taxaEntrega', '0'::jsonb),
                                            'total', g.composicao -> 'total') as valor
              from public.tab_pagamentos g
             where g.composicao is not null and (p_loja_id is null or g.loja_id = p_loja_id)
               and g.criado_em > now() - interval '400 days'
               and not exists (select 1 from public.tab_venda_estorno e where e.pagamento_id = g.id)
             order by g.id desc
             limit 20000) t), '[]'::jsonb);
end;
$$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_pedidos' and column_name = 'taxa_entrega') as coluna_no_pedido,
  exists (select 1 from pg_trigger where tgname = 'trg_pp_pedido_taxa_entrega' and not tgisinternal) as gatilho_ativo,
  (select p.prosrc like '%v_entrega%' from pg_proc p where p.oid = to_regprocedure('public.app_fechar_conta(text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint, boolean)')) as fechamento_soma_taxa,
  not has_function_privilege('anon', 'public.app_pp_taxa_entrega_da_loja(bigint)', 'execute') as ajudante_fechado;
