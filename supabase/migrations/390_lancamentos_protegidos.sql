-- ════════════════════════════════════════════════════════════
--  390 — Financeiro: só a gestão grava, nada é apagado e tudo fica registrado
--
--  Escopo-release: prod
--
--  Antes: a regra de tab_lancamentos conferia só a empresa. Qualquer login da
--  loja (garçom, cozinha) lia, alterava e apagava lançamento pela API, até conta
--  já paga, sem auditoria.
--
--  Agora:
--   * lê e grava quem tem acesso ao painel administrativo, onde fica o Financeiro
--     (decisão do Marco, 26/12/2026). Quem opera o caixa continua lendo
--     só os títulos de convênio, que o PDV usa para conferir o limite;
--   * ninguém apaga pela API: cancela, com motivo. Cancelado não muda mais;
--   * lançamento de nota fiscal só muda pela nota (o de convênio já é da 369);
--   * mudar conta já paga exige motivo, que vai para a auditoria;
--   * valor precisa ser maior que zero; empresa e vínculos não mudam;
--   * criar, alterar, dar baixa, cancelar e apagar (manutenção no banco) de
--     lançamento manual vão para a auditoria, na mesma transação;
--   * na auditoria, o registro de lançamento só é lido pela gestão (ele traz descrição e
--     valor, e o app carrega a auditoria para todo login) e só o banco o grava.
--
--  Convênio e nota fiscal gravam por funções do servidor (SECURITY DEFINER), que
--  não passam pelas regras de acesso nem pela trava abaixo.
--
--  Ordem: pode entrar antes ou depois do app, um logo após o outro. Com o app antigo, o
--  botão Excluir, a situação "Cancelado" e a mudança em conta já paga são recusados. Com o
--  app novo e sem esta migration, cancelar e mudar conta já paga falham, com aviso na tela.
--  Requer 053, 197, 258 e 379; idempotente.
--
--  Desfazer: bloco "Rollback" no fim do arquivo (as colunas ficam, com o que já foi
--  gravado; a permissão de apagar e a leitura aberta da auditoria de lançamento não
--  voltam, de propósito).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regclass('public.tab_lancamentos') is null
     or to_regprocedure('public.app_pp_caixa_pode_gravar(bigint)') is null
     or (select count(*) from information_schema.columns
          where table_schema = 'public' and table_name = 'tab_lancamentos'
            and column_name in ('documento_fiscal_id', 'empresa_convenio_id', 'fechamento_convenio_id', 'pagamento_id')) <> 4
     or (select count(*) from information_schema.columns
          where table_schema = 'public' and table_name = 'tab_auditoria'
            and column_name in ('nivel_risco', 'usuario_email', 'dados_anteriores', 'dados_novos', 'origem')) <> 5 then
    raise exception 'precheck 390: aplique antes as migrations 053, 197, 258 e 379. Nada foi alterado.';
  end if;
  -- As regras abaixo só restringem: sem a regra por empresa (168) elas não bastam.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tab_lancamentos' and policyname = 'rls_loja_tab_lancamentos')
     or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tab_lancamentos' and policyname = 'lancamentos_all') then
    raise exception 'precheck 390: a regra por empresa de tab_lancamentos (migration 168) não está como esperado. Nada foi alterado.';
  end if;
end;
$pre$;

alter table public.tab_lancamentos add column if not exists motivo_cancelamento text;
alter table public.tab_lancamentos add column if not exists cancelado_em        timestamptz;
alter table public.tab_lancamentos add column if not exists cancelado_por       bigint;
-- Só transporta o motivo do app até a auditoria: o gatilho esvazia antes de gravar.
alter table public.tab_lancamentos add column if not exists motivo_alteracao    text;

-- ── Quem tem o painel administrativo ──────────────────────────
-- A mesma conta do app (canAccess(usuario, "admin")): acesso "admin" na lista ou, no cadastro
-- antigo com a lista vazia, o padrão do cargo (src/lib/usuarioForm.js).
create or replace function public.app_pp_financeiro_pode(p_loja_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_is_super(), false) or exists (
    select 1 from public.tab_usuarios u
     where lower(trim(u.email)) = lower(trim(coalesce(public.app_caller_email(), '')))
       and coalesce(u.ativo, false)
       and u.loja_id is not distinct from p_loja_id
       and ('admin' = any(coalesce(u.ids_acesso, '{}'::text[]))
            or (cardinality(coalesce(u.ids_acesso, '{}'::text[])) = 0 and lower(trim(coalesce(u.perfil, ''))) in ('gestor', 'administrador'))));
$$;
revoke all on function public.app_pp_financeiro_pode(bigint) from public, anon;
grant execute on function public.app_pp_financeiro_pode(bigint) to authenticated;

-- ── 1. Quem acessa ────────────────────────────────────────────
-- Restritivas: somam-se à regra por empresa. O "(select ...)" faz a conferência uma
-- vez por consulta, e não uma vez por linha.
alter table public.tab_lancamentos enable row level security;
drop policy if exists pp_lancamentos_ler on public.tab_lancamentos;
create policy pp_lancamentos_ler on public.tab_lancamentos as restrictive for select
  using ((select public.app_pp_financeiro_pode(public.app_loja_id()))
         or (empresa_convenio_id is not null and (select public.app_pp_caixa_pode_gravar(public.app_loja_id()))));
drop policy if exists pp_lancamentos_inserir on public.tab_lancamentos;
create policy pp_lancamentos_inserir on public.tab_lancamentos as restrictive for insert
  with check ((select public.app_pp_financeiro_pode(public.app_loja_id())));
drop policy if exists pp_lancamentos_alterar on public.tab_lancamentos;
create policy pp_lancamentos_alterar on public.tab_lancamentos as restrictive for update
  using ((select public.app_pp_financeiro_pode(public.app_loja_id())))
  with check ((select public.app_pp_financeiro_pode(public.app_loja_id())));

-- A auditoria guarda descrição e valor: vale a mesma regra de leitura, e ninguém forja o registro.
alter table public.tab_auditoria enable row level security;
drop policy if exists pp_auditoria_lancamento_ler on public.tab_auditoria;
create policy pp_auditoria_lancamento_ler on public.tab_auditoria as restrictive for select
  using (entidade is distinct from 'lancamento' or (select public.app_pp_financeiro_pode(public.app_loja_id())));
drop policy if exists pp_auditoria_lancamento_inserir on public.tab_auditoria;
create policy pp_auditoria_lancamento_inserir on public.tab_auditoria as restrictive for insert
  with check (
    -- Nem com outra grafia ("Lançamento", espaço, caractere invisível), nem se passando pelo servidor.
    regexp_replace(translate(lower(coalesce(entidade, '')), 'áàãâäçÁÀÃÂÄÇ', 'aaaaacaaaaac'), '[^a-z]', '', 'g') <> 'lancamento'
    -- Letra de outro alfabeto parece igual na tela e passaria pela comparação.
    and coalesce(entidade, '') || coalesce(origem, '') !~ '[^\u0020-\u00ff]'
    and regexp_replace(lower(coalesce(origem, '')), '[^a-z]', '', 'g') <> 'servidor');

revoke all on public.tab_lancamentos from anon;
revoke delete, truncate on public.tab_lancamentos from authenticated;
-- anon deixa de ler a tabela; ele não tem empresa e já não recebia nenhuma linha.
grant execute on function public.app_pp_caixa_pode_gravar(bigint) to authenticated;

-- ── 2. O que pode mudar ───────────────────────────────────────
-- SECURITY INVOKER de propósito: current_user precisa ser o papel de quem pede.
create or replace function public.app_pp_lancamento_conferir()
returns trigger language plpgsql security invoker set search_path = public as $$
declare
  v_motivo text;
  v_motivos jsonb := coalesce(nullif(current_setting('pp.motivos_da_alteracao', true), ''), '{}')::jsonb - new.id::text;
  -- Só o banco preenche. Pelo nome, para valer também onde alguma coluna ainda não existe.
  v_reservadas constant text[] := array['documento_fiscal_id', 'empresa_convenio_id', 'fechamento_convenio_id', 'pagamento_id',
                                        'nota_individual_id', 'cliente_id', 'numero_cupom_fiscal'];
begin
  -- O motivo da alteração não fica na conta: vai para a auditoria (app_pp_lancamento_auditar), na mesma transação.
  perform set_config('pp.motivos_da_alteracao', v_motivos::text, true);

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
drop trigger if exists tg_lancamento_conferir on public.tab_lancamentos;
create trigger tg_lancamento_conferir before insert or update on public.tab_lancamentos
  for each row execute function public.app_pp_lancamento_conferir();

-- ── 3. Auditoria ──────────────────────────────────────────────
-- Só lançamento manual: nota fiscal e convênio têm o próprio histórico.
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

  insert into public.tab_auditoria
    (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, dados_anteriores, dados_novos, nivel_risco, origem)
  values
    ((select l.id from public.tab_lojas l where l.id = v_linha.loja_id), v_user.id,
     coalesce(nullif(btrim(v_user.nome), ''), v_email, 'Banco de dados'), v_email,
     v_acao, 'lancamento', v_linha.id,
     jsonb_build_object('descricao', v_linha.descricao, 'tipo', v_linha.tipo, 'valor', v_linha.valor, 'situacao', v_linha.status,
       'data', v_linha.data, 'vencimento', v_linha.vencimento, 'motivo', coalesce(v_linha.motivo_cancelamento,
         nullif(current_setting('pp.motivos_da_alteracao', true), '')::jsonb ->> v_linha.id::text)),
     v_antes, v_depois, v_risco, 'servidor');
  return null;
end;
$$;
revoke all on function public.app_pp_lancamento_auditar() from public, anon, authenticated;
drop trigger if exists tg_lancamento_auditar on public.tab_lancamentos;
create trigger tg_lancamento_auditar after insert or update or delete on public.tab_lancamentos
  for each row execute function public.app_pp_lancamento_auditar();

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: 3 | 2 | 2 | false | false
select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'tab_lancamentos'
     and policyname like 'pp_lancamentos_%' and permissive = 'RESTRICTIVE')                                as regras,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'tab_auditoria'
     and policyname like 'pp_auditoria_lancamento_%' and permissive = 'RESTRICTIVE')                       as regras_da_auditoria,
  (select count(*) from pg_trigger where tgname in ('tg_lancamento_conferir', 'tg_lancamento_auditar'))    as gatilhos,
  has_table_privilege('authenticated', 'public.tab_lancamentos', 'delete')                                 as logado_apaga,
  has_table_privilege('anon', 'public.tab_lancamentos', 'select')                                          as anon_le;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop trigger if exists tg_lancamento_auditar on public.tab_lancamentos;
-- drop trigger if exists tg_lancamento_conferir on public.tab_lancamentos;
-- drop function if exists public.app_pp_lancamento_auditar();
-- drop function if exists public.app_pp_lancamento_conferir();
-- drop policy if exists pp_lancamentos_ler on public.tab_lancamentos;
-- drop policy if exists pp_lancamentos_inserir on public.tab_lancamentos;
-- drop policy if exists pp_lancamentos_alterar on public.tab_lancamentos;
-- drop policy if exists pp_auditoria_lancamento_inserir on public.tab_auditoria;
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
