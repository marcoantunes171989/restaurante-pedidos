-- ════════════════════════════════════════════════════════════════════════
--  360_caixa_controle_financeiro_pdv_operador.sql
--
--  Parâmetro POR LOJA: "o cliente controla o financeiro do caixa?" (Sim / Não).
--
--   • SIM  → abertura e fechamento de caixa passam a exigir PDV + operador (código, nome) + SENHA do operador.
--            Telas novas: Cadastro de PDV e Cadastro de Operador.
--   • NÃO  → não existe abertura/fechamento de caixa; a loja precisa ter ao menos 1 PDV ativo cadastrado
--            e o PDV padrão é usado na venda.
--   • Sem linha em tab_caixa_politica = loja ainda não definiu → comportamento legado (nada é exigido).
--
--  Tudo é validado NO BANCO por triggers (não só na tela) e SEM função que grave em tabela de negócio
--  (nenhuma RPC nova de escrita → não mexe no write fence do PDB; ver docs/dev/caixa-controle-financeiro-pdv.md).
--  A senha do operador nunca é guardada nem devolvida em texto: o app manda a senha numa coluna transitória
--  (senha_nova / senha_operador); o trigger confere/gera o hash bcrypt e zera a coluna antes de gravar.
--
--  Aditivo e idempotente. Requer 042 (tab_caixas), 266 (tab_operadores_caixa), 112 (pgcrypto).
--  Rollback no final do arquivo.
-- ════════════════════════════════════════════════════════════════════════

do $$ begin
  if to_regclass('public.tab_caixas') is null
     or to_regclass('public.tab_operadores_caixa') is null
     or to_regclass('public.tab_lojas') is null
     or to_regclass('public.tab_usuarios') is null
     or to_regprocedure('public.app_is_super()') is null
     or to_regprocedure('public.app_loja_id()') is null
     or to_regprocedure('public.app_caller_email()') is null
     or (to_regprocedure('extensions.crypt(text,text)') is null and to_regprocedure('public.crypt(text,text)') is null) then
    raise exception 'precheck 360: faltam tab_caixas/tab_operadores_caixa (042/266), funções app_* ou pgcrypto (112); nada foi alterado.';
  end if;
end $$;

-- ── 1. Quem pode gerir (mesma regra do administrador da 218/276) ─────────────────
create or replace function public.app_caixa_pode_gerir(p_loja_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_is_super(), false) or exists (
    select 1 from public.tab_usuarios u
     where lower(trim(u.email)) = lower(trim(coalesce(public.app_caller_email(), '')))
       and coalesce(u.ativo, false)
       and u.loja_id is not distinct from p_loja_id
       and (lower(coalesce(u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
            or 'admin' = any(coalesce(u.ids_acesso, '{}'::text[]))));
$$;
revoke all on function public.app_caixa_pode_gerir(bigint) from public, anon;
grant execute on function public.app_caixa_pode_gerir(bigint) to authenticated;

-- ── 2. PDV (ponto de venda) ───────────────────────────────────────────────────────
create table if not exists public.tab_pdvs (
  id        bigint primary key generated always as identity,
  loja_id   bigint not null references public.tab_lojas(id),
  codigo    text not null,
  nome      text not null,
  ativo     boolean not null default true,
  padrao    boolean not null default false,
  criado_em timestamptz not null default now(),
  constraint tab_pdvs_codigo_unico unique (loja_id, codigo),
  constraint tab_pdvs_codigo_nome_preenchidos check (btrim(codigo) <> '' and btrim(nome) <> '')
);
create unique index if not exists uq_tab_pdvs_padrao_por_loja on public.tab_pdvs (loja_id) where padrao;
create index if not exists idx_tab_pdvs_loja on public.tab_pdvs (loja_id);

-- ── 3. Política do caixa por loja ─────────────────────────────────────────────────
create table if not exists public.tab_caixa_politica (
  loja_id       bigint primary key references public.tab_lojas(id),
  controla      boolean not null,
  atualizado_em timestamptz not null default now()
);

-- ── 4. Operador: senha (hash) + colunas transitórias ──────────────────────────────
alter table public.tab_operadores_caixa
  add column if not exists senha_hash text,
  add column if not exists tem_senha  boolean not null default false,
  add column if not exists senha_nova text;   -- transitória: o trigger gera o hash e zera

-- ── 5. Caixa: PDV usado + senha transitória do operador ───────────────────────────
alter table public.tab_caixas
  add column if not exists pdv_id bigint references public.tab_pdvs(id),
  add column if not exists senha_operador text;  -- transitória: conferida pelo trigger e zerada

-- ── 6. Triggers ───────────────────────────────────────────────────────────────────
-- Política: "Não" exige ≥1 PDV ativo e nenhum caixa aberto.
create or replace function public.tg_caixa_politica_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  if new.controla is false then
    if not exists (select 1 from public.tab_pdvs p where p.loja_id = new.loja_id and p.ativo) then
      raise exception 'pdv_obrigatorio' using detail = 'Cadastre ao menos 1 PDV ativo antes de desligar o controle financeiro do caixa.';
    end if;
    if exists (select 1 from public.tab_caixas c where c.loja_id = new.loja_id and c.status = 'aberto') then
      raise exception 'caixa_aberto' using detail = 'Feche o caixa aberto antes de desligar o controle financeiro do caixa.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tg_caixa_politica_valida on public.tab_caixa_politica;
create trigger tg_caixa_politica_valida before insert or update on public.tab_caixa_politica
  for each row execute function public.tg_caixa_politica_valida();

-- PDV: normaliza; 1º PDV da loja vira padrão; com controle desligado nunca fica sem PDV ativo.
create or replace function public.tg_pdv_valida()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_loja bigint; v_id bigint; v_nao boolean;
begin
  if tg_op = 'DELETE' then v_loja := old.loja_id; v_id := old.id; else v_loja := new.loja_id; v_id := new.id; end if;
  if tg_op <> 'DELETE' then
    new.codigo := upper(btrim(new.codigo));
    new.nome := btrim(new.nome);
    if tg_op = 'INSERT' and not exists (select 1 from public.tab_pdvs p where p.loja_id = new.loja_id and p.ativo) then
      new.padrao := true;
    end if;
    if new.padrao and not new.ativo then raise exception 'pdv_padrao_inativo' using detail = 'O PDV padrão precisa estar ativo.'; end if;
  end if;
  select (pol.controla is false) into v_nao from public.tab_caixa_politica pol where pol.loja_id = v_loja;
  if coalesce(v_nao, false) and (tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.ativo is false and old.ativo)) then
    if not exists (select 1 from public.tab_pdvs p where p.loja_id = v_loja and p.ativo and p.id <> v_id) then
      raise exception 'pdv_obrigatorio' using detail = 'Sem controle financeiro do caixa, a loja precisa de ao menos 1 PDV ativo.';
    end if;
  end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.tab_caixas c where c.pdv_id = old.id) then
      raise exception 'pdv_em_uso' using detail = 'Este PDV já tem caixas registrados: inative-o em vez de excluir.';
    end if;
    return old;
  end if;
  return new;
end $$;
drop trigger if exists tg_pdv_valida on public.tab_pdvs;
create trigger tg_pdv_valida before insert or update or delete on public.tab_pdvs
  for each row execute function public.tg_pdv_valida();

-- Operador: código/nome obrigatórios, senha obrigatória no cadastro (mín. 4), guardada só como hash bcrypt.
create or replace function public.tg_operador_caixa_valida()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  new.codigo := btrim(coalesce(new.codigo, ''));
  new.nome := btrim(coalesce(new.nome, ''));
  if new.codigo = '' then raise exception 'operador_codigo_obrigatorio'; end if;
  if new.nome = '' then raise exception 'operador_nome_obrigatorio'; end if;
  if tg_op = 'INSERT' and coalesce(new.senha_nova, '') = '' then raise exception 'operador_senha_obrigatoria'; end if;
  if new.senha_nova is not null then
    if length(new.senha_nova) < 4 or length(new.senha_nova) > 40 then raise exception 'operador_senha_invalida' using detail = 'A senha deve ter de 4 a 40 caracteres.'; end if;
    new.senha_hash := crypt(new.senha_nova, gen_salt('bf', 8));
    new.tem_senha := true;
    new.senha_nova := null;
  elsif tg_op = 'UPDATE' then
    new.senha_hash := old.senha_hash;   -- ninguém troca o hash por fora
    new.tem_senha := old.tem_senha;
  end if;
  return new;
end $$;
drop trigger if exists tg_operador_caixa_valida on public.tab_operadores_caixa;
create trigger tg_operador_caixa_valida before insert or update on public.tab_operadores_caixa
  for each row execute function public.tg_operador_caixa_valida();

-- Operador só some se nunca operou caixa (senão, inativar).
create or replace function public.tg_operador_caixa_exclusao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.tab_caixas c where c.operador_abertura_id = old.id or c.operador_fechamento_id = old.id) then
    raise exception 'operador_em_uso' using detail = 'Este operador já tem caixas registrados: inative-o em vez de excluir.';
  end if;
  return old;
end $$;
drop trigger if exists tg_operador_caixa_exclusao on public.tab_operadores_caixa;
create trigger tg_operador_caixa_exclusao before delete on public.tab_operadores_caixa
  for each row execute function public.tg_operador_caixa_exclusao();

-- Caixa: com o controle LIGADO, abrir e fechar exigem PDV + operador + senha; DESLIGADO, não há sessão de caixa.
create or replace function public.tg_caixa_controle()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_controla boolean;
  v_op public.tab_operadores_caixa%rowtype;
  v_pdv public.tab_pdvs%rowtype;
  v_senha text := new.senha_operador;
begin
  new.senha_operador := null;                       -- a senha nunca é gravada
  select pol.controla into v_controla from public.tab_caixa_politica pol where pol.loja_id = new.loja_id;
  if v_controla is null then return new; end if;    -- loja ainda não definiu: comportamento legado

  if tg_op = 'INSERT' then
    if v_controla is false then
      raise exception 'caixa_nao_controlado' using detail = 'Esta empresa não controla abertura/fechamento de caixa.';
    end if;
    if new.pdv_id is null then raise exception 'pdv_obrigatorio' using detail = 'Informe o PDV para abrir o caixa.'; end if;
    select * into v_pdv from public.tab_pdvs where id = new.pdv_id;
    if not found or v_pdv.loja_id is distinct from new.loja_id or not v_pdv.ativo then raise exception 'pdv_invalido'; end if;
    if exists (select 1 from public.tab_caixas c where c.pdv_id = new.pdv_id and c.status = 'aberto') then
      raise exception 'pdv_com_caixa_aberto' using detail = 'Este PDV já está com o caixa aberto.';
    end if;
    select * into v_op from public.tab_operadores_caixa where id = new.operador_abertura_id;
    if new.operador_abertura_id is null or not found or v_op.loja_id is distinct from new.loja_id or not v_op.ativo then raise exception 'operador_invalido'; end if;
    if coalesce(v_senha, '') = '' or v_op.senha_hash is null or crypt(v_senha, v_op.senha_hash) <> v_op.senha_hash then raise exception 'operador_senha_incorreta'; end if;
    return new;
  end if;

  -- UPDATE
  if v_controla and old.status = 'aberto' and (new.pdv_id is distinct from old.pdv_id or new.operador_abertura_id is distinct from old.operador_abertura_id) then
    raise exception 'caixa_abertura_imutavel';
  end if;
  if v_controla and new.status = 'fechado' and old.status = 'aberto' then
    select * into v_op from public.tab_operadores_caixa where id = new.operador_fechamento_id;
    if new.operador_fechamento_id is null or not found or v_op.loja_id is distinct from new.loja_id or not v_op.ativo then raise exception 'operador_invalido'; end if;
    if coalesce(v_senha, '') = '' or v_op.senha_hash is null or crypt(v_senha, v_op.senha_hash) <> v_op.senha_hash then raise exception 'operador_senha_incorreta'; end if;
  end if;
  return new;
end $$;
drop trigger if exists tg_caixa_controle on public.tab_caixas;
create trigger tg_caixa_controle before insert or update on public.tab_caixas
  for each row execute function public.tg_caixa_controle();

-- ── 7. Acesso: leitura por loja; escrita só da gestão; hash/senha nunca legíveis ───
alter table public.tab_pdvs enable row level security;
alter table public.tab_caixa_politica enable row level security;

drop policy if exists "pdvs_ler" on public.tab_pdvs;
drop policy if exists "pdvs_gerir" on public.tab_pdvs;
create policy "pdvs_ler" on public.tab_pdvs for select using (public.app_is_super() or loja_id = public.app_loja_id());
create policy "pdvs_gerir" on public.tab_pdvs for all using (public.app_caixa_pode_gerir(loja_id)) with check (public.app_caixa_pode_gerir(loja_id));

drop policy if exists "caixa_politica_ler" on public.tab_caixa_politica;
drop policy if exists "caixa_politica_gerir" on public.tab_caixa_politica;
create policy "caixa_politica_ler" on public.tab_caixa_politica for select using (public.app_is_super() or loja_id = public.app_loja_id());
create policy "caixa_politica_gerir" on public.tab_caixa_politica for all using (public.app_caixa_pode_gerir(loja_id)) with check (public.app_caixa_pode_gerir(loja_id));

-- Operador: antes qualquer usuário da loja gravava; agora só a gestão (a leitura continua por loja).
drop policy if exists "rls_loja_tab_operadores_caixa" on public.tab_operadores_caixa;
drop policy if exists "operadores_caixa_ler" on public.tab_operadores_caixa;
drop policy if exists "operadores_caixa_gerir" on public.tab_operadores_caixa;
create policy "operadores_caixa_ler" on public.tab_operadores_caixa for select using (public.app_is_super() or loja_id = public.app_loja_id());
create policy "operadores_caixa_gerir" on public.tab_operadores_caixa for all using (public.app_caixa_pode_gerir(loja_id)) with check (public.app_caixa_pode_gerir(loja_id));

revoke all on public.tab_pdvs, public.tab_caixa_politica from public, anon;
grant select, insert, update, delete on public.tab_pdvs, public.tab_caixa_politica to authenticated;

-- Leitura do operador sem senha_hash/senha_nova (o app lista colunas explícitas, nunca "*").
revoke select on public.tab_operadores_caixa from authenticated;
revoke insert, update on public.tab_operadores_caixa from authenticated;
grant select (id, loja_id, nome, codigo, ativo, criado_em, tem_senha) on public.tab_operadores_caixa to authenticated;
grant insert (loja_id, nome, codigo, ativo, senha_nova) on public.tab_operadores_caixa to authenticated;
grant update (nome, codigo, ativo, senha_nova) on public.tab_operadores_caixa to authenticated;
grant delete on public.tab_operadores_caixa to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true | true
select
  to_regclass('public.tab_pdvs') is not null                                   as tabela_pdvs,
  to_regclass('public.tab_caixa_politica') is not null                         as tabela_politica,
  exists (select 1 from information_schema.columns where table_schema='public' and table_name='tab_caixas' and column_name='pdv_id') as caixa_tem_pdv,
  not has_column_privilege('authenticated', 'public.tab_operadores_caixa', 'senha_hash', 'select') as hash_da_senha_nao_legivel;

-- Rollback:
-- drop trigger if exists tg_caixa_controle on public.tab_caixas;
-- drop trigger if exists tg_operador_caixa_exclusao on public.tab_operadores_caixa;
-- drop trigger if exists tg_operador_caixa_valida on public.tab_operadores_caixa;
-- drop trigger if exists tg_pdv_valida on public.tab_pdvs;
-- drop trigger if exists tg_caixa_politica_valida on public.tab_caixa_politica;
-- alter table public.tab_caixas drop column if exists senha_operador, drop column if exists pdv_id;
-- alter table public.tab_operadores_caixa drop column if exists senha_nova, drop column if exists tem_senha, drop column if exists senha_hash;
-- drop table if exists public.tab_caixa_politica; drop table if exists public.tab_pdvs;
-- drop policy if exists "operadores_caixa_gerir" on public.tab_operadores_caixa; drop policy if exists "operadores_caixa_ler" on public.tab_operadores_caixa;
-- create policy "rls_loja_tab_operadores_caixa" on public.tab_operadores_caixa for all using (public.app_is_super() or loja_id = public.app_loja_id()) with check (public.app_is_super() or loja_id = public.app_loja_id());
-- grant select, insert, update, delete on public.tab_operadores_caixa to authenticated;
