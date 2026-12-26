-- ════════════════════════════════════════════════════════════
--  391 — Financeiro: a conta vale no dia em que foi paga; convênio, quando é recebido
--
--  Escopo-release: prod
--
--  Antes: dar baixa não guardava o dia do pagamento, e os relatórios usavam a data do
--  lançamento. Aluguel lançado em novembro e pago em dezembro saía em novembro. Venda
--  em convênio contava como dinheiro recebido no dia da venda.
--
--  Agora:
--   * tab_lancamentos.data_pagamento (coluna da 267, até aqui só do convênio) passa a
--     valer para o lançamento manual: a baixa grava o dia, que não pode ser futuro nem de
--     mais de 5 anos atrás (ano digitado errado), e voltar para pendente apaga o dia;
--   * título de convênio pago por qualquer caminho guarda o dia: o aviso de boleto pago
--     (259) não gravava. Baixa de convênio com data futura passa a ser recusada;
--   * conta paga antes desta migration NÃO é alterada: continua na data do lançamento;
--   * app_valores_cobrados informa também quanto da venda foi em convênio, para as
--     Entradas do Dashboard não contarem dinheiro que ainda não chegou.
--
--  Nenhum dado é alterado. Ordem: aplicar a migration e em seguida publicar o app (o app
--  antigo segue funcionando: ignora o campo novo e a baixa grava o dia de hoje).
--  Requer 267, 291 e 390; idempotente.
--
--  Desfazer: bloco "Rollback" no fim do arquivo: volta as funções da 390 e da 291. As datas
--  de pagamento já gravadas ficam.
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_pp_lancamento_conferir()') is null
     or to_regprocedure('public.app_valores_cobrados(bigint)') is null
     or to_regclass('public.tab_venda_estorno') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'tab_lancamentos' and column_name = 'data_pagamento')
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_valores_cobrados(bigint)')
                     and position('taxaEntrega' in p.prosrc) > 0) then
    raise exception 'precheck 391: aplique antes as migrations 267, 291 e 390. Nada foi alterado.';
  end if;
end;
$pre$;

create index if not exists idx_lancamentos_pagamento on public.tab_lancamentos (pagamento_id) where pagamento_id is not null;

-- ── 1. Dia do pagamento (mesmo corpo da 390, com data_pagamento) ──
create or replace function public.app_pp_lancamento_conferir()
returns trigger language plpgsql security invoker set search_path = public as $$
declare
  v_motivo text;
  v_motivos jsonb := coalesce(nullif(current_setting('pp.motivos_da_alteracao', true), ''), '{}')::jsonb - new.id::text;
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  -- Só o banco preenche. Pelo nome, para valer também onde alguma coluna ainda não existe.
  v_reservadas constant text[] := array['documento_fiscal_id', 'empresa_convenio_id', 'fechamento_convenio_id', 'pagamento_id',
                                        'nota_individual_id', 'cliente_id', 'numero_cupom_fiscal'];
begin
  -- O motivo da alteração não fica na conta: vai para a auditoria (app_pp_lancamento_auditar), na mesma transação.
  perform set_config('pp.motivos_da_alteracao', v_motivos::text, true);

  -- Título de convênio: quem dá baixa são as funções do servidor (tela Convênio e aviso de boleto pago).
  if tg_op = 'UPDATE' and new.empresa_convenio_id is not null and new.status = 'pago' and old.status <> 'pago' then
    -- O banco roda em UTC: à noite, o "hoje" dele já é amanhã.
    if new.data_pagamento is null or new.data_pagamento = current_date then
      new.data_pagamento := least(coalesce(new.data_pagamento, v_hoje), v_hoje);
    elsif new.data_pagamento > v_hoje then
      raise exception 'lancamento_pagamento_futuro';
    elsif new.data_pagamento < v_hoje - interval '5 years' then
      raise exception 'lancamento_pagamento_antigo';
    end if;
  end if;

  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if exists (select 1 from unnest(v_reservadas) c where to_jsonb(new) ->> c is not null) then
      raise exception 'lancamento_vinculo_reservado';
    end if;
    if new.status = 'cancelado' then
      raise exception 'lancamento_novo_cancelado';
    end if;
    if new.valor is null or new.valor <= 0 or new.valor = 'NaN'::numeric then
      raise exception 'lancamento_valor_invalido';
    end if;
    -- Pendente não tem pagamento. Pago guarda o dia: sem ele (app antigo), vale hoje.
    if new.status = 'pago' then
      new.data_pagamento := coalesce(new.data_pagamento, v_hoje);
      if new.data_pagamento > v_hoje then
        raise exception 'lancamento_pagamento_futuro';
      elsif new.data_pagamento < v_hoje - interval '5 years' then
        raise exception 'lancamento_pagamento_antigo';
      end if;
    else
      new.data_pagamento := null;
    end if;
    new.criado_em := now();
    new.motivo_alteracao := null;
    new.motivo_cancelamento := null;
    new.cancelado_em := null;
    new.cancelado_por := null;
    return new;
  end if;

  if old.documento_fiscal_id is not null then
    raise exception 'lancamento_da_nota_fiscal';
  end if;
  if old.status = 'cancelado' then
    raise exception 'lancamento_ja_cancelado';
  end if;
  if new.id is distinct from old.id or new.loja_id is distinct from old.loja_id
     or new.criado_em is distinct from old.criado_em
     or exists (select 1 from unnest(v_reservadas) c where to_jsonb(new) -> c is distinct from to_jsonb(old) -> c) then
    raise exception 'lancamento_vinculo_reservado';
  end if;

  if new.status = 'cancelado' then
    v_motivo := left(btrim(coalesce(new.motivo_cancelamento, ''), E' \t\r\n'), 300);
    -- Espaço de qualquer tipo não conta como letra (a mesma conta da tela, em lib/financeiro.js).
    if length(regexp_replace(v_motivo, '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then
      raise exception 'lancamento_motivo_obrigatorio';
    end if;
    -- Cancelar só cancela: os outros dados ficam como estavam.
    new := old;
    new.status := 'cancelado';
    new.motivo_cancelamento := v_motivo;
    new.cancelado_em := now();
    new.cancelado_por := public.app_usuario_id();
    new.atualizado_em := now();
    return new;
  end if;

  if new.valor is distinct from old.valor and (new.valor is null or new.valor <= 0 or new.valor = 'NaN'::numeric) then
    raise exception 'lancamento_valor_invalido';
  end if;
  if new.status = 'pago' then
    -- Conta paga antes da 391 fica sem data de pagamento, e a tela segue usando a data do
    -- lançamento: decisão do Marco, para não mudar relatório já visto. Só a baixa preenche.
    if old.status <> 'pago' or old.data_pagamento is not null then
      new.data_pagamento := coalesce(new.data_pagamento, old.data_pagamento, v_hoje);
    end if;
    if new.data_pagamento is distinct from old.data_pagamento then
      if new.data_pagamento > v_hoje then
        raise exception 'lancamento_pagamento_futuro';
      elsif new.data_pagamento < v_hoje - interval '5 years' then
        raise exception 'lancamento_pagamento_antigo';
      end if;
    end if;
  else
    new.data_pagamento := null;
  end if;
  -- Conta já paga só muda com motivo.
  if old.status = 'pago' and to_jsonb(new) - array['motivo_alteracao', 'atualizado_em'] is distinct from to_jsonb(old) - array['motivo_alteracao', 'atualizado_em'] then
    v_motivo := left(btrim(coalesce(new.motivo_alteracao, ''), E' \t\r\n'), 300);
    if length(regexp_replace(v_motivo, '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then
      raise exception 'lancamento_motivo_da_alteracao';
    end if;
    perform set_config('pp.motivos_da_alteracao', (v_motivos || jsonb_build_object(new.id::text, v_motivo))::text, true);
  end if;
  new.motivo_alteracao := null;
  new.motivo_cancelamento := null;
  new.cancelado_em := null;
  new.cancelado_por := null;
  return new;
end;
$$;

-- ── 2. Parte da venda feita em convênio (mesmo corpo da 291, com "id" e "convenio") ──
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
      from (select g.id, jsonb_build_object('id', g.id, 'pedidos', g.composicao -> 'pedidos', 'taxaServico', g.composicao -> 'taxaServico',
                                            'taxaEntrega', coalesce(g.composicao -> 'taxaEntrega', '0'::jsonb),
                                            'total', g.composicao -> 'total',
                                            'convenio', coalesce(c.valor, 0)) as valor
              from public.tab_pagamentos g
              left join (select l.pagamento_id, sum(l.valor) as valor
                           from public.tab_lancamentos l
                          where l.pagamento_id is not null and l.empresa_convenio_id is not null and l.status <> 'cancelado'
                            and (p_loja_id is null or l.loja_id = p_loja_id)
                          group by l.pagamento_id) c on c.pagamento_id = g.id
             where g.composicao is not null and (p_loja_id is null or g.loja_id = p_loja_id)
               and g.criado_em > now() - interval '400 days'
               and not exists (select 1 from public.tab_venda_estorno e where e.pagamento_id = g.id)
             order by g.id desc
             limit 20000) t), '[]'::jsonb);
end;
$$;
revoke all on function public.app_valores_cobrados(bigint) from public, anon;
grant execute on function public.app_valores_cobrados(bigint) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | true | false
select
  (select position('data_pagamento' in p.prosrc) > 0 from pg_proc p where p.oid = to_regprocedure('public.app_pp_lancamento_conferir()')) as baixa_guarda_o_dia,
  (select position('convenio' in p.prosrc) > 0 from pg_proc p where p.oid = to_regprocedure('public.app_valores_cobrados(bigint)'))      as informa_convenio,
  has_function_privilege('anon', 'public.app_valores_cobrados(bigint)', 'execute')                                                       as visitante_executa;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- create or replace function public.app_pp_lancamento_conferir()
-- returns trigger language plpgsql security invoker set search_path = public as $$
-- declare
--   v_motivo text;
--   v_motivos jsonb := coalesce(nullif(current_setting('pp.motivos_da_alteracao', true), ''), '{}')::jsonb - new.id::text;
--   v_reservadas constant text[] := array['documento_fiscal_id', 'empresa_convenio_id', 'fechamento_convenio_id', 'pagamento_id',
--                                         'nota_individual_id', 'cliente_id', 'numero_cupom_fiscal'];
-- begin
--   perform set_config('pp.motivos_da_alteracao', v_motivos::text, true);
--   if current_user not in ('anon', 'authenticated') then
--     return new;
--   end if;
--   if tg_op = 'INSERT' then
--     if exists (select 1 from unnest(v_reservadas) c where to_jsonb(new) ->> c is not null) then
--       raise exception 'lancamento_vinculo_reservado';
--     end if;
--     if new.status = 'cancelado' then
--       raise exception 'lancamento_novo_cancelado';
--     end if;
--     if new.valor is null or new.valor <= 0 or new.valor = 'NaN'::numeric then
--       raise exception 'lancamento_valor_invalido';
--     end if;
--     new.criado_em := now();
--     new.motivo_alteracao := null;
--     new.motivo_cancelamento := null;
--     new.cancelado_em := null;
--     new.cancelado_por := null;
--     return new;
--   end if;
--   if old.documento_fiscal_id is not null then
--     raise exception 'lancamento_da_nota_fiscal';
--   end if;
--   if old.status = 'cancelado' then
--     raise exception 'lancamento_ja_cancelado';
--   end if;
--   if new.id is distinct from old.id or new.loja_id is distinct from old.loja_id
--      or new.criado_em is distinct from old.criado_em
--      or exists (select 1 from unnest(v_reservadas) c where to_jsonb(new) -> c is distinct from to_jsonb(old) -> c) then
--     raise exception 'lancamento_vinculo_reservado';
--   end if;
--   if new.status = 'cancelado' then
--     v_motivo := left(btrim(coalesce(new.motivo_cancelamento, ''), E' \t\r\n'), 300);
--     if length(regexp_replace(v_motivo, '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then
--       raise exception 'lancamento_motivo_obrigatorio';
--     end if;
--     new := old;
--     new.status := 'cancelado';
--     new.motivo_cancelamento := v_motivo;
--     new.cancelado_em := now();
--     new.cancelado_por := public.app_usuario_id();
--     new.atualizado_em := now();
--     return new;
--   end if;
--   if new.valor is distinct from old.valor and (new.valor is null or new.valor <= 0 or new.valor = 'NaN'::numeric) then
--     raise exception 'lancamento_valor_invalido';
--   end if;
--   if old.status = 'pago' and to_jsonb(new) - array['motivo_alteracao', 'atualizado_em'] is distinct from to_jsonb(old) - array['motivo_alteracao', 'atualizado_em'] then
--     v_motivo := left(btrim(coalesce(new.motivo_alteracao, ''), E' \t\r\n'), 300);
--     if length(regexp_replace(v_motivo, '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then
--       raise exception 'lancamento_motivo_da_alteracao';
--     end if;
--     perform set_config('pp.motivos_da_alteracao', (v_motivos || jsonb_build_object(new.id::text, v_motivo))::text, true);
--   end if;
--   new.motivo_alteracao := null;
--   new.motivo_cancelamento := null;
--   new.cancelado_em := null;
--   new.cancelado_por := null;
--   return new;
-- end;
-- $$;
-- create or replace function public.app_valores_cobrados(p_loja_id bigint default null)
-- returns jsonb language plpgsql stable security definer set search_path = public as $$
-- declare
--   v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
-- begin
--   if not coalesce(v_u.super_admin, false) and (
--        p_loja_id is null or v_u.loja_id is distinct from p_loja_id
--        or not (lower(coalesce(v_u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
--                or coalesce(v_u.ids_acesso, '{}'::text[]) && array['admin', 'cashier'])) then
--     raise exception 'forbidden';
--   end if;
--   return coalesce((
--     select jsonb_agg(t.valor order by t.id desc)
--       from (select g.id, jsonb_build_object('pedidos', g.composicao -> 'pedidos', 'taxaServico', g.composicao -> 'taxaServico',
--                                             'taxaEntrega', coalesce(g.composicao -> 'taxaEntrega', '0'::jsonb),
--                                             'total', g.composicao -> 'total') as valor
--               from public.tab_pagamentos g
--              where g.composicao is not null and (p_loja_id is null or g.loja_id = p_loja_id)
--                and g.criado_em > now() - interval '400 days'
--                and not exists (select 1 from public.tab_venda_estorno e where e.pagamento_id = g.id)
--              order by g.id desc
--              limit 20000) t), '[]'::jsonb);
-- end;
-- $$;
-- drop index if exists public.idx_lancamentos_pagamento;
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
