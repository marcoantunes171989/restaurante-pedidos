-- ════════════════════════════════════════════════════════════════════
--  416 — Tesouraria: falta de caixa acima do limite vira título do operador
--
--   * cada empresa define o limite de quebra de caixa (vazio = desligado);
--   * ao CONCLUIR a conferência da tesouraria, falta maior que o limite gera, na mesma transação, uma conta a
--     receber em nome do operador, pelo valor inteiro da falta. Falta até o limite e sobra não geram nada;
--   * reabrir a conferência cancela o título pendente. Com o título já recebido, a reabertura é recusada.
--  Só o banco cria o registro: a tela lê por app_quebra_do_caixa.
-- ════════════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_pp_financeiro_pode(bigint)') is null or to_regprocedure('public.app_pp_quem_chama()') is null
     or to_regclass('public.tab_lancamentos') is null or to_regclass('public.tab_operadores_caixa') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_caixas' and column_name = 'tesouraria_resultado')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_lancamentos' and column_name = 'motivo_cancelamento') then
    raise exception 'precheck 416: aplique antes as migrations 390 e 401. Nada foi alterado.';
  end if;
end;
$pre$;

alter table public.tab_lojas add column if not exists quebra_caixa_limite numeric(12,2) check (quebra_caixa_limite >= 0);
comment on column public.tab_lojas.quebra_caixa_limite is 'Falta de caixa acima deste valor vira título do operador. Vazio: desligado (416).';

create table if not exists public.tab_quebra_caixa (
  id                bigint generated always as identity primary key,
  loja_id           bigint not null references public.tab_lojas(id) on delete restrict,
  caixa_id          bigint not null references public.tab_caixas(id) on delete restrict,
  lancamento_id     bigint not null unique references public.tab_lancamentos(id) on delete restrict,
  operador_nome     text not null,
  valor             numeric(12,2) not null check (valor > 0),
  limite            numeric(12,2) not null,
  caixa_codigo      text,
  empresa_nome      text,
  empresa_documento text,
  criado_em         timestamptz not null default now()
);
create index if not exists idx_quebra_caixa_loja_caixa on public.tab_quebra_caixa (loja_id, caixa_id, id desc);
alter table public.tab_quebra_caixa enable row level security;
revoke all on table public.tab_quebra_caixa from public, anon, authenticated;

create or replace function public.app_pp_operador_do_caixa(p_caixa_id bigint)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select o.nome from public.tab_operadores_caixa o where o.id = coalesce(c.operador_fechamento_id, c.operador_abertura_id)),
                  (select u.nome from public.tab_usuarios u where u.id = c.fechado_por))
    from public.tab_caixas c where c.id = p_caixa_id;
$$;
revoke all on function public.app_pp_operador_do_caixa(bigint) from public, anon, authenticated;

create or replace function public.app_pp_quebra_de_caixa()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  l         public.tab_lojas%rowtype;
  v_falta   numeric;
  v_nome    text;
  v_codigo  text := coalesce(new.codigo_conferencia, 'Caixa ' || new.id);
  v_titulo  bigint;
begin
  if new.tesouraria_status = 'conferido' and old.tesouraria_status is distinct from 'conferido' then
    select * into l from public.tab_lojas x where x.id = new.loja_id;
    v_falta := round(-coalesce((new.tesouraria_resultado ->> 'diferenca')::numeric, 0), 2);
    if l.quebra_caixa_limite is null or v_falta <= l.quebra_caixa_limite or v_falta <= 0 then return new; end if;
    v_nome := public.app_pp_operador_do_caixa(new.id);
    if v_nome is null then return new; end if;  -- sem nome não há de quem cobrar; a tela avisa
    insert into public.tab_lancamentos (loja_id, data, vencimento, descricao, tipo, categoria, valor, status, observacao)
    values (new.loja_id, (now() at time zone 'America/Sao_Paulo')::date, (now() at time zone 'America/Sao_Paulo')::date + 30,
            'Quebra de caixa ' || v_codigo || ' · ' || v_nome, 'receita', 'Quebra de caixa', v_falta, 'pendente',
            'Gerado pela conferência da tesouraria. Limite de quebra: ' || l.quebra_caixa_limite)
    returning id into v_titulo;
    insert into public.tab_quebra_caixa (loja_id, caixa_id, lancamento_id, operador_nome, valor, limite, caixa_codigo, empresa_nome, empresa_documento)
    values (new.loja_id, new.id, v_titulo, v_nome, v_falta, l.quebra_caixa_limite, v_codigo, l.nome, l.documento);
  elsif old.tesouraria_status = 'conferido' and new.tesouraria_status is distinct from 'conferido' then
    -- Trava os títulos antes de olhar: uma baixa em andamento termina primeiro.
    perform 1 from public.tab_lancamentos t join public.tab_quebra_caixa q on q.lancamento_id = t.id
      where q.loja_id = new.loja_id and q.caixa_id = new.id for update of t;
    if exists (select 1 from public.tab_quebra_caixa q join public.tab_lancamentos t on t.id = q.lancamento_id where q.loja_id = new.loja_id and q.caixa_id = new.id and t.status = 'pago') then
      raise exception 'quebra_ja_recebida';
    end if;
    update public.tab_lancamentos t set status = 'cancelado', motivo_cancelamento = 'Conferência da tesouraria reaberta',
           cancelado_em = now(), cancelado_por = public.app_usuario_id(), atualizado_em = now()
      from public.tab_quebra_caixa q where q.loja_id = new.loja_id and q.caixa_id = new.id and t.id = q.lancamento_id and t.status = 'pendente';
  end if;
  return new;
end;
$$;
revoke all on function public.app_pp_quebra_de_caixa() from public, anon, authenticated;
drop trigger if exists tg_caixa_quebra on public.tab_caixas;
create trigger tg_caixa_quebra after update of tesouraria_status on public.tab_caixas
  for each row execute function public.app_pp_quebra_de_caixa();

create or replace function public.app_quebra_config(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  return (select jsonb_build_object('limite', l.quebra_caixa_limite) from public.tab_lojas l where l.id = p_loja_id);
end;
$$;
revoke all on function public.app_quebra_config(bigint) from public, anon;
grant execute on function public.app_quebra_config(bigint) to authenticated;

create or replace function public.app_quebra_definir_limite(p_loja_id bigint, p_limite numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u     public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_antes numeric;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  if p_limite is not null and (p_limite = 'NaN'::numeric or p_limite < 0 or p_limite > 99999999.99 or p_limite <> round(p_limite, 2)) then
    raise exception 'quebra_limite_invalido';
  end if;
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;
  select l.quebra_caixa_limite into v_antes from public.tab_lojas l where l.id = p_loja_id for update;
  if v_antes is distinct from p_limite then
    update public.tab_lojas set quebra_caixa_limite = p_limite where id = p_loja_id;
    insert into public.tab_auditoria (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
    values (p_loja_id, v_u.id, v_u.nome, v_u.email, 'limite_de_quebra_de_caixa', 'loja', p_loja_id, jsonb_build_object('antes', v_antes, 'depois', p_limite), 'alto', 'servidor');
  end if;
  return public.app_quebra_config(p_loja_id);
end;
$$;
revoke all on function public.app_quebra_definir_limite(bigint, numeric) from public, anon;
grant execute on function public.app_quebra_definir_limite(bigint, numeric) to authenticated;

-- O último título do caixa, mesmo cancelado (a tela diz que foi). O vencimento e a situação são os da conta a receber.
create or replace function public.app_quebra_do_caixa(p_caixa_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.tab_caixas%rowtype;
begin
  select * into c from public.tab_caixas x where x.id = p_caixa_id;
  if not found or c.loja_id is null or not coalesce(public.app_pp_financeiro_pode(c.loja_id), false) then raise exception 'tesouraria_caixa_nao_encontrado'; end if;
  return jsonb_build_object(
    'limite', (select l.quebra_caixa_limite from public.tab_lojas l where l.id = c.loja_id),
    'operador', public.app_pp_operador_do_caixa(c.id),
    'titulo', (select jsonb_build_object('numero', q.lancamento_id, 'valor', t.valor, 'limite', q.limite, 'operador', q.operador_nome,
                        'emitidoEm', t.data, 'vencimento', t.vencimento, 'situacao', t.status, 'caixa', q.caixa_codigo,
                        'empresa', q.empresa_nome, 'documento', q.empresa_documento)
                 from public.tab_quebra_caixa q join public.tab_lancamentos t on t.id = q.lancamento_id
                where q.loja_id = c.loja_id and q.caixa_id = c.id order by q.id desc limit 1));
end;
$$;
revoke all on function public.app_quebra_do_caixa(bigint) from public, anon;
grant execute on function public.app_quebra_do_caixa(bigint) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Rollback:
-- begin;
-- drop trigger if exists tg_caixa_quebra on public.tab_caixas;
-- drop function if exists public.app_quebra_do_caixa(bigint);
-- drop function if exists public.app_quebra_definir_limite(bigint, numeric);
-- drop function if exists public.app_quebra_config(bigint);
-- drop function if exists public.app_pp_quebra_de_caixa();
-- drop function if exists public.app_pp_operador_do_caixa(bigint);
-- drop table if exists public.tab_quebra_caixa;
-- alter table public.tab_lojas drop column if exists quebra_caixa_limite;
-- notify pgrst, 'reload schema';
-- commit;
