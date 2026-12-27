-- ════════════════════════════════════════════════════════════
--  407 — Financeiro: fornecedores e data da compra
--
--  Escopo-release: prod
--
--  Antes: o nome do fornecedor só cabia na descrição da conta, e a compra parcelada não guardava o
--  dia em que foi feita.
--
--  Agora:
--   * cadastro de fornecedores por empresa. Não há exclusão: inativar tira das contas novas e mantém
--     nas antigas e nas que se repetem. Documento igual é recusado; nome igual também, menos quando
--     os dois têm documentos diferentes (filiais);
--   * a despesa pode ter um fornecedor. Ele precisa ser da mesma empresa e estar ativo na hora de ligar;
--   * a compra parcelada guarda a data da compra, que não muda conta nem mês da despesa. Trocar a data
--     exige motivo; informar a que faltava, não;
--   * alteração simultânea do mesmo cadastro é recusada: fica o dado da primeira pessoa;
--   * tudo vai para a Auditoria, com documento, telefone e e-mail mascarados.
--
--  Lê e grava quem tem o painel administrativo (390), com Contas a Pagar não bloqueada (326).
--  Nenhuma conta existente é alterada. Ordem: esta migration e, em seguida, o app. O app antigo segue
--  funcionando e não apaga o fornecedor das contas. Requer 326, 390, 391 e 399; idempotente.
--  Se o Financeiro estiver em uso, desiste em 3 segundos sem alterar nada: rode de novo.
--  Desfazer: bloco "Rollback" no fim. Ficam a tabela, as colunas, as travas e as regras da Auditoria,
--  com o que já foi gravado; aplicar de novo volta a usar tudo.
-- ════════════════════════════════════════════════════════════

begin;

set local lock_timeout = '3s';

do $pre$
declare r record;
begin
  if to_regprocedure('public.app_tela_bloqueada(bigint, text)') is null or to_regprocedure('public.app_pp_financeiro_pode(bigint)') is null
     or to_regprocedure('public.app_pp_serie_do_lancamento(bigint)') is null
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_pp_lancamento_conferir()') and position('v_hoje' in p.prosrc) > 0) then
    raise exception 'precheck 407: aplique antes as migrations 326, 390, 391 e 399. Nada foi alterado.';
  end if;
  -- Estas quatro funções são recriadas abaixo. O corpo precisa ser o da 390/399 ou o desta migration, sem contar
  -- comentário, espaço e fim de linha: se outra mudança passou por elas, para aqui em vez de apagá-la.
  for r in select * from (values
      ('app_pp_serie_gerar', '09e9f3488b6ae83d8886474dac4d9ff0', '089a3f043da4cbfbcc73b443453bb088'),
      ('app_lancamento_serie_criar', '8ca4997f337dbecdf4e083943dea58ae', '33e54e2a932edfb39c6fbeb42694cbd2'),
      ('app_lancamento_serie_alterar', '7dc5d112f6dd3899737b3444c10adfe9', 'b7e9c2c114a8c90f312d068c72f93aea'),
      ('app_pp_lancamento_auditar', '98b90d8285a2ea3fe254fe7e21d1b28e', '90b0cf6f3f193aeb3b2536aef0dfb366')) v(nome, antes, nesta)
  loop
    if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.nome) <> 1
       or not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.nome
                       and md5(btrim(regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))) in (r.antes, r.nesta)) then
      raise exception 'precheck 407: % foi mudada por outra migration. Nada foi alterado.', r.nome;
    end if;
  end loop;
end;
$pre$;

-- ── 1. Cadastro ───────────────────────────────────────────────
create table if not exists public.tab_fornecedores (
  id            bigint generated always as identity primary key,
  loja_id       bigint not null references public.tab_lojas(id) on delete cascade,
  nome          text not null check (length(nome) between 2 and 120),
  documento     text,  -- CPF ou CNPJ, sem pontuação; o CNPJ pode ter letras
  telefone      text check (length(telefone) <= 20),
  email         text check (length(email) <= 120),
  contato       text check (length(contato) <= 80),
  observacao    text check (length(observacao) <= 500),
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default clock_timestamp(),  -- volta com o pedido de mudança: diferente, outra pessoa mudou antes
  nome_chave    text generated always as (lower(nome)) stored,
  constraint uq_fornecedor_loja_id unique (loja_id, id)
);
create unique index if not exists uq_fornecedor_documento on public.tab_fornecedores (loja_id, documento) where documento is not null;
create unique index if not exists uq_fornecedor_nome on public.tab_fornecedores (loja_id, nome_chave) where documento is null;
create index if not exists idx_fornecedor_nome on public.tab_fornecedores (loja_id, nome_chave);
alter table public.tab_fornecedores enable row level security;
revoke all on table public.tab_fornecedores from public, anon, authenticated;

-- ── 2. Fornecedor na conta e data da compra na parcelada ──────
alter table public.tab_lancamentos add column if not exists fornecedor_id bigint;
alter table public.tab_lancamento_serie add column if not exists fornecedor_id bigint;
alter table public.tab_lancamento_serie add column if not exists data_compra date;
do $c$
declare r record;
begin
  for r in select * from (values
      ('tab_lancamentos', 'fk_lancamento_fornecedor', 'foreign key (loja_id, fornecedor_id) references public.tab_fornecedores (loja_id, id)'),
      ('tab_lancamentos', 'chk_lancamento_fornecedor', $q$check (fornecedor_id is null or tipo = 'despesa')$q$),
      ('tab_lancamento_serie', 'fk_lancamento_serie_fornecedor', 'foreign key (loja_id, fornecedor_id) references public.tab_fornecedores (loja_id, id)'),
      ('tab_lancamento_serie', 'chk_lancamento_serie_fornecedor', $q$check (fornecedor_id is null or tipo = 'despesa')$q$),
      ('tab_lancamento_serie', 'chk_lancamento_serie_compra', $q$check (data_compra is null or (modo = 'parcelada' and tipo = 'despesa'))$q$)) v(tabela, nome, regra)
  loop
    if not exists (select 1 from pg_constraint k where k.conrelid = ('public.' || r.tabela)::regclass and k.conname = r.nome) then
      execute format('alter table public.%I add constraint %I %s', r.tabela, r.nome, r.regra);
    end if;
  end loop;
end;
$c$;
create index if not exists idx_lancamentos_fornecedor on public.tab_lancamentos (loja_id, fornecedor_id) where fornecedor_id is not null;
create index if not exists idx_lancamento_serie_fornecedor on public.tab_lancamento_serie (loja_id, fornecedor_id) where fornecedor_id is not null;

-- Fornecedor que pode ser ligado agora. O de outra empresa responde igual ao que não existe.
create or replace function public.app_pp_fornecedor_ativo(p_loja_id bigint, p_id bigint)
returns void language plpgsql stable security definer set search_path = public as $$
declare f public.tab_fornecedores%rowtype;
begin
  select * into f from public.tab_fornecedores x where x.id = p_id and x.loja_id = p_loja_id;
  if not found then raise exception 'fornecedor_invalido'; end if;
  if not f.ativo then raise exception 'fornecedor_inativo' using detail = f.nome; end if;
end;
$$;
revoke all on function public.app_pp_fornecedor_ativo(bigint, bigint) from public, anon, authenticated;

-- Conta gravada direto pelo app. O fornecedor que já estava nela fica, mesmo inativo.
create or replace function public.app_pp_lancamento_fornecedor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.fornecedor_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.fornecedor_id is not distinct from old.fornecedor_id then
    if new.tipo is distinct from 'despesa' then new.fornecedor_id := null; end if;  -- virou receita
    return new;
  end if;
  if new.tipo is distinct from 'despesa' then raise exception 'fornecedor_so_em_despesa'; end if;
  perform public.app_pp_fornecedor_ativo(new.loja_id, new.fornecedor_id);
  return new;
end;
$$;
revoke all on function public.app_pp_lancamento_fornecedor() from public, anon, authenticated;
drop trigger if exists tg_lancamento_fornecedor on public.tab_lancamentos;
create trigger tg_lancamento_fornecedor before insert or update on public.tab_lancamentos
  for each row when (current_user in ('anon', 'authenticated')) execute function public.app_pp_lancamento_fornecedor();

create or replace function public.app_pp_data_da_compra_conferir(p_data date)
returns void language plpgsql stable set search_path = public as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_data is null then raise exception 'serie_compra_vazia'; end if;
  if p_data > v_hoje then raise exception 'serie_compra_futura'; end if;
  if p_data < v_hoje - interval '5 years' then raise exception 'serie_compra_antiga'; end if;
end;
$$;
revoke all on function public.app_pp_data_da_compra_conferir(date) from public, anon, authenticated;

-- ── 3. Funções da 399 e da 390, com o fornecedor e a data da compra ──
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
    insert into public.tab_lancamentos (loja_id, data, vencimento, descricao, tipo, categoria, valor, status, forma_pagamento, observacao, serie_id, parcela, parcelas, fornecedor_id)
    values (s.loja_id, v_dia, v_dia, s.descricao, s.tipo, s.categoria,
            case when s.modo = 'recorrente' then s.valor
                 else (v_total / s.parcelas + case when s.geradas <= v_total % s.parcelas then 1 else 0 end) / 100.0 end,
            'pendente', s.forma_pagamento, s.observacao, s.id, s.geradas, s.parcelas, s.fornecedor_id);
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
  v_forn  bigint := nullif(btrim(p_dados ->> 'fornecedorId'), '')::bigint;
  v_compra date := nullif(btrim(p_dados ->> 'dataCompra'), '')::date;  -- opcional: o site antigo não envia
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
  if v_forn is not null then
    if p_dados ->> 'tipo' <> 'despesa' then raise exception 'fornecedor_so_em_despesa'; end if;
    if not exists (select 1 from public.tab_fornecedores f where f.id = v_forn and f.loja_id = p_loja_id) then raise exception 'fornecedor_invalido'; end if;
  end if;
  if v_compra is not null then
    if v_modo <> 'parcelada' or p_dados ->> 'tipo' <> 'despesa' then raise exception 'serie_compra_so_parcelada'; end if;
    perform public.app_pp_data_da_compra_conferir(v_compra);
  end if;

  insert into public.tab_lancamento_serie (loja_id, chave, modo, intervalo, parcelas, ancora, tipo, descricao, categoria, valor, forma_pagamento, observacao, fornecedor_id, data_compra, criado_por)
  values (p_loja_id, p_chave, v_modo, coalesce(p_dados ->> 'intervalo', 'mensal'), case when v_modo = 'parcelada' then v_n end, v_dia, p_dados ->> 'tipo',
          btrim(p_dados ->> 'descricao'), nullif(btrim(coalesce(p_dados ->> 'categoria', '')), ''), v_valor,
          nullif(btrim(coalesce(p_dados ->> 'formaPagamento', '')), ''), nullif(btrim(coalesce(p_dados ->> 'observacao', '')), ''), v_forn, v_compra,
          (select u.id from public.tab_usuarios u where lower(btrim(u.email)) = lower(btrim(public.app_caller_email())) limit 1))
  on conflict on constraint uq_lancamento_serie_chave do nothing
  returning id into v_id;
  if v_id is null then  -- o mesmo pedido outra vez: devolve a série que já existe
    select x.id into v_id from public.tab_lancamento_serie x
     where x.loja_id = p_loja_id and x.chave = p_chave and x.modo = v_modo and x.intervalo = coalesce(p_dados ->> 'intervalo', 'mensal')
       and x.parcelas is not distinct from case when v_modo = 'parcelada' then v_n end and x.ancora = v_dia
       and x.fornecedor_id is not distinct from v_forn and x.data_compra is not distinct from v_compra
       and x.tipo = p_dados ->> 'tipo' and x.descricao = btrim(p_dados ->> 'descricao') and x.valor = v_valor
       and x.categoria is not distinct from nullif(btrim(coalesce(p_dados ->> 'categoria', '')), '')
       and x.forma_pagamento is not distinct from nullif(btrim(coalesce(p_dados ->> 'formaPagamento', '')), '')
       and x.observacao is not distinct from nullif(btrim(coalesce(p_dados ->> 'observacao', '')), '');
    if v_id is null then raise exception 'serie_ja_criada'; end if;  -- a primeira tentativa gravou, e os dados mudaram depois
    return v_id;
  end if;
  -- Só na série nova: o pedido repetido não falha se o fornecedor foi inativado depois.
  if v_forn is not null then perform public.app_pp_fornecedor_ativo(p_loja_id, v_forn); end if;
  perform public.app_pp_serie_gerar(v_id);
  return v_id;
end;
$$;
revoke all on function public.app_lancamento_serie_criar(bigint, uuid, jsonb) from public, anon;
grant execute on function public.app_lancamento_serie_criar(bigint, uuid, jsonb) to authenticated;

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
  v_mexeu boolean := p_dados ? 'fornecedorId';  -- sem a chave, cada conta fica com o fornecedor que tem
  v_forn  bigint := nullif(btrim(p_dados ->> 'fornecedorId'), '')::bigint;
begin
  if v_desc = '' then raise exception 'serie_dados_invalidos'; end if;
  if v_valor is null or v_valor = 'NaN'::numeric or v_valor <= 0 or v_valor > 99999999 then raise exception 'lancamento_valor_invalido'; end if;
  if v_dia is null or (v_dia is distinct from l.vencimento and (v_dia < v_hoje - 366 or v_dia > v_hoje + 1830)) then raise exception 'serie_vencimento_invalido'; end if;
  if v_forn is not null then
    if l.tipo <> 'despesa' then raise exception 'fornecedor_so_em_despesa'; end if;
    perform public.app_pp_fornecedor_ativo(l.loja_id, v_forn);
  end if;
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
         fornecedor_id = case when v_mexeu and x.tipo = 'despesa' then v_forn else x.fornecedor_id end,
         valor = case when x.modo = 'recorrente' then v_valor else x.valor end
   where x.id = s.id;
  update public.tab_lancamentos x
     set descricao = v_desc, categoria = v_cat, forma_pagamento = v_forma, valor = v_valor, atualizado_em = now(),
         fornecedor_id = case when v_mexeu and x.tipo = 'despesa' then v_forn else x.fornecedor_id end,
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

create or replace function public.app_pp_lancamento_auditar()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ignorar constant text[] := array['atualizado_em', 'cancelado_em', 'cancelado_por'];
  v_antes jsonb;
  v_depois jsonb;
  v_linha public.tab_lancamentos%rowtype;
  v_email text := nullif(lower(btrim(coalesce(public.app_caller_email(), ''))), '');
  v_user  public.tab_usuarios%rowtype;
  v_acao  text;
  v_risco text := 'medio';
begin
  if tg_op = 'DELETE' then v_linha := old; else v_linha := new; end if;
  if v_linha.documento_fiscal_id is not null or v_linha.empresa_convenio_id is not null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_acao := 'criar';
  elsif tg_op = 'DELETE' then
    v_acao := 'excluir';
    v_risco := 'critico';
  else
    select jsonb_object_agg(d.key, d.value), jsonb_object_agg(d.key, to_jsonb(old) -> d.key)
      into v_depois, v_antes
      from jsonb_each(to_jsonb(new) - v_ignorar) d
     where d.value is distinct from (to_jsonb(old) -> d.key);
    if v_depois is null then return null; end if;
    if new.status = 'cancelado' and old.status <> 'cancelado' then
      v_acao := 'cancelar';
      v_risco := 'alto';
    elsif new.status = 'pago' and old.status = 'pendente' then
      v_acao := 'baixar';
      -- Baixa que também troca valor ou outro dado não é uma baixa comum.
      if v_depois - array['status', 'data_pagamento'] <> '{}'::jsonb then v_risco := 'alto'; end if;
    else
      v_acao := 'editar';
      if old.status = 'pago' then v_risco := 'alto'; end if;
    end if;
  end if;

  if v_email is not null then
    select * into v_user from public.tab_usuarios u where lower(btrim(u.email)) = v_email limit 1;
  end if;

  -- O nome no lugar do número, como estava no dia.
  if v_depois ? 'fornecedor_id' then
    v_antes := (v_antes - 'fornecedor_id') || jsonb_build_object('fornecedor', (select f.nome from public.tab_fornecedores f where f.id = old.fornecedor_id));
    v_depois := (v_depois - 'fornecedor_id') || jsonb_build_object('fornecedor', (select f.nome from public.tab_fornecedores f where f.id = new.fornecedor_id));
  end if;

  insert into public.tab_auditoria
    (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, dados_anteriores, dados_novos, nivel_risco, origem)
  values
    ((select l.id from public.tab_lojas l where l.id = v_linha.loja_id), v_user.id,
     coalesce(nullif(btrim(v_user.nome), ''), v_email, 'Banco de dados'), v_email,
     v_acao, 'lancamento', v_linha.id,
     jsonb_build_object('descricao', v_linha.descricao, 'tipo', v_linha.tipo, 'valor', v_linha.valor, 'situacao', v_linha.status,
       'fornecedor', (select f.nome from public.tab_fornecedores f where f.id = v_linha.fornecedor_id),
       'data_compra', (select x.data_compra from public.tab_lancamento_serie x where x.id = v_linha.serie_id),
       'data', v_linha.data, 'vencimento', v_linha.vencimento, 'motivo', coalesce(v_linha.motivo_cancelamento,
         nullif(current_setting('pp.motivos_da_alteracao', true), '')::jsonb ->> v_linha.id::text)),
     v_antes, v_depois, v_risco, 'servidor');
  return null;
end;
$$;
revoke all on function public.app_pp_lancamento_auditar() from public, anon, authenticated;

-- ── 4. Auditoria de fornecedor: só a gestão lê, só o banco grava ──
drop policy if exists pp_auditoria_fornecedor_ler on public.tab_auditoria;
create policy pp_auditoria_fornecedor_ler on public.tab_auditoria as restrictive for select
  using (entidade is distinct from 'fornecedor' or (select public.app_pp_financeiro_pode(public.app_loja_id())));
-- Outra grafia, letra de outro alfabeto e origem "servidor" já são recusadas pela regra da 390.
drop policy if exists pp_auditoria_fornecedor_inserir on public.tab_auditoria;
create policy pp_auditoria_fornecedor_inserir on public.tab_auditoria as restrictive for insert
  with check (regexp_replace(translate(lower(coalesce(entidade, '')), 'éèêëóòõôöÉÈÊËÓÒÕÔÖ', 'eeeeoooooeeeeooooo'), '[^a-z]', '', 'g') <> 'fornecedor');

-- Quem grava é conferido antes. Na manutenção do banco, nada é gravado.
create or replace function public.app_pp_fornecedores_exigir(p_loja_id bigint, p_grava boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  if not coalesce(public.app_is_super(), false) and public.app_tela_bloqueada(p_loja_id, 'contas-pagar') then
    raise exception 'Este módulo não está liberado para a sua empresa. Os registros continuam guardados.' using errcode = '42501';
  end if;
  if p_grava and to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;
end;
$$;
revoke all on function public.app_pp_fornecedores_exigir(bigint, boolean) from public, anon, authenticated;

create or replace function public.app_pp_fornecedores_auditar(p_loja_id bigint, p_acao text, p_entidade text, p_id bigint, p_dados jsonb, p_antes jsonb, p_depois jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_email text := nullif(lower(btrim(coalesce(public.app_caller_email(), ''))), '');
  v_user  public.tab_usuarios%rowtype;
begin
  select * into v_user from public.tab_usuarios u where lower(btrim(u.email)) = v_email limit 1;
  insert into public.tab_auditoria (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, dados_anteriores, dados_novos, nivel_risco, origem)
  values (p_loja_id, v_user.id, coalesce(nullif(btrim(v_user.nome), ''), v_email, 'Banco de dados'), v_email, p_acao, p_entidade, p_id, p_dados, p_antes, p_depois, 'medio', 'servidor');
end;
$$;
revoke all on function public.app_pp_fornecedores_auditar(bigint, text, text, bigint, jsonb, jsonb, jsonb) from public, anon, authenticated;

-- CPF, CNPJ e CNPJ com letras, pelos dígitos verificadores (a mesma conta de src/lib/emitenteFiscalService.js).
create or replace function public.app_pp_documento_valido(p_doc text)
returns boolean language plpgsql immutable set search_path = public as $$
declare
  v_ciclo integer := case when length(p_doc) = 11 then 99 else 8 end;
  v_resto integer;
begin
  if p_doc !~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$' or p_doc ~ '^([0-9])\1+$' then return false; end if;
  for k in length(p_doc) - 2 .. length(p_doc) - 1 loop
    select sum((ascii(substr(p_doc, i, 1)) - 48) * (2 + (k - i) % v_ciclo)) % 11 into v_resto from generate_series(1, k) i;
    if substr(p_doc, k + 1, 1) <> (case when v_resto < 2 then 0 else 11 - v_resto end)::text then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.app_pp_documento_valido(text) from public, anon, authenticated;

create or replace function public.app_pp_fornecedor_json(f public.tab_fornecedores)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('id', f.id, 'nome', f.nome, 'documento', f.documento, 'telefone', f.telefone, 'email', f.email, 'contato', f.contato,
    'observacao', f.observacao, 'ativo', f.ativo, 'atualizadoEm', f.atualizado_em);
$$;
revoke all on function public.app_pp_fornecedor_json(public.tab_fornecedores) from public, anon, authenticated;

-- O cadastro como vai para a Auditoria.
create or replace function public.app_pp_fornecedor_mascarado(f public.tab_fornecedores)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('nome', f.nome, 'documento', '***' || right(f.documento, 2),
    'telefone', '***' || case when length(f.telefone) >= 8 then right(f.telefone, 2) else '' end,
    'email', case when f.email like '_%@_%' then left(f.email, 1) || '***@' || split_part(f.email, '@', 2) else '***' || left(f.email, 0) end,
    'contato', f.contato, 'observacao', f.observacao);
$$;
revoke all on function public.app_pp_fornecedor_mascarado(public.tab_fornecedores) from public, anon, authenticated;

-- ── 5. Funções da tela ────────────────────────────────────────

-- "vinculo": as funções das contas sabem do fornecedor? Reaplicar a 390 ou a 399 por cima desta desliga.
create or replace function public.app_fornecedores(p_loja_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.app_pp_fornecedores_exigir(p_loja_id, false);
  return jsonb_build_object(
    'vinculo', (select count(*) = 4 from pg_proc p where p.pronamespace = 'public'::regnamespace and position('fornecedor_id' in p.prosrc) > 0
                  and p.proname in ('app_pp_serie_gerar', 'app_lancamento_serie_criar', 'app_lancamento_serie_alterar', 'app_pp_lancamento_auditar')),
    'fornecedores', coalesce((select jsonb_agg(public.app_pp_fornecedor_json(f) order by f.nome_chave, f.id) from public.tab_fornecedores f where f.loja_id = p_loja_id), '[]'::jsonb));
end;
$$;
revoke all on function public.app_fornecedores(bigint) from public, anon;
grant execute on function public.app_fornecedores(bigint) to authenticated;

-- Sem p_id, cadastra; se já existe, devolve o cadastro com "jaExistia", sem gravar.
-- Com p_id, muda só os campos que vieram: vazio esvazia, ausente fica. "completar": informa o documento que faltava.
create or replace function public.app_fornecedor_salvar(p_loja_id bigint, p_id bigint, p_dados jsonb, p_atualizado_em timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  f        public.tab_fornecedores%rowtype;
  n        public.tab_fornecedores%rowtype;
  o        public.tab_fornecedores%rowtype;
  v_antes  jsonb;
  v_depois jsonb;
begin
  perform public.app_pp_fornecedores_exigir(p_loja_id, true);
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then raise exception 'fornecedor_dados_invalidos'; end if;
  perform pg_advisory_xact_lock(hashtextextended('fornecedores:' || p_loja_id, 0));  -- um cadastro por vez na empresa: o clique duplo acha o primeiro
  if p_id is not null then
    select * into f from public.tab_fornecedores x where x.id = p_id and x.loja_id = p_loja_id for update;
    if not found then raise exception 'fornecedor_invalido'; end if;
  end if;

  n := f;
  -- Espaço de qualquer tipo, inclusive o invisível, vira um só.
  if p_id is null or p_dados ? 'nome' then n.nome := btrim(regexp_replace(coalesce(p_dados ->> 'nome', ''), '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]+', ' ', 'g')); end if;
  if p_dados ? 'documento' then n.documento := nullif(upper(regexp_replace(p_dados ->> 'documento', '[.\-/\s]', '', 'g')), ''); end if;
  if p_dados ? 'telefone' then n.telefone := nullif(btrim(p_dados ->> 'telefone'), ''); end if;
  if p_dados ? 'email' then n.email := nullif(btrim(p_dados ->> 'email'), ''); end if;
  if p_dados ? 'contato' then n.contato := nullif(btrim(p_dados ->> 'contato'), ''); end if;
  if p_dados ? 'observacao' then n.observacao := nullif(btrim(p_dados ->> 'observacao'), ''); end if;
  if length(replace(n.nome, ' ', '')) < 2 then raise exception 'fornecedor_nome_curto'; end if;
  if length(n.nome) > 120 or length(n.telefone) > 20 or length(n.email) > 120 or length(n.contato) > 80 or length(n.observacao) > 500 then raise exception 'fornecedor_dados_invalidos'; end if;
  if n.documento is distinct from f.documento and n.documento is not null and not public.app_pp_documento_valido(n.documento) then raise exception 'fornecedor_documento_invalido'; end if;

  if p_id is not null then
    if (n.nome, n.documento, n.telefone, n.email, n.contato, n.observacao) is not distinct from (f.nome, f.documento, f.telefone, f.email, f.contato, f.observacao) then
      return public.app_pp_fornecedor_json(f);  -- já está como foi pedido (clique duplo)
    end if;
    if p_atualizado_em is distinct from f.atualizado_em then raise exception 'fornecedor_alterado_por_outro'; end if;
    if coalesce((p_dados ->> 'completar')::boolean, false) and not f.ativo then raise exception 'fornecedor_inativo' using detail = f.nome; end if;
  end if;

  -- O mesmo documento vem antes do mesmo nome. Nome igual só passa quando os dois têm documento.
  select * into o from public.tab_fornecedores x
   where x.loja_id = p_loja_id and x.id is distinct from p_id
     and (x.documento = n.documento or (x.nome_chave = lower(n.nome) and (x.documento is null or n.documento is null)))
   order by (x.documento = n.documento) desc nulls last, x.ativo desc, x.id limit 1;
  if found then
    if p_id is null then return public.app_pp_fornecedor_json(o) || jsonb_build_object('jaExistia', true); end if;
    raise exception 'fornecedor_repetido' using detail = o.nome;
  end if;

  if p_id is null then
    insert into public.tab_fornecedores (loja_id, nome, documento, telefone, email, contato, observacao)
    values (p_loja_id, n.nome, n.documento, n.telefone, n.email, n.contato, n.observacao) returning * into n;
    perform public.app_pp_fornecedores_auditar(p_loja_id, 'criar', 'fornecedor', n.id, jsonb_strip_nulls(public.app_pp_fornecedor_mascarado(n)), null, null);
    return public.app_pp_fornecedor_json(n);
  end if;

  update public.tab_fornecedores x
     set nome = n.nome, documento = n.documento, telefone = n.telefone, email = n.email, contato = n.contato, observacao = n.observacao,
         atualizado_em = greatest(clock_timestamp(), f.atualizado_em + interval '1 microsecond')
   where x.id = f.id returning * into n;
  -- O campo entra pela mudança do dado, não da máscara: dois telefones podem terminar igual.
  select jsonb_object_agg(d.key, public.app_pp_fornecedor_mascarado(f) -> d.key), jsonb_object_agg(d.key, public.app_pp_fornecedor_mascarado(n) -> d.key)
    into v_antes, v_depois
    from jsonb_each(public.app_pp_fornecedor_json(n) - array['atualizadoEm', 'ativo', 'id']) d
   where d.value is distinct from public.app_pp_fornecedor_json(f) -> d.key;
  perform public.app_pp_fornecedores_auditar(p_loja_id, 'editar', 'fornecedor', n.id, jsonb_build_object('nome', n.nome), v_antes, v_depois);
  return public.app_pp_fornecedor_json(n);
end;
$$;
revoke all on function public.app_fornecedor_salvar(bigint, bigint, jsonb, timestamptz) from public, anon;
grant execute on function public.app_fornecedor_salvar(bigint, bigint, jsonb, timestamptz) to authenticated;

create or replace function public.app_fornecedor_ativar(p_loja_id bigint, p_id bigint, p_ativo boolean, p_atualizado_em timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f public.tab_fornecedores%rowtype;
begin
  perform public.app_pp_fornecedores_exigir(p_loja_id, true);
  if p_ativo is null then raise exception 'fornecedor_dados_invalidos'; end if;
  select * into f from public.tab_fornecedores x where x.id = p_id and x.loja_id = p_loja_id for update;
  if not found then raise exception 'fornecedor_invalido'; end if;
  if f.ativo = p_ativo then return public.app_pp_fornecedor_json(f); end if;
  if p_atualizado_em is distinct from f.atualizado_em then raise exception 'fornecedor_alterado_por_outro'; end if;
  update public.tab_fornecedores x set ativo = p_ativo, atualizado_em = greatest(clock_timestamp(), f.atualizado_em + interval '1 microsecond') where x.id = f.id returning * into f;
  perform public.app_pp_fornecedores_auditar(p_loja_id, case when p_ativo then 'reativar' else 'inativar' end, 'fornecedor', f.id, jsonb_build_object('nome', f.nome),
    jsonb_build_object('ativo', not p_ativo), jsonb_build_object('ativo', p_ativo));
  return public.app_pp_fornecedor_json(f);
end;
$$;
revoke all on function public.app_fornecedor_ativar(bigint, bigint, boolean, timestamptz) from public, anon;
grant execute on function public.app_fornecedor_ativar(bigint, bigint, boolean, timestamptz) to authenticated;

-- Data da compra de cada parcelada: {"12": "2026-12-20"}.
create or replace function public.app_lancamento_serie_compras(p_loja_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.app_pp_fornecedores_exigir(p_loja_id, false);
  return coalesce((select jsonb_object_agg(s.id, s.data_compra) from public.tab_lancamento_serie s where s.loja_id = p_loja_id and s.data_compra is not null), '{}'::jsonb);
end;
$$;
revoke all on function public.app_lancamento_serie_compras(bigint) from public, anon;
grant execute on function public.app_lancamento_serie_compras(bigint) to authenticated;

-- Vale para a compra inteira. Nenhuma conta muda, nem as pagas.
create or replace function public.app_lancamento_serie_compra_corrigir(p_loja_id bigint, p_serie_id bigint, p_data date, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  s        public.tab_lancamento_serie%rowtype;
  v_motivo text := left(btrim(coalesce(p_motivo, ''), E' \t\r\n'), 300);
begin
  perform public.app_pp_fornecedores_exigir(p_loja_id, true);
  select * into s from public.tab_lancamento_serie x where x.id = p_serie_id and x.loja_id = p_loja_id for update;
  if not found then raise exception 'serie_nao_encontrada'; end if;
  if s.modo <> 'parcelada' or s.tipo <> 'despesa' then raise exception 'serie_compra_so_parcelada'; end if;
  perform public.app_pp_data_da_compra_conferir(p_data);
  if s.data_compra = p_data then return; end if;
  -- Duas pessoas informando juntas: a segunda já encontra a data da primeira e precisa de motivo.
  if s.data_compra is not null and length(regexp_replace(v_motivo, '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then
    raise exception 'serie_motivo_da_data';
  end if;
  update public.tab_lancamento_serie x set data_compra = p_data where x.id = s.id;
  perform public.app_pp_fornecedores_auditar(p_loja_id, 'editar', 'lancamento', (select l.id from public.tab_lancamentos l where l.serie_id = s.id order by l.parcela limit 1),
    jsonb_build_object('descricao', s.descricao, 'motivo', case when s.data_compra is not null then v_motivo end),
    jsonb_build_object('data_compra', s.data_compra), jsonb_build_object('data_compra', p_data));
end;
$$;
revoke all on function public.app_lancamento_serie_compra_corrigir(bigint, bigint, date, text) from public, anon;
grant execute on function public.app_lancamento_serie_compra_corrigir(bigint, bigint, date, text) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Contas pendentes sem fornecedor cuja repetição tem um: nasceram com esta migration desfeita, ou alguém tirou de propósito.
-- Só lista. A gestão completa em Contas a Pagar, no filtro "Sem fornecedor".
select l.loja_id, l.id as conta, l.descricao, l.vencimento, f.nome as fornecedor_da_repeticao
  from public.tab_lancamentos l
  join public.tab_lancamento_serie s on s.id = l.serie_id
  join public.tab_fornecedores f on f.id = s.fornecedor_id
 where l.status = 'pendente' and l.tipo = 'despesa' and l.fornecedor_id is null
 order by l.loja_id, l.vencimento, l.id;

-- Conferência (não altera nada). Esperado: 5 | 5 | true | 2 | false | false
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_fornecedores', 'app_fornecedor_salvar',
     'app_fornecedor_ativar', 'app_lancamento_serie_compras', 'app_lancamento_serie_compra_corrigir'))                              as funcoes,
  (select count(*) from pg_constraint where conname in ('fk_lancamento_fornecedor', 'chk_lancamento_fornecedor', 'fk_lancamento_serie_fornecedor',
     'chk_lancamento_serie_fornecedor', 'chk_lancamento_serie_compra'))                                                             as travas,
  exists (select 1 from pg_trigger where tgname = 'tg_lancamento_fornecedor')                                                       as gatilho,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'tab_auditoria' and policyname like 'pp\_auditoria\_fornecedor\_%') as regras_da_auditoria,
  has_table_privilege('authenticated', 'public.tab_fornecedores', 'select')                                                         as logado_le_direto,
  has_function_privilege('anon', 'public.app_fornecedor_salvar(bigint, bigint, jsonb, timestamptz)', 'execute')                     as visitante_grava;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop function if exists public.app_lancamento_serie_compra_corrigir(bigint, bigint, date, text);
-- drop function if exists public.app_lancamento_serie_compras(bigint);
-- drop function if exists public.app_fornecedor_ativar(bigint, bigint, boolean, timestamptz);
-- drop function if exists public.app_fornecedor_salvar(bigint, bigint, jsonb, timestamptz);
-- drop function if exists public.app_fornecedores(bigint);
-- drop function if exists public.app_pp_fornecedor_mascarado(public.tab_fornecedores);
-- drop function if exists public.app_pp_fornecedor_json(public.tab_fornecedores);
-- drop function if exists public.app_pp_documento_valido(text);
-- drop function if exists public.app_pp_fornecedores_auditar(bigint, text, text, bigint, jsonb, jsonb, jsonb);
-- drop function if exists public.app_pp_fornecedores_exigir(bigint, boolean);
-- create or replace function public.app_pp_serie_gerar(p_serie bigint)
-- returns integer language plpgsql security definer set search_path = public as $$
-- declare
--   s        public.tab_lancamento_serie%rowtype;
--   v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
--   v_dia    date;
--   v_criou  integer := 0;
--   v_total  bigint;
-- begin
--   select * into s from public.tab_lancamento_serie x where x.id = p_serie;
--   if not found or s.encerrada_em is not null then return 0; end if;
--   v_total := round(s.valor * 100)::bigint;
--   loop
--     exit when s.modo = 'parcelada' and s.geradas >= s.parcelas;
--     exit when v_criou >= 120;
--     v_dia := public.app_pp_serie_vencimento(s.ancora, s.intervalo, s.geradas + 1 - s.ancora_parcela);
--     if s.modo = 'recorrente' then
--       exit when s.geradas > 0 and v_dia > v_hoje + 60
--         and exists (select 1 from public.tab_lancamentos x where x.serie_id = s.id and x.status = 'pendente' and x.vencimento > v_hoje);
--     end if;
--     s.geradas := s.geradas + 1;
--     insert into public.tab_lancamentos (loja_id, data, vencimento, descricao, tipo, categoria, valor, status, forma_pagamento, observacao, serie_id, parcela, parcelas)
--     values (s.loja_id, v_dia, v_dia, s.descricao, s.tipo, s.categoria,
--             case when s.modo = 'recorrente' then s.valor
--                  else (v_total / s.parcelas + case when s.geradas <= v_total % s.parcelas then 1 else 0 end) / 100.0 end,
--             'pendente', s.forma_pagamento, s.observacao, s.id, s.geradas, s.parcelas);
--     v_criou := v_criou + 1;
--   end loop;
--   update public.tab_lancamento_serie x set geradas = s.geradas where x.id = s.id and x.geradas <> s.geradas;
--   return v_criou;
-- end;
-- $$;
-- create or replace function public.app_lancamento_serie_criar(p_loja_id bigint, p_chave uuid, p_dados jsonb)
-- returns bigint language plpgsql security definer set search_path = public as $$
-- declare
--   v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
--   v_modo  text := p_dados ->> 'modo';
--   v_valor numeric := round((p_dados ->> 'valor')::numeric, 2);
--   v_n     integer := (p_dados ->> 'parcelas')::integer;
--   v_dia   date := (p_dados ->> 'vencimento')::date;
--   v_id    bigint;
-- begin
--   if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
--   if p_chave is null or v_modo is null or v_modo not in ('parcelada', 'recorrente')
--      or coalesce(p_dados ->> 'intervalo', 'mensal') not in ('semanal', 'mensal', 'anual')
--      or coalesce(p_dados ->> 'tipo', '') not in ('receita', 'despesa') or btrim(coalesce(p_dados ->> 'descricao', '')) = '' then
--     raise exception 'serie_dados_invalidos';
--   end if;
--   if v_dia is null or v_dia < v_hoje - 366 or v_dia > v_hoje + 1830 then raise exception 'serie_vencimento_invalido'; end if;
--   if v_modo = 'parcelada' and (v_n is null or v_n < 2 or v_n > 60) then raise exception 'serie_parcelas_invalidas'; end if;
--   if v_valor is null or v_valor = 'NaN'::numeric or v_valor <= 0 or v_valor > 99999999 then raise exception 'lancamento_valor_invalido'; end if;
--   if v_modo = 'parcelada' then
--     if p_dados ->> 'valorDe' = 'parcela' then v_valor := v_valor * v_n; end if;
--     if v_valor * 100 < v_n then raise exception 'lancamento_valor_invalido'; end if;
--   end if;
--   insert into public.tab_lancamento_serie (loja_id, chave, modo, intervalo, parcelas, ancora, tipo, descricao, categoria, valor, forma_pagamento, observacao, criado_por)
--   values (p_loja_id, p_chave, v_modo, coalesce(p_dados ->> 'intervalo', 'mensal'), case when v_modo = 'parcelada' then v_n end, v_dia, p_dados ->> 'tipo',
--           btrim(p_dados ->> 'descricao'), nullif(btrim(coalesce(p_dados ->> 'categoria', '')), ''), v_valor,
--           nullif(btrim(coalesce(p_dados ->> 'formaPagamento', '')), ''), nullif(btrim(coalesce(p_dados ->> 'observacao', '')), ''),
--           (select u.id from public.tab_usuarios u where lower(btrim(u.email)) = lower(btrim(public.app_caller_email())) limit 1))
--   on conflict on constraint uq_lancamento_serie_chave do nothing
--   returning id into v_id;
--   if v_id is null then
--     select x.id into v_id from public.tab_lancamento_serie x
--      where x.loja_id = p_loja_id and x.chave = p_chave and x.modo = v_modo and x.intervalo = coalesce(p_dados ->> 'intervalo', 'mensal')
--        and x.parcelas is not distinct from case when v_modo = 'parcelada' then v_n end and x.ancora = v_dia
--        and x.tipo = p_dados ->> 'tipo' and x.descricao = btrim(p_dados ->> 'descricao') and x.valor = v_valor
--        and x.categoria is not distinct from nullif(btrim(coalesce(p_dados ->> 'categoria', '')), '')
--        and x.forma_pagamento is not distinct from nullif(btrim(coalesce(p_dados ->> 'formaPagamento', '')), '')
--        and x.observacao is not distinct from nullif(btrim(coalesce(p_dados ->> 'observacao', '')), '');
--     if v_id is null then raise exception 'serie_ja_criada'; end if;
--     return v_id;
--   end if;
--   perform public.app_pp_serie_gerar(v_id);
--   return v_id;
-- end;
-- $$;
-- create or replace function public.app_lancamento_serie_alterar(p_lancamento_id bigint, p_dados jsonb)
-- returns integer language plpgsql security definer set search_path = public as $$
-- declare
--   l       public.tab_lancamentos%rowtype := public.app_pp_serie_do_lancamento(p_lancamento_id);
--   s       public.tab_lancamento_serie%rowtype;
--   v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
--   v_valor numeric := round((p_dados ->> 'valor')::numeric, 2);
--   v_dia   date := (p_dados ->> 'vencimento')::date;
--   v_desc  text := btrim(coalesce(p_dados ->> 'descricao', ''));
--   v_cat   text := nullif(btrim(coalesce(p_dados ->> 'categoria', '')), '');
--   v_forma text := nullif(btrim(coalesce(p_dados ->> 'formaPagamento', '')), '');
--   v_combinado date;
--   v_recalcula boolean;
--   v_mudou integer;
-- begin
--   if v_desc = '' then raise exception 'serie_dados_invalidos'; end if;
--   if v_valor is null or v_valor = 'NaN'::numeric or v_valor <= 0 or v_valor > 99999999 then raise exception 'lancamento_valor_invalido'; end if;
--   if v_dia is null or (v_dia is distinct from l.vencimento and (v_dia < v_hoje - 366 or v_dia > v_hoje + 1830)) then raise exception 'serie_vencimento_invalido'; end if;
--   select * into s from public.tab_lancamento_serie x where x.id = l.serie_id;
--   v_combinado := public.app_pp_serie_vencimento(s.ancora, s.intervalo, l.parcela - s.ancora_parcela);
--   v_recalcula := v_dia is distinct from l.vencimento
--     or (v_dia <> v_combinado and date_trunc(case s.intervalo when 'semanal' then 'week' else 'month' end, v_dia)
--                                = date_trunc(case s.intervalo when 'semanal' then 'week' else 'month' end, v_combinado));
--   if v_recalcula and v_dia <> v_combinado then
--     s.ancora := v_dia;
--     s.ancora_parcela := l.parcela;
--   end if;
--   update public.tab_lancamento_serie x
--      set ancora = s.ancora, ancora_parcela = s.ancora_parcela, descricao = v_desc, categoria = v_cat, forma_pagamento = v_forma,
--          valor = case when x.modo = 'recorrente' then v_valor else x.valor end
--    where x.id = s.id;
--   update public.tab_lancamentos x
--      set descricao = v_desc, categoria = v_cat, forma_pagamento = v_forma, valor = v_valor, atualizado_em = now(),
--          vencimento = coalesce(n.novo, x.vencimento), data = case when n.novo <> x.vencimento then n.novo else x.data end
--     from (select y.id, case when y.id = l.id then v_dia
--                             when v_recalcula then public.app_pp_serie_vencimento(s.ancora, s.intervalo, y.parcela - s.ancora_parcela)
--                             end as novo
--             from public.tab_lancamentos y where y.serie_id = l.serie_id and y.parcela >= l.parcela) n
--    where x.id = n.id and x.status = 'pendente';
--   get diagnostics v_mudou = row_count;
--   return v_mudou;
-- end;
-- $$;
-- create or replace function public.app_pp_lancamento_auditar()
-- returns trigger language plpgsql security definer set search_path = public as $$
-- declare
--   v_ignorar constant text[] := array['atualizado_em', 'cancelado_em', 'cancelado_por'];
--   v_antes jsonb;
--   v_depois jsonb;
--   v_linha public.tab_lancamentos%rowtype;
--   v_email text := nullif(lower(btrim(coalesce(public.app_caller_email(), ''))), '');
--   v_user  public.tab_usuarios%rowtype;
--   v_acao  text;
--   v_risco text := 'medio';
-- begin
--   if tg_op = 'DELETE' then v_linha := old; else v_linha := new; end if;
--   if v_linha.documento_fiscal_id is not null or v_linha.empresa_convenio_id is not null then
--     return null;
--   end if;
--   if tg_op = 'INSERT' then
--     v_acao := 'criar';
--   elsif tg_op = 'DELETE' then
--     v_acao := 'excluir';
--     v_risco := 'critico';
--   else
--     select jsonb_object_agg(d.key, d.value), jsonb_object_agg(d.key, to_jsonb(old) -> d.key)
--       into v_depois, v_antes
--       from jsonb_each(to_jsonb(new) - v_ignorar) d
--      where d.value is distinct from (to_jsonb(old) -> d.key);
--     if v_depois is null then return null; end if;
--     if new.status = 'cancelado' and old.status <> 'cancelado' then
--       v_acao := 'cancelar';
--       v_risco := 'alto';
--     elsif new.status = 'pago' and old.status = 'pendente' then
--       v_acao := 'baixar';
--       if v_depois - array['status', 'data_pagamento'] <> '{}'::jsonb then v_risco := 'alto'; end if;
--     else
--       v_acao := 'editar';
--       if old.status = 'pago' then v_risco := 'alto'; end if;
--     end if;
--   end if;
--   if v_email is not null then
--     select * into v_user from public.tab_usuarios u where lower(btrim(u.email)) = v_email limit 1;
--   end if;
--   insert into public.tab_auditoria
--     (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, dados_anteriores, dados_novos, nivel_risco, origem)
--   values
--     ((select l.id from public.tab_lojas l where l.id = v_linha.loja_id), v_user.id,
--      coalesce(nullif(btrim(v_user.nome), ''), v_email, 'Banco de dados'), v_email,
--      v_acao, 'lancamento', v_linha.id,
--      jsonb_build_object('descricao', v_linha.descricao, 'tipo', v_linha.tipo, 'valor', v_linha.valor, 'situacao', v_linha.status,
--        'data', v_linha.data, 'vencimento', v_linha.vencimento, 'motivo', coalesce(v_linha.motivo_cancelamento,
--          nullif(current_setting('pp.motivos_da_alteracao', true), '')::jsonb ->> v_linha.id::text)),
--      v_antes, v_depois, v_risco, 'servidor');
--   return null;
-- end;
-- $$;
-- drop function if exists public.app_pp_data_da_compra_conferir(date);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
