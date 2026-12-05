-- ════════════════════════════════════════════════════════════════════════
--  276_autorizadores_caixa.sql — Cadastro de "Fiscal de Caixa" (tela nova,
--  módulo Financeiro): registro ENXUTO — nome, cargo e credencial de
--  liberação (PIN e/ou código de cartão) — para autorizar ações do caixa
--  (estorno, desconto/acréscimo acima do limite etc.), SEM exigir e-mail
--  nem senha de login completo (isso continua sendo o cadastro de
--  "Usuários", tela separada, que já existe).
--
--  Tabela PRÓPRIA (tab_autorizadores_caixa) — não mexe em tab_usuarios nem
--  no PIN de supervisor já existente ali (pin_supervisor_hash, migration
--  272): aquele fluxo (Ctrl+E no caixa) continua intacto. Esta tabela é a
--  base para o PRÓXIMO passo (ainda não feito aqui, de propósito, para não
--  mexer num fluxo já testado): trocar/complementar a verificação do caixa
--  para também aceitar estes registros.
--
--  Mesma técnica de hash da 272 (bcrypt via pgcrypto, extensions.crypt).
--  pin_hash e cartao_hash NUNCA são devolvidos nem comparados fora do banco
--  — a tabela fica FECHADA (sem grant a anon/authenticated): toda leitura e
--  escrita passa pelas funções abaixo, que nunca selecionam os hashes.
--
--  Tudo aditivo e idempotente.
-- ════════════════════════════════════════════════════════════════════════

do $$ begin
  if to_regclass('public.tab_usuarios') is null
     or to_regclass('public.tab_lojas') is null
     or (to_regprocedure('extensions.crypt(text,text)') is null and to_regprocedure('public.crypt(text,text)') is null)
     or to_regprocedure('public.app_caller_email()') is null then
    raise exception 'precheck 276: falta tab_usuarios/tab_lojas, pgcrypto (112/113) ou app_caller_email (095/096); nada foi alterado.';
  end if;
end $$;

-- ── Tabela ─────────────────────────────────────────────────────────────
create table if not exists public.tab_autorizadores_caixa (
  id             bigserial primary key,
  loja_id        bigint not null references public.tab_lojas(id),
  nome           text not null,
  cargo          text not null check (cargo in ('fiscal_caixa', 'operador', 'supervisor', 'gerente')),
  pin_hash       text,
  cartao_hash    text,
  cartao_ultimos4 text,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

create index if not exists idx_autorizadores_caixa_loja on public.tab_autorizadores_caixa(loja_id);

comment on table public.tab_autorizadores_caixa is
  'Cadastro de autorizadores do caixa (fiscal de caixa/operador/supervisor/gerente): nome, cargo e credencial de liberação (PIN e/ou cartão). Tabela fechada — só via RPC (ver 276).';
comment on column public.tab_autorizadores_caixa.pin_hash is
  'Hash bcrypt (pgcrypto) do PIN de liberação. NUNCA retornar nem comparar fora do banco.';
comment on column public.tab_autorizadores_caixa.cartao_hash is
  'Hash bcrypt (pgcrypto) do código do cartão (lido pelo leitor USB ou QR Code). NUNCA retornar nem comparar fora do banco.';
comment on column public.tab_autorizadores_caixa.cartao_ultimos4 is
  'Últimos 4 caracteres do código do cartão, em texto puro — só para o operador reconhecer qual cartão é, na lista (não permite recriar a credencial).';

alter table public.tab_autorizadores_caixa enable row level security;
revoke all on table public.tab_autorizadores_caixa from public, anon, authenticated;

-- ── Listar (sem hashes) ──────────────────────────────────────────────────
create or replace function public.app_listar_autorizadores_caixa(p_loja_id bigint default null)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
begin
  if v_email is null or trim(v_email) = '' then
    return;
  end if;

  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then
    return;
  end if;

  if coalesce(v_caller.super_admin, false) then
    return query
      select jsonb_build_object(
        'id', a.id, 'lojaId', a.loja_id, 'nome', a.nome, 'cargo', a.cargo, 'ativo', a.ativo,
        'temPin', a.pin_hash is not null, 'temCartao', a.cartao_hash is not null,
        'cartaoUltimos4', a.cartao_ultimos4, 'criadoEm', a.criado_em, 'atualizadoEm', a.atualizado_em
      )
      from public.tab_autorizadores_caixa a
      where p_loja_id is null or a.loja_id = p_loja_id
      order by a.nome;
    return;
  end if;

  if v_caller.loja_id is null then
    return;
  end if;

  return query
    select jsonb_build_object(
      'id', a.id, 'lojaId', a.loja_id, 'nome', a.nome, 'cargo', a.cargo, 'ativo', a.ativo,
      'temPin', a.pin_hash is not null, 'temCartao', a.cartao_hash is not null,
      'cartaoUltimos4', a.cartao_ultimos4, 'criadoEm', a.criado_em, 'atualizadoEm', a.atualizado_em
    )
    from public.tab_autorizadores_caixa a
    where a.loja_id = v_caller.loja_id
    order by a.nome;
end;
$$;
revoke all on function public.app_listar_autorizadores_caixa(bigint) from public, anon, authenticated;
grant execute on function public.app_listar_autorizadores_caixa(bigint) to authenticated;
comment on function public.app_listar_autorizadores_caixa(bigint) is
  'Lista autorizadores de caixa (security definer; tenant resolvido no servidor). Nunca devolve pin_hash/cartao_hash.';

-- ── Criar/atualizar (upsert por p_id) ────────────────────────────────────
create or replace function public.app_autorizador_caixa_salvar(
  p_nome          text,
  p_cargo         text,
  p_id            bigint default null,
  p_loja_id       bigint default null,
  p_pin           text default null,
  p_cartao_codigo text default null,
  p_ativo         boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_admin  boolean;
  v_loja   bigint;
  v_nome   text;
  v_cargo  text;
  v_atual  public.tab_autorizadores_caixa%rowtype;
  v_pin_hash    text;
  v_cartao_hash text;
  v_cartao_ult4 text;
  a public.tab_autorizadores_caixa%rowtype;
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;

  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found then
    raise exception 'not_authenticated';
  end if;
  if coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;

  v_admin :=
    coalesce(v_caller.super_admin, false)
    or lower(coalesce(v_caller.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));
  if not v_admin then
    raise exception 'forbidden';
  end if;

  -- Loja: em criação, segue a mesma regra de app_criar_categoria (super
  -- escolhe via p_loja_id; demais sempre a própria). Em edição, a loja do
  -- registro já existente é IMUTÁVEL — nunca lida de p_loja_id.
  if p_id is not null then
    select * into v_atual from public.tab_autorizadores_caixa where id = p_id;
    if not found then
      raise exception 'nao_encontrado';
    end if;
    if not coalesce(v_caller.super_admin, false) then
      if v_caller.loja_id is null or v_atual.loja_id is distinct from v_caller.loja_id then
        raise exception 'forbidden';
      end if;
    end if;
    v_loja := v_atual.loja_id;
  else
    if coalesce(v_caller.super_admin, false) then
      if p_loja_id is null then
        raise exception 'loja_obrigatoria';
      end if;
      if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id) then
        raise exception 'loja_invalida';
      end if;
      v_loja := p_loja_id;
    else
      if v_caller.loja_id is null then
        raise exception 'forbidden';
      end if;
      v_loja := v_caller.loja_id;
    end if;
  end if;

  v_nome := trim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception 'nome_invalido';
  end if;

  v_cargo := lower(trim(coalesce(p_cargo, '')));
  if v_cargo not in ('fiscal_caixa', 'operador', 'supervisor', 'gerente') then
    raise exception 'cargo_invalido';
  end if;

  -- PIN/cartão são OPCIONAIS a cada chamada: null/"" mantém a credencial
  -- atual (edição); só troca quando um valor novo, válido, é informado.
  if p_pin is not null and trim(p_pin) <> '' then
    if p_pin !~ '^[0-9]{4,8}$' then
      raise exception 'pin_invalido';
    end if;
    v_pin_hash := crypt(p_pin, gen_salt('bf', 10));
  elsif p_id is not null then
    v_pin_hash := v_atual.pin_hash;
  end if;

  if p_cartao_codigo is not null and trim(p_cartao_codigo) <> '' then
    if length(trim(p_cartao_codigo)) < 4 then
      raise exception 'cartao_invalido';
    end if;
    v_cartao_hash := crypt(trim(p_cartao_codigo), gen_salt('bf', 10));
    v_cartao_ult4 := right(trim(p_cartao_codigo), 4);
  elsif p_id is not null then
    v_cartao_hash := v_atual.cartao_hash;
    v_cartao_ult4 := v_atual.cartao_ultimos4;
  end if;

  if p_id is not null then
    update public.tab_autorizadores_caixa set
      nome = v_nome, cargo = v_cargo, ativo = coalesce(p_ativo, true),
      pin_hash = v_pin_hash, cartao_hash = v_cartao_hash, cartao_ultimos4 = v_cartao_ult4,
      atualizado_em = now()
    where id = p_id
    returning * into a;
  else
    insert into public.tab_autorizadores_caixa
      (loja_id, nome, cargo, pin_hash, cartao_hash, cartao_ultimos4, ativo)
    values (v_loja, v_nome, v_cargo, v_pin_hash, v_cartao_hash, v_cartao_ult4, coalesce(p_ativo, true))
    returning * into a;
  end if;

  return jsonb_build_object(
    'id', a.id, 'lojaId', a.loja_id, 'nome', a.nome, 'cargo', a.cargo, 'ativo', a.ativo,
    'temPin', a.pin_hash is not null, 'temCartao', a.cartao_hash is not null, 'cartaoUltimos4', a.cartao_ultimos4
  );
end;
$$;
revoke all on function public.app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean) from public, anon, authenticated;
grant execute on function public.app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean) to authenticated;
comment on function public.app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean) is
  'Cria (p_id nulo) ou atualiza (p_id informado) um autorizador de caixa. PIN/cartão só trocam quando informados; nunca devolve os hashes.';

-- ── Excluir ───────────────────────────────────────────────────────────
create or replace function public.app_autorizador_caixa_excluir(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_admin  boolean;
  v_atual  public.tab_autorizadores_caixa%rowtype;
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;

  v_admin :=
    coalesce(v_caller.super_admin, false)
    or lower(coalesce(v_caller.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));
  if not v_admin then
    raise exception 'forbidden';
  end if;

  select * into v_atual from public.tab_autorizadores_caixa where id = p_id;
  if not found then
    raise exception 'nao_encontrado';
  end if;
  if not coalesce(v_caller.super_admin, false) then
    if v_caller.loja_id is null or v_atual.loja_id is distinct from v_caller.loja_id then
      raise exception 'forbidden';
    end if;
  end if;

  delete from public.tab_autorizadores_caixa where id = p_id;
  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;
revoke all on function public.app_autorizador_caixa_excluir(bigint) from public, anon, authenticated;
grant execute on function public.app_autorizador_caixa_excluir(bigint) to authenticated;
comment on function public.app_autorizador_caixa_excluir(bigint) is
  'Exclui um autorizador de caixa (security definer). Busca e valida loja/autorização ANTES do DELETE.';

-- ── Verificar PIN/cartão (uso futuro do PDV) ─────────────────────────────
-- Mesmo padrão de app_pdv_verificar_pin_supervisor (272): concedida a
-- anon+authenticated porque o PDV roda com a sessão do OPERADOR do caixa,
-- não a de quem cadastrou o autorizador. Só LÊ.
create or replace function public.app_pdv_verificar_autorizador_caixa(
  p_loja_id   bigint,
  p_credencial text,
  p_tipo      text default 'pin'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  r public.tab_autorizadores_caixa%rowtype;
  v_tipo text := lower(trim(coalesce(p_tipo, 'pin')));
begin
  if p_loja_id is null or p_credencial is null or trim(p_credencial) = '' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;
  if v_tipo not in ('pin', 'cartao') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;

  if v_tipo = 'pin' then
    if p_credencial !~ '^[0-9]{4,8}$' then
      return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
    end if;
    for r in
      select * from public.tab_autorizadores_caixa
      where coalesce(ativo, true) = true and loja_id = p_loja_id and pin_hash is not null
    loop
      if r.pin_hash = crypt(p_credencial, r.pin_hash) then
        return jsonb_build_object('ok', true, 'autorizador', jsonb_build_object('id', r.id, 'nome', r.nome, 'cargo', r.cargo));
      end if;
    end loop;
  else
    for r in
      select * from public.tab_autorizadores_caixa
      where coalesce(ativo, true) = true and loja_id = p_loja_id and cartao_hash is not null
    loop
      if r.cartao_hash = crypt(trim(p_credencial), r.cartao_hash) then
        return jsonb_build_object('ok', true, 'autorizador', jsonb_build_object('id', r.id, 'nome', r.nome, 'cargo', r.cargo));
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok', false, 'code', 'INVALID_CREDENTIAL');
end;
$$;
revoke all on function public.app_pdv_verificar_autorizador_caixa(bigint, text, text) from public;
grant execute on function public.app_pdv_verificar_autorizador_caixa(bigint, text, text) to anon, authenticated;
comment on function public.app_pdv_verificar_autorizador_caixa(bigint, text, text) is
  'Verifica PIN (p_tipo=pin) ou código de cartão/QR (p_tipo=cartao) de um autorizador de caixa, por hash. Só leitura. NUNCA retorna PIN/cartão/hash.';

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true | true | true
select
  exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'tab_autorizadores_caixa') as tem_tabela,
  exists (select 1 from pg_proc where proname = 'app_listar_autorizadores_caixa') as tem_listar,
  exists (select 1 from pg_proc where proname = 'app_autorizador_caixa_salvar') as tem_salvar,
  exists (select 1 from pg_proc where proname = 'app_autorizador_caixa_excluir') as tem_excluir,
  exists (select 1 from pg_proc where proname = 'app_pdv_verificar_autorizador_caixa') as tem_verificar;

-- Rollback:
-- revoke execute on function public.app_pdv_verificar_autorizador_caixa(bigint, text, text) from anon, authenticated;
-- drop function if exists public.app_pdv_verificar_autorizador_caixa(bigint, text, text);
-- revoke execute on function public.app_autorizador_caixa_excluir(bigint) from authenticated;
-- drop function if exists public.app_autorizador_caixa_excluir(bigint);
-- revoke execute on function public.app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean) from authenticated;
-- drop function if exists public.app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean);
-- revoke execute on function public.app_listar_autorizadores_caixa(bigint) from authenticated;
-- drop function if exists public.app_listar_autorizadores_caixa(bigint);
-- drop table if exists public.tab_autorizadores_caixa;
