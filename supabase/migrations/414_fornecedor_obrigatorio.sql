-- ════════════════════════════════════════════════════════════
--  414 — Financeiro: fornecedor obrigatório na despesa
--
--  Escopo-release: prod
--
--  Antes: o fornecedor era opcional (407), e parte das despesas ficava sem dizer para quem foi o dinheiro.
--
--  Agora, por empresa, com a regra nascendo em Sim:
--   * despesa nova, única, parcelada ou recorrente, só entra com fornecedor. Vale para salário, aluguel e imposto;
--   * a despesa antiga sem fornecedor fica como está. Dar baixa e cancelar seguem livres; mudar qualquer outro
--     dado dela pede o fornecedor;
--   * a repetição antiga sem fornecedor continua criando as próximas contas;
--   * a gestão desliga ou liga em Parâmetros, e a troca vai para a Auditoria.
--
--  Fica de fora: receita, lançamento de nota fiscal, título de convênio, o que as funções do servidor gravam
--  sozinhas e a empresa sem Contas a Pagar, por plano ou ajuste (326), que não tem onde escolher o fornecedor.
--  Se a 390 ou a 399 for reaplicada, ou a 407 desfeita, as contas deixam de conhecer o fornecedor e a regra para
--  de exigir sozinha; reaplicar a 407 volta a valer.
--  Nenhuma conta é alterada. Ordem: primeiro o app, depois esta migration; ao contrário, o app antigo recusa a
--  despesa sem explicar o motivo. Requer 326, 390, 399, 401 e 407; idempotente. Se o Financeiro estiver em uso,
--  desiste em 3 segundos sem alterar nada: rode de novo.
--  Desfazer: bloco "Rollback" no fim, antes do desfazer da 407. A coluna fica, com a escolha de cada empresa.
-- ════════════════════════════════════════════════════════════

begin;

set local lock_timeout = '3s';

do $pre$
begin
  if to_regprocedure('public.app_tela_liberada(bigint, text)') is null or to_regprocedure('public.app_pp_fornecedores_exigir(bigint, boolean)') is null
     or to_regprocedure('public.app_pp_quem_chama()') is null or to_regprocedure('public.app_lancamento_serie_criar(bigint, uuid, jsonb)') is null
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.tab_lancamentos'::regclass and t.tgname = 'tg_lancamento_fornecedor') then
    raise exception 'precheck 414: aplique antes as migrations 326, 390, 399, 401 e 407. Nada foi alterado.';
  end if;
end;
$pre$;

alter table public.tab_lojas add column if not exists exigir_fornecedor boolean not null default true;
comment on column public.tab_lojas.exigir_fornecedor is 'Despesa nova ou editada precisa de fornecedor (414).';

-- As três condições são as que fazem o campo aparecer na tela: a última é o "vinculo" de app_fornecedores (407).
create or replace function public.app_pp_fornecedor_exigido(p_loja_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select l.exigir_fornecedor from public.tab_lojas l where l.id = p_loja_id), false)
     and public.app_tela_liberada(p_loja_id, 'contas-pagar')
     and (select count(*) = 4 from pg_proc p where p.pronamespace = 'public'::regnamespace and position('fornecedor_id' in p.prosrc) > 0
            and p.proname in ('app_pp_serie_gerar', 'app_lancamento_serie_criar', 'app_lancamento_serie_alterar', 'app_pp_lancamento_auditar'));
$$;
revoke all on function public.app_pp_fornecedor_exigido(bigint) from public, anon, authenticated;

-- "app": gravação direta da tela. "serie": "Esta e as próximas", que grava por função do servidor.
create or replace function public.app_pp_lancamento_exigir_fornecedor()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_livres text[] := array['atualizado_em', 'motivo_alteracao'];
begin
  if new.tipo is distinct from 'despesa' or new.fornecedor_id is not null or new.status = 'cancelado'
     or new.documento_fiscal_id is not null or new.empresa_convenio_id is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    -- Manutenção do banco não tem usuário do app.
    if tg_argv[0] = 'serie' and (old.serie_id is null or coalesce(btrim(public.app_caller_email()), '') = '') then return new; end if;
    if old.status = 'pendente' then v_livres := v_livres || array['status', 'data_pagamento']; end if;  -- a baixa
    if to_jsonb(new) - v_livres = to_jsonb(old) - v_livres then return new; end if;
  end if;
  if public.app_pp_fornecedor_exigido(new.loja_id) then raise exception 'fornecedor_obrigatorio'; end if;
  return new;
end;
$$;
revoke all on function public.app_pp_lancamento_exigir_fornecedor() from public, anon, authenticated;
-- Pelo nome, roda depois de tg_lancamento_conferir, que devolve a conta cancelada ao que era.
drop trigger if exists tg_lancamento_exigir_fornecedor on public.tab_lancamentos;
create trigger tg_lancamento_exigir_fornecedor before insert or update on public.tab_lancamentos
  for each row when (current_user in ('anon', 'authenticated')) execute function public.app_pp_lancamento_exigir_fornecedor('app');
drop trigger if exists tg_lancamento_exigir_fornecedor_serie on public.tab_lancamentos;
create trigger tg_lancamento_exigir_fornecedor_serie before update on public.tab_lancamentos
  for each row when (current_user not in ('anon', 'authenticated')) execute function public.app_pp_lancamento_exigir_fornecedor('serie');

-- Parcelada e recorrente nascem aqui; as contas vêm depois, já com o fornecedor da repetição. A antiga sem fornecedor
-- segue mudando; a que tem não perde.
create or replace function public.app_pp_serie_exigir_fornecedor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.fornecedor_id is null then return new; end if;
  if new.tipo = 'despesa' and new.fornecedor_id is null and coalesce(btrim(public.app_caller_email()), '') <> ''
     and public.app_pp_fornecedor_exigido(new.loja_id) then
    raise exception 'fornecedor_obrigatorio';
  end if;
  return new;
end;
$$;
revoke all on function public.app_pp_serie_exigir_fornecedor() from public, anon, authenticated;
drop trigger if exists tg_serie_exigir_fornecedor on public.tab_lancamento_serie;
create trigger tg_serie_exigir_fornecedor before insert or update of fornecedor_id on public.tab_lancamento_serie
  for each row execute function public.app_pp_serie_exigir_fornecedor();

-- Regra da empresa: lê e muda quem usa Fornecedores. Nulo: sem Contas a Pagar, a regra não se aplica e o parâmetro some.
create or replace function public.app_fornecedor_regra(p_loja_id bigint)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform public.app_pp_fornecedores_exigir(p_loja_id, false);
  return (select l.exigir_fornecedor from public.tab_lojas l where l.id = p_loja_id and public.app_tela_liberada(p_loja_id, 'contas-pagar'));
end;
$$;
revoke all on function public.app_fornecedor_regra(bigint) from public, anon;
grant execute on function public.app_fornecedor_regra(bigint) to authenticated;

create or replace function public.app_fornecedor_definir_regra(p_loja_id bigint, p_exigir boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_u     public.tab_usuarios%rowtype;
  v_antes boolean;
begin
  perform public.app_pp_fornecedores_exigir(p_loja_id, true);
  v_u := public.app_pp_quem_chama();
  if p_exigir is null then raise exception 'fornecedor_regra_invalida'; end if;
  select l.exigir_fornecedor into v_antes from public.tab_lojas l where l.id = p_loja_id for update;
  if v_antes is distinct from p_exigir then
    update public.tab_lojas set exigir_fornecedor = p_exigir where id = p_loja_id;
    insert into public.tab_auditoria (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
    values (p_loja_id, v_u.id, v_u.nome, v_u.email, 'regra_do_fornecedor', 'loja', p_loja_id, jsonb_build_object('regra', 'exigirFornecedor', 'antes', v_antes, 'depois', p_exigir), 'alto', 'servidor');
  end if;
  return p_exigir;
end;
$$;
revoke all on function public.app_fornecedor_definir_regra(bigint, boolean) from public, anon;
grant execute on function public.app_fornecedor_definir_regra(bigint, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: 2 | 3 | true | false
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_fornecedor_regra', 'app_fornecedor_definir_regra')) as funcoes,
  (select count(*) from pg_trigger where tgname in ('tg_lancamento_exigir_fornecedor', 'tg_lancamento_exigir_fornecedor_serie', 'tg_serie_exigir_fornecedor')) as gatilhos,
  (select bool_and(exigir_fornecedor) from public.tab_lojas)                                                                                       as nasce_em_sim,
  has_function_privilege('anon', 'public.app_fornecedor_definir_regra(bigint, boolean)', 'execute')                                               as visitante_muda;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop trigger if exists tg_serie_exigir_fornecedor on public.tab_lancamento_serie;
-- drop trigger if exists tg_lancamento_exigir_fornecedor_serie on public.tab_lancamentos;
-- drop trigger if exists tg_lancamento_exigir_fornecedor on public.tab_lancamentos;
-- drop function if exists public.app_fornecedor_definir_regra(bigint, boolean);
-- drop function if exists public.app_fornecedor_regra(bigint);
-- drop function if exists public.app_pp_serie_exigir_fornecedor();
-- drop function if exists public.app_pp_lancamento_exigir_fornecedor();
-- drop function if exists public.app_pp_fornecedor_exigido(bigint);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
