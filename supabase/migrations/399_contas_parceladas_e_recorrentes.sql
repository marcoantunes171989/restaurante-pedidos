-- ════════════════════════════════════════════════════════════
--  399 — Financeiro: contas parceladas e recorrentes
--
--  Escopo-release: prod
--
--  Antes: aluguel, internet e compra em 10 vezes precisavam ser lançados um a um, todo mês.
--
--  Agora:
--   * parcelada: cria as parcelas de uma vez, com o valor dividido em centavos exatos (a sobra vai
--     nas primeiras). O vencimento segue o dia da primeira; dia 31 vira o último dia do mês;
--   * recorrente (semanal, mensal ou anual): cria as contas dos próximos 60 dias, e sempre pelo
--     menos a próxima pendente. As seguintes são criadas quando alguém da gestão abre o Financeiro. Assim o
--     "total a pagar" não soma um ano de aluguel;
--   * alterar ou cancelar vale só para a conta ou para ela e as próximas pendentes. Conta paga não
--     muda. Cancelar as próximas encerra a repetição;
--   * repetir o mesmo pedido (clique duplo, internet que caiu) não cria a série duas vezes.
--
--  Cada conta criada é um lançamento comum: baixa, cancelamento, motivo e auditoria seguem a 390 e
--  a 391. O vínculo com a série só o banco grava. Lê e grava quem tem o painel administrativo.
--  Nenhum lançamento existente é alterado. Ordem: antes ou depois do app. Requer 063, 390 e 391;
--  idempotente.
--  Desfazer: bloco "Rollback" no fim (ficam a tabela, as colunas e a trava do vínculo, com as séries já criadas).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_pp_financeiro_pode(bigint)') is null
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_pp_lancamento_conferir()') and position('v_hoje' in p.prosrc) > 0)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.tab_lancamentos'::regclass and t.tgname = 'tg_lancamento_auditar') then
    raise exception 'precheck 399: aplique antes as migrations 390 e 391. Nada foi alterado.';
  end if;
end;
$pre$;

create table if not exists public.tab_lancamento_serie (
  id              bigint generated always as identity primary key,
  loja_id         bigint not null references public.tab_lojas(id) on delete cascade,
  chave           uuid not null,
  modo            text not null check (modo in ('parcelada', 'recorrente')),
  intervalo       text not null default 'mensal' check (intervalo in ('semanal', 'mensal', 'anual')),
  parcelas        integer check (parcelas between 2 and 60),
  ancora          date not null,               -- vencimento da parcela ancora_parcela; os outros são contados a partir dele
  ancora_parcela  integer not null default 1,
  geradas         integer not null default 0,
  tipo            text not null check (tipo in ('receita', 'despesa')),
  descricao       text not null,
  categoria       text,
  valor           numeric(12,2) not null check (valor > 0),  -- recorrente: de cada conta; parcelada: o total
  forma_pagamento text,
  observacao      text,
  encerrada_em    timestamptz,
  criado_em       timestamptz not null default now(),
  criado_por      bigint,
  constraint uq_lancamento_serie_chave unique (loja_id, chave),
  constraint chk_lancamento_serie_parcelas check ((modo = 'parcelada') = (parcelas is not null))
);
create index if not exists idx_lancamento_serie_ativa on public.tab_lancamento_serie (loja_id) where modo = 'recorrente' and encerrada_em is null;
alter table public.tab_lancamento_serie enable row level security;
revoke all on table public.tab_lancamento_serie from public, anon, authenticated;

alter table public.tab_lancamentos add column if not exists serie_id bigint references public.tab_lancamento_serie(id) on delete set null;
alter table public.tab_lancamentos add column if not exists parcela  integer;
alter table public.tab_lancamentos add column if not exists parcelas integer;
create unique index if not exists uq_lancamentos_serie_parcela on public.tab_lancamentos (serie_id, parcela) where serie_id is not null;

-- O vínculo com a série só o banco grava.
create or replace function public.app_pp_lancamento_serie_reservada()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') and (case when tg_op = 'INSERT' then new.serie_id is not null or new.parcela is not null or new.parcelas is not null
       else (new.serie_id, new.parcela, new.parcelas) is distinct from (old.serie_id, old.parcela, old.parcelas) end) then
    raise exception 'lancamento_vinculo_reservado';
  end if;
  return new;
end;
$$;
revoke all on function public.app_pp_lancamento_serie_reservada() from public, anon, authenticated;
drop trigger if exists tg_lancamento_serie on public.tab_lancamentos;
create trigger tg_lancamento_serie before insert or update on public.tab_lancamentos
  for each row execute function public.app_pp_lancamento_serie_reservada();

create or replace function public.app_pp_serie_vencimento(p_ancora date, p_intervalo text, p_distancia integer)
returns date language sql immutable as $$
  select (p_ancora + p_distancia * case p_intervalo when 'semanal' then interval '7 days' when 'anual' then interval '1 year' else interval '1 month' end)::date
$$;
revoke all on function public.app_pp_serie_vencimento(date, text, integer) from public, anon, authenticated;

-- Cria as contas que faltam da série (quem chama já conferiu a permissão e travou a linha).
create or replace function public.app_pp_serie_gerar(p_serie bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare
  s        public.tab_lancamento_serie%rowtype;
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dia    date;
  v_criou  integer := 0;
  v_total  bigint;
begin
  select * into s from public.tab_lancamento_serie x where x.id = p_serie;
  if not found or s.encerrada_em is not null then return 0; end if;
  v_total := round(s.valor * 100)::bigint;
  loop
    exit when s.modo = 'parcelada' and s.geradas >= s.parcelas;
    exit when v_criou >= 120;  -- série semanal parada há muito tempo termina na próxima abertura
    v_dia := public.app_pp_serie_vencimento(s.ancora, s.intervalo, s.geradas + 1 - s.ancora_parcela);
    if s.modo = 'recorrente' then
      -- Paga adiantado ou cancelada só ela, a próxima é outra: sempre sobra uma pendente, de onde dá para encerrar.
      exit when s.geradas > 0 and v_dia > v_hoje + 60
        and exists (select 1 from public.tab_lancamentos x where x.serie_id = s.id and x.status = 'pendente' and x.vencimento > v_hoje);
    end if;
    s.geradas := s.geradas + 1;
    insert into public.tab_lancamentos (loja_id, data, vencimento, descricao, tipo, categoria, valor, status, forma_pagamento, observacao, serie_id, parcela, parcelas)
    values (s.loja_id, v_dia, v_dia, s.descricao, s.tipo, s.categoria,
            case when s.modo = 'recorrente' then s.valor
                 else (v_total / s.parcelas + case when s.geradas <= v_total % s.parcelas then 1 else 0 end) / 100.0 end,
            'pendente', s.forma_pagamento, s.observacao, s.id, s.geradas, s.parcelas);
    v_criou := v_criou + 1;
  end loop;
  update public.tab_lancamento_serie x set geradas = s.geradas where x.id = s.id and x.geradas <> s.geradas;
  return v_criou;
end;
$$;
revoke all on function public.app_pp_serie_gerar(bigint) from public, anon, authenticated;

create or replace function public.app_lancamento_serie_criar(p_loja_id bigint, p_chave uuid, p_dados jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_modo  text := p_dados ->> 'modo';
  v_valor numeric := round((p_dados ->> 'valor')::numeric, 2);
  v_n     integer := (p_dados ->> 'parcelas')::integer;
  v_dia   date := (p_dados ->> 'vencimento')::date;
  v_id    bigint;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  if p_chave is null or v_modo is null or v_modo not in ('parcelada', 'recorrente')
     or coalesce(p_dados ->> 'intervalo', 'mensal') not in ('semanal', 'mensal', 'anual')
     or coalesce(p_dados ->> 'tipo', '') not in ('receita', 'despesa') or btrim(coalesce(p_dados ->> 'descricao', '')) = '' then
    raise exception 'serie_dados_invalidos';
  end if;
  if v_dia is null or v_dia < v_hoje - 366 or v_dia > v_hoje + 1830 then raise exception 'serie_vencimento_invalido'; end if;
  if v_modo = 'parcelada' and (v_n is null or v_n < 2 or v_n > 60) then raise exception 'serie_parcelas_invalidas'; end if;
  if v_valor is null or v_valor = 'NaN'::numeric or v_valor <= 0 or v_valor > 99999999 then raise exception 'lancamento_valor_invalido'; end if;
  if v_modo = 'parcelada' then
    if p_dados ->> 'valorDe' = 'parcela' then v_valor := v_valor * v_n; end if;
    if v_valor * 100 < v_n then raise exception 'lancamento_valor_invalido'; end if;
  end if;

  insert into public.tab_lancamento_serie (loja_id, chave, modo, intervalo, parcelas, ancora, tipo, descricao, categoria, valor, forma_pagamento, observacao, criado_por)
  values (p_loja_id, p_chave, v_modo, coalesce(p_dados ->> 'intervalo', 'mensal'), case when v_modo = 'parcelada' then v_n end, v_dia, p_dados ->> 'tipo',
          btrim(p_dados ->> 'descricao'), nullif(btrim(coalesce(p_dados ->> 'categoria', '')), ''), v_valor,
          nullif(btrim(coalesce(p_dados ->> 'formaPagamento', '')), ''), nullif(btrim(coalesce(p_dados ->> 'observacao', '')), ''),
          (select u.id from public.tab_usuarios u where lower(btrim(u.email)) = lower(btrim(public.app_caller_email())) limit 1))
  on conflict on constraint uq_lancamento_serie_chave do nothing
  returning id into v_id;
  if v_id is null then  -- o mesmo pedido outra vez: devolve a série que já existe
    select x.id into v_id from public.tab_lancamento_serie x
     where x.loja_id = p_loja_id and x.chave = p_chave and x.modo = v_modo and x.intervalo = coalesce(p_dados ->> 'intervalo', 'mensal')
       and x.parcelas is not distinct from case when v_modo = 'parcelada' then v_n end and x.ancora = v_dia
       and x.tipo = p_dados ->> 'tipo' and x.descricao = btrim(p_dados ->> 'descricao') and x.valor = v_valor
       and x.categoria is not distinct from nullif(btrim(coalesce(p_dados ->> 'categoria', '')), '')
       and x.forma_pagamento is not distinct from nullif(btrim(coalesce(p_dados ->> 'formaPagamento', '')), '')
       and x.observacao is not distinct from nullif(btrim(coalesce(p_dados ->> 'observacao', '')), '');
    if v_id is null then raise exception 'serie_ja_criada'; end if;  -- a primeira tentativa gravou, e os dados mudaram depois
    return v_id;
  end if;
  perform public.app_pp_serie_gerar(v_id);
  return v_id;
end;
$$;
revoke all on function public.app_lancamento_serie_criar(bigint, uuid, jsonb) from public, anon;
grant execute on function public.app_lancamento_serie_criar(bigint, uuid, jsonb) to authenticated;

-- Cria as próximas contas das recorrentes. Chamada ao abrir o Financeiro; sem nada a criar, só lê.
create or replace function public.app_lancamento_series_completar(p_loja_id bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_quem   text := current_setting('request.jwt.claims', true);
  v_serie  bigint;
  v_criou  integer := 0;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  for v_serie in
    select s.id from public.tab_lancamento_serie s
     where s.loja_id = p_loja_id and s.modo = 'recorrente' and s.encerrada_em is null
       and (public.app_pp_serie_vencimento(s.ancora, s.intervalo, s.geradas + 1 - s.ancora_parcela) <= v_hoje + 60
            or not exists (select 1 from public.tab_lancamentos x where x.serie_id = s.id and x.status = 'pendente' and x.vencimento > v_hoje))
     order by s.id for update skip locked
  loop
    perform set_config('request.jwt.claims', '{}', true);  -- na Auditoria, quem criou foi o banco, não quem abriu a tela
    v_criou := v_criou + public.app_pp_serie_gerar(v_serie);
    perform set_config('request.jwt.claims', coalesce(v_quem, ''), true);
  end loop;
  return v_criou;
end;
$$;
revoke all on function public.app_lancamento_series_completar(bigint) from public, anon;
grant execute on function public.app_lancamento_series_completar(bigint) to authenticated;

-- A conta e a série dela, travadas, para mudar esta e as próximas.
create or replace function public.app_pp_serie_do_lancamento(p_lancamento_id bigint)
returns public.tab_lancamentos language plpgsql security definer set search_path = public as $$
declare l public.tab_lancamentos%rowtype;
begin
  select * into l from public.tab_lancamentos x where x.id = p_lancamento_id;
  if not found or l.loja_id is null or not coalesce(public.app_pp_financeiro_pode(l.loja_id), false) then raise exception 'forbidden'; end if;
  if l.serie_id is null then raise exception 'serie_nao_encontrada'; end if;
  perform 1 from public.tab_lancamento_serie s where s.id = l.serie_id for update;
  select * into l from public.tab_lancamentos x where x.id = p_lancamento_id for update;
  if l.status <> 'pendente' then raise exception 'serie_conta_nao_pendente'; end if;
  return l;
end;
$$;
revoke all on function public.app_pp_serie_do_lancamento(bigint) from public, anon, authenticated;

create or replace function public.app_lancamento_serie_alterar(p_lancamento_id bigint, p_dados jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  l       public.tab_lancamentos%rowtype := public.app_pp_serie_do_lancamento(p_lancamento_id);
  s       public.tab_lancamento_serie%rowtype;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_valor numeric := round((p_dados ->> 'valor')::numeric, 2);
  v_dia   date := (p_dados ->> 'vencimento')::date;
  v_desc  text := btrim(coalesce(p_dados ->> 'descricao', ''));
  v_cat   text := nullif(btrim(coalesce(p_dados ->> 'categoria', '')), '');
  v_forma text := nullif(btrim(coalesce(p_dados ->> 'formaPagamento', '')), '');
  v_combinado date;
  v_recalcula boolean;
  v_mudou integer;
begin
  if v_desc = '' then raise exception 'serie_dados_invalidos'; end if;
  if v_valor is null or v_valor = 'NaN'::numeric or v_valor <= 0 or v_valor > 99999999 then raise exception 'lancamento_valor_invalido'; end if;
  if v_dia is null or (v_dia is distinct from l.vencimento and (v_dia < v_hoje - 366 or v_dia > v_hoje + 1830)) then raise exception 'serie_vencimento_invalido'; end if;
  select * into s from public.tab_lancamento_serie x where x.id = l.serie_id;
  v_combinado := public.app_pp_serie_vencimento(s.ancora, s.intervalo, l.parcela - s.ancora_parcela);
  -- As próximas são recalculadas quando a data foi mudada agora, ou quando só esta conta já estava em outro dia do
  -- mesmo mês (na semanal, da mesma semana). Conta adiada para outro mês não empurra as outras.
  v_recalcula := v_dia is distinct from l.vencimento
    or (v_dia <> v_combinado and date_trunc(case s.intervalo when 'semanal' then 'week' else 'month' end, v_dia)
                               = date_trunc(case s.intervalo when 'semanal' then 'week' else 'month' end, v_combinado));
  -- Se o dia já é o combinado, a referência fica (dia 31 segue 31 depois de fevereiro).
  if v_recalcula and v_dia <> v_combinado then
    s.ancora := v_dia;
    s.ancora_parcela := l.parcela;
  end if;
  update public.tab_lancamento_serie x
     set ancora = s.ancora, ancora_parcela = s.ancora_parcela, descricao = v_desc, categoria = v_cat, forma_pagamento = v_forma,
         valor = case when x.modo = 'recorrente' then v_valor else x.valor end
   where x.id = s.id;
  update public.tab_lancamentos x
     set descricao = v_desc, categoria = v_cat, forma_pagamento = v_forma, valor = v_valor, atualizado_em = now(),
         vencimento = coalesce(n.novo, x.vencimento), data = case when n.novo <> x.vencimento then n.novo else x.data end
    from (select y.id, case when y.id = l.id then v_dia
                            when v_recalcula then public.app_pp_serie_vencimento(s.ancora, s.intervalo, y.parcela - s.ancora_parcela)
                            end as novo  -- nulo: o vencimento da conta fica, mesmo se outra pessoa o mudou agora
            from public.tab_lancamentos y where y.serie_id = l.serie_id and y.parcela >= l.parcela) n
   where x.id = n.id and x.status = 'pendente';
  get diagnostics v_mudou = row_count;
  return v_mudou;
end;
$$;
revoke all on function public.app_lancamento_serie_alterar(bigint, jsonb) from public, anon;
grant execute on function public.app_lancamento_serie_alterar(bigint, jsonb) to authenticated;

create or replace function public.app_lancamento_serie_cancelar(p_lancamento_id bigint, p_motivo text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  l       public.tab_lancamentos%rowtype := public.app_pp_serie_do_lancamento(p_lancamento_id);
  v_mudou integer;
begin
  if length(regexp_replace(coalesce(p_motivo, ''), '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then raise exception 'lancamento_motivo_obrigatorio'; end if;
  update public.tab_lancamento_serie x set encerrada_em = now() where x.id = l.serie_id and x.encerrada_em is null;
  update public.tab_lancamentos x
     set status = 'cancelado', motivo_cancelamento = left(btrim(p_motivo), 300), cancelado_em = now(), atualizado_em = now(),
         cancelado_por = (select u.id from public.tab_usuarios u where lower(btrim(u.email)) = lower(btrim(public.app_caller_email())) limit 1)
   where x.serie_id = l.serie_id and x.parcela >= l.parcela and x.status = 'pendente';
  get diagnostics v_mudou = row_count;
  return v_mudou;
end;
$$;
revoke all on function public.app_lancamento_serie_cancelar(bigint, text) from public, anon;
grant execute on function public.app_lancamento_serie_cancelar(bigint, text) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: 4 | true | false | false
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'app\_lancamento\_serie%')   as funcoes,
  exists (select 1 from pg_trigger where tgname = 'tg_lancamento_serie')                                                  as gatilho,
  has_table_privilege('authenticated', 'public.tab_lancamento_serie', 'select')                                           as logado_le_direto,
  has_function_privilege('anon', 'public.app_lancamento_serie_criar(bigint, uuid, jsonb)', 'execute')                      as visitante_cria;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop function if exists public.app_lancamento_serie_cancelar(bigint, text);
-- drop function if exists public.app_lancamento_serie_alterar(bigint, jsonb);
-- drop function if exists public.app_lancamento_series_completar(bigint);
-- drop function if exists public.app_lancamento_serie_criar(bigint, uuid, jsonb);
-- drop function if exists public.app_pp_serie_do_lancamento(bigint);
-- drop function if exists public.app_pp_serie_gerar(bigint);
-- drop function if exists public.app_pp_serie_vencimento(date, text, integer);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
