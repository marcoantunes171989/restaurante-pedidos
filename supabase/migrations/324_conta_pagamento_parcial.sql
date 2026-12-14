-- ════════════════════════════════════════════════════════════
--  324 — Pagamento parcial da conta (mesa/comanda continua aberta).
--
--  Caso de uso: família grande, parte vai embora e paga o que consumiu
--  (ex.: meia porção e 2 bebidas); o restante continua na mesa.
--
--  • tab_conta_parciais: cada recebimento parcial, com os itens pagos.
--    Ligado aos PEDIDOS (não à tela), então vale em qualquer aparelho e
--    acompanha a mesa se ela for transferida ou juntada.
--  • O dinheiro entra no caixa na hora (tab_caixa_mov). No fechamento da
--    conta, app_fechar_conta grava a venda inteira e o lançamento parcial é
--    compensado — nunca conta duas vezes.
--  • Trava em tab_pedidos: conta com parcial aberto só é quitada pela função
--    de fechamento com parciais (nenhuma outra tela cobra o valor cheio).
--
--  app_fechar_conta (291) NÃO muda. Requer 218, 291 e 304. Idempotente.
--
-- Rollback:
-- drop trigger if exists trg_pp_guarda_parcial on public.tab_pedidos;
-- drop function if exists public.app_pp_guarda_parcial();
-- drop function if exists public.app_conta_fechar_com_parciais(bigint[], text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint);
-- drop function if exists public.app_conta_estornar_parcial(bigint, text, bigint);
-- drop function if exists public.app_conta_receber_parcial(text, text[], text, numeric, jsonb, text, bigint);
-- drop function if exists public.app_conta_parciais(bigint);
-- drop function if exists public.app_pp_parcial_json(public.tab_conta_parciais);
-- drop function if exists public.app_pp_exige_caixa(bigint);

-- A tabela tab_conta_parciais fica: é o histórico do dinheiro já recebido.
-- ════════════════════════════════════════════════════════════

create table if not exists public.tab_conta_parciais (
  id            bigint generated always as identity primary key,
  loja_id       bigint not null,
  chave         text not null,
  pedido_ids    text[] not null,
  mesa          text,
  forma         text not null,
  valor         numeric(10,2) not null check (valor > 0),
  itens         jsonb not null default '[]'::jsonb,
  pagador       text,
  caixa_id      bigint,
  caixa_mov_id  bigint,
  usuario_id    bigint,
  usuario_nome  text,
  criado_em     timestamptz not null default now(),
  estornado_em  timestamptz,
  estornado_por text,
  fechado_em    timestamptz,
  pagamento_id  bigint,
  unique (loja_id, chave)
);

create index if not exists idx_conta_parciais_abertos
  on public.tab_conta_parciais (loja_id) where estornado_em is null and fechado_em is null;
create index if not exists idx_conta_parciais_pedidos
  on public.tab_conta_parciais using gin (pedido_ids) where estornado_em is null and fechado_em is null;

-- Sem acesso direto pelo navegador: leitura e escrita só pelas funções abaixo.
alter table public.tab_conta_parciais enable row level security;
revoke all on public.tab_conta_parciais from public, anon, authenticated;
grant select, insert, update, delete on public.tab_conta_parciais to service_role;

-- Quem pode receber nesta empresa (mesma regra de app_fechar_conta).
create or replace function public.app_pp_exige_caixa(p_loja_id bigint)
returns public.tab_usuarios language plpgsql stable security definer set search_path = public as $$
declare v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  if p_loja_id is null then raise exception 'conta_de_empresas_diferentes'; end if;
  -- A conferência de permissão é a que o caixa já usa (app_pode_receber_pagamento).
  if not coalesce(v_u.super_admin, false)
     and (v_u.loja_id is distinct from p_loja_id or not coalesce(public.app_pode_receber_pagamento(p_loja_id), false)) then
    raise exception 'forbidden';
  end if;
  return v_u;
end;
$$;

create or replace function public.app_pp_parcial_json(p public.tab_conta_parciais)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'pedidoIds', to_jsonb(p.pedido_ids), 'mesa', p.mesa, 'forma', p.forma, 'valor', p.valor,
    'itens', p.itens, 'pagador', p.pagador, 'operador', p.usuario_nome, 'criadoEm', p.criado_em);
$$;

create or replace function public.app_conta_parciais(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_pp_exige_caixa(p_loja_id);
  return coalesce((
    select jsonb_agg(public.app_pp_parcial_json(c) order by c.criado_em, c.id)
      from public.tab_conta_parciais c
     where c.loja_id = p_loja_id and c.estornado_em is null and c.fechado_em is null), '[]'::jsonb);
end;
$$;

create or replace function public.app_conta_receber_parcial(
  p_chave      text,
  p_pedido_ids text[],
  p_forma      text,
  p_valor      numeric,
  p_itens      jsonb   default '[]'::jsonb,
  p_pagador    text    default null,
  p_caixa_id   bigint  default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u        public.tab_usuarios%rowtype;
  v_ids      text[];
  v_qtd      integer;
  v_lojas    integer;
  v_loja     bigint;
  v_mesa     text;
  v_compra   bigint;
  v_base     bigint;
  v_entrega  bigint;
  v_cfg      jsonb;
  v_taxa     bigint := 0;
  v_pago     bigint;
  v_valor    bigint := round(coalesce(p_valor, 0) * 100);
  v_forma    text := nullif(trim(coalesce(p_forma, '')), '');
  v_chave    text := nullif(trim(coalesce(p_chave, '')), '');
  v_mov      bigint;
  v_reg      public.tab_conta_parciais%rowtype;
begin
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_pedido_ids, '{}'::text[])) x where x is not null;
  if v_ids is null then raise exception 'conta_sem_pedidos'; end if;

  perform 1 from public.tab_pedidos p where p.id = any(v_ids) order by p.id for update;
  select count(*), count(distinct coalesce(p.loja_id, -1)), max(p.loja_id), (array_agg(p.mesa order by p.criado_em))[1],
         round(coalesce(sum(i.valor), 0) * 100),
         round(coalesce(sum(i.valor) filter (where coalesce(p.mesa, '') !~* '^\s*Externo · (Retirada|Entrega)\y'), 0) * 100),
         round(coalesce(sum(coalesce(p.taxa_entrega, 0)), 0) * 100)
    into v_qtd, v_lojas, v_loja, v_mesa, v_compra, v_base, v_entrega
    from public.tab_pedidos p
    cross join lateral (
      select coalesce(sum(coalesce(public.app_pp_numero(e -> 'price'), 0) * coalesce(public.app_pp_numero(e -> 'quantity'), 0)), 0) as valor
        from jsonb_array_elements(case when jsonb_typeof(p.itens) = 'array' then p.itens else '[]'::jsonb end) e) i
   where p.id = any(v_ids);
  if v_qtd <> cardinality(v_ids) then raise exception 'pedido_nao_encontrado'; end if;
  if v_lojas <> 1 or v_loja is null then raise exception 'conta_de_empresas_diferentes'; end if;
  v_u := public.app_pp_exige_caixa(v_loja);

  -- Repetição do mesmo clique: devolve o que já foi gravado, sem cobrar de novo.
  if v_chave is null then raise exception 'parametro_invalido' using detail = 'chave'; end if;
  select * into v_reg from public.tab_conta_parciais c where c.loja_id = v_loja and c.chave = v_chave;
  if found then return public.app_pp_parcial_json(v_reg); end if;

  if exists (select 1 from public.tab_pedidos p where p.id = any(v_ids) and p.status_pagamento = 'pago') then
    raise exception 'pedido_ja_pago';
  end if;
  if exists (select 1 from public.tab_pedidos p where p.id = any(v_ids) and p.status = 'cancelado') then
    raise exception 'pedido_cancelado_nao_pode_ser_pago';
  end if;
  if v_forma is null or v_valor < 1 then raise exception 'parcela_invalida'; end if;
  -- Convênio e pontos têm regra própria no fechamento: não entram como parcial.
  if v_forma ~* 'pontos' or v_forma ~* 'conv[eê]nio' or exists (
       select 1 from public.tab_formas_pagamento f
        where (f.loja_id = v_loja or f.loja_id is null) and f.nome = v_forma and to_jsonb(f) ->> 'tipo' = 'convenio') then
    raise exception 'forma_nao_aceita_parcial';
  end if;
  if p_caixa_id is null or not exists (
       select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_loja and c.status = 'aberto') then
    raise exception 'caixa_invalido';
  end if;

  select public.app_pp_config_caixa(l.config_caixa) into v_cfg from public.tab_lojas l where l.id = v_loja;
  if (v_cfg #>> '{taxaServico,enabled}')::boolean and v_cfg #>> '{taxaServico,chargingRule}' <> 'nao_cobrar' then
    v_taxa := round(v_base * (v_cfg #>> '{taxaServico,percent}')::numeric / 100);
  end if;
  select coalesce(sum(round(c.valor * 100)), 0) into v_pago
    from public.tab_conta_parciais c
   where c.loja_id = v_loja and c.pedido_ids && v_ids and c.estornado_em is null and c.fechado_em is null;
  if v_pago + v_valor > v_compra + v_taxa + v_entrega then
    raise exception 'parcial_acima_do_saldo' using detail = to_char(greatest(0, v_compra + v_taxa + v_entrega - v_pago) / 100.0, 'FM999999990.00');
  end if;

  insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
  values (v_loja, p_caixa_id, 'venda', v_valor / 100.0,
          'Venda ' || v_forma || ' · ' || coalesce(v_mesa, '') || ' · parcial', v_u.id)
  returning id into v_mov;

  insert into public.tab_conta_parciais (loja_id, chave, pedido_ids, mesa, forma, valor, itens, pagador,
                                         caixa_id, caixa_mov_id, usuario_id, usuario_nome)
  values (v_loja, v_chave, v_ids, v_mesa, v_forma, v_valor / 100.0,
          case when jsonb_typeof(p_itens) = 'array' then p_itens else '[]'::jsonb end,
          left(nullif(trim(coalesce(p_pagador, '')), ''), 60), p_caixa_id, v_mov, v_u.id, to_jsonb(v_u) ->> 'nome')
  returning * into v_reg;
  return public.app_pp_parcial_json(v_reg);
end;
$$;

-- Estorno de um parcial: sempre com PIN do supervisor / fiscal de caixa, conferido no servidor.
create or replace function public.app_conta_estornar_parcial(p_id bigint, p_pin text, p_caixa_id bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_reg public.tab_conta_parciais%rowtype;
  v_u   public.tab_usuarios%rowtype;
  v_aut jsonb;
begin
  select * into v_reg from public.tab_conta_parciais c where c.id = p_id for update;
  if not found then raise exception 'parcial_nao_encontrado'; end if;
  v_u := public.app_pp_exige_caixa(v_reg.loja_id);
  if v_reg.estornado_em is not null or v_reg.fechado_em is not null then raise exception 'parcial_nao_encontrado'; end if;
  v_aut := public.app_caixa_conferir_supervisor(v_reg.loja_id, p_pin);
  if not coalesce((v_aut ->> 'ok')::boolean, false) then raise exception 'pin_invalido'; end if;

  -- Caixa do recebimento ainda aberto: o lançamento é desfeito. Já fechado: sai como estorno do caixa atual.
  if exists (select 1 from public.tab_caixas c where c.id = v_reg.caixa_id and c.status = 'aberto') then
    delete from public.tab_caixa_mov m where m.id = v_reg.caixa_mov_id;
  else
    if p_caixa_id is null or not exists (
         select 1 from public.tab_caixas c where c.id = p_caixa_id and c.loja_id = v_reg.loja_id and c.status = 'aberto') then
      raise exception 'caixa_invalido';
    end if;
    insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
    values (v_reg.loja_id, p_caixa_id, 'estorno', v_reg.valor,
            'Estorno ' || v_reg.forma || ' · ' || coalesce(v_reg.mesa, '') || ' · parcial', v_u.id);
  end if;

  update public.tab_conta_parciais
     set estornado_em = now(), estornado_por = coalesce(v_aut #>> '{autorizador,nome}', to_jsonb(v_u) ->> 'nome')
   where id = v_reg.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Fecha a conta que tem parciais: o servidor junta os parciais às parcelas novas.
create or replace function public.app_conta_fechar_com_parciais(
  p_parciais      bigint[],
  p_pedido_ids    text[],
  p_parcelas      jsonb,
  p_desconto      numeric default 0,
  p_acrescimo     numeric default 0,
  p_taxa_removida boolean default false,
  p_motivo        text    default null,
  p_cupom_codigo  text    default null,
  p_canal         text    default 'interno',
  p_manter_status boolean default false,
  p_caixa_id      bigint  default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_loja     bigint;
  v_abertos  bigint[];
  v_parcelas jsonb;
  v_r        jsonb;
  v_c        public.tab_conta_parciais%rowtype;
begin
  perform 1 from public.tab_pedidos p where p.id = any(p_pedido_ids) order by p.id for update;
  select max(p.loja_id) into v_loja from public.tab_pedidos p where p.id = any(p_pedido_ids);
  perform public.app_pp_exige_caixa(v_loja);

  select coalesce(array_agg(c.id order by c.id), '{}') into v_abertos
    from public.tab_conta_parciais c
   where c.loja_id = v_loja and c.pedido_ids && p_pedido_ids and c.estornado_em is null and c.fechado_em is null;
  -- A tela precisa estar vendo exatamente os mesmos parciais (outro caixa pode ter recebido ou estornado).
  if v_abertos <> coalesce((select array_agg(x order by x) from unnest(p_parciais) x), '{}') then
    raise exception 'parciais_desatualizadas';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('forma', c.forma, 'valor', c.valor) order by c.id), '[]'::jsonb)
    into v_parcelas from public.tab_conta_parciais c where c.id = any(v_abertos);
  v_parcelas := v_parcelas || coalesce(p_parcelas, '[]'::jsonb);

  -- O fechamento vai lançar a venda inteira no caixa: compensa o que os parciais já lançaram.
  if p_caixa_id is not null then
    for v_c in select * from public.tab_conta_parciais c where c.id = any(v_abertos) loop
      if v_c.caixa_id = p_caixa_id then
        delete from public.tab_caixa_mov m where m.id = v_c.caixa_mov_id;
      else
        insert into public.tab_caixa_mov (loja_id, caixa_id, tipo, valor, descricao, usuario_id)
        values (v_loja, p_caixa_id, 'venda', -v_c.valor,
                'Venda ' || v_c.forma || ' · ' || coalesce(v_c.mesa, '') || ' · já recebido em outro caixa', v_c.usuario_id);
      end if;
    end loop;
  end if;

  perform set_config('pp.fechando_parcial', '1', true);
  v_r := public.app_fechar_conta(p_pedido_ids, v_parcelas, p_desconto, p_acrescimo, p_taxa_removida,
                                 p_motivo, p_cupom_codigo, p_canal, p_manter_status, p_caixa_id, true);
  perform set_config('pp.fechando_parcial', '', true);

  update public.tab_conta_parciais
     set fechado_em = now(), pagamento_id = (v_r ->> 'pagamento_id')::bigint
   where id = any(v_abertos);
  return v_r;
end;
$$;

-- Trava: nenhuma outra tela quita nem cancela por cima de um parcial aberto.
create or replace function public.app_pp_guarda_parcial()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status_pagamento = 'pago' and old.status_pagamento is distinct from 'pago'
     and coalesce(current_setting('pp.fechando_parcial', true), '') <> '1'
     and exists (select 1 from public.tab_conta_parciais c
                  where c.pedido_ids @> array[new.id::text] and c.estornado_em is null and c.fechado_em is null) then
    raise exception 'conta_com_pagamento_parcial';
  end if;
  -- Cancelar: barrado se o pedido tem item já pago, ou se era o último pedido que sustentava o parcial.
  if new.status = 'cancelado' and old.status is distinct from 'cancelado'
     and exists (select 1 from public.tab_conta_parciais c
                  where c.pedido_ids @> array[new.id::text] and c.estornado_em is null and c.fechado_em is null
                    and (exists (select 1 from jsonb_array_elements(c.itens) i where i ->> 'pedidoId' = new.id::text)
                         or not exists (select 1 from public.tab_pedidos p
                                         where p.id = any(c.pedido_ids) and p.id <> new.id and p.status <> 'cancelado'))) then
    raise exception 'conta_com_pagamento_parcial';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pp_guarda_parcial on public.tab_pedidos;
create trigger trg_pp_guarda_parcial before update of status, status_pagamento on public.tab_pedidos
  for each row execute function public.app_pp_guarda_parcial();

revoke all on function public.app_pp_exige_caixa(bigint) from public, anon, authenticated;
revoke all on function public.app_pp_parcial_json(public.tab_conta_parciais) from public, anon, authenticated;
revoke all on function public.app_pp_guarda_parcial() from public, anon, authenticated;
revoke all on function public.app_conta_parciais(bigint) from public, anon;
revoke all on function public.app_conta_receber_parcial(text, text[], text, numeric, jsonb, text, bigint) from public, anon;
revoke all on function public.app_conta_estornar_parcial(bigint, text, bigint) from public, anon;
revoke all on function public.app_conta_fechar_com_parciais(bigint[], text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint) from public, anon;
grant execute on function public.app_conta_parciais(bigint) to authenticated, service_role;
grant execute on function public.app_conta_receber_parcial(text, text[], text, numeric, jsonb, text, bigint) to authenticated, service_role;
grant execute on function public.app_conta_estornar_parcial(bigint, text, bigint) to authenticated, service_role;
grant execute on function public.app_conta_fechar_com_parciais(bigint[], text[], jsonb, numeric, numeric, boolean, text, text, text, boolean, bigint) to authenticated, service_role;
