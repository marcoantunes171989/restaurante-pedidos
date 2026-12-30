-- 379 · Caixa: grava só quem opera o caixa, e caixa fechado não muda.
--
-- Antes: qualquer login da loja inseria movimento, alterava (e, na PROD,
-- apagava) um caixa, inclusive já fechado.
--
-- Agora:
--   * inserir/alterar caixa e inserir movimento exige acesso de caixa
--     (administrador/gerente ou tela cashier, op_caixa, caixa, caixa-historico);
--   * movimento só entra em caixa aberto;
--   * caixa fechado só aceita a conferência da tesouraria;
--   * ninguém apaga caixa nem movimento pela API.
--
-- O desfazer abaixo não devolve a permissão de apagar caixa, de propósito.
--
-- Rollback:
-- drop policy if exists caixa_opera_inserir on public.tab_caixas;
-- drop policy if exists caixa_opera_alterar on public.tab_caixas;
-- drop policy if exists caixa_mov_opera_inserir on public.tab_caixa_mov;
-- drop trigger if exists tg_caixa_a_fechado on public.tab_caixas;
-- drop trigger if exists tg_caixa_mov_so_aberto on public.tab_caixa_mov;
-- drop function if exists public.app_pp_caixa_fechado_imutavel();
-- drop function if exists public.app_pp_caixa_mov_so_aberto();
-- drop function if exists public.app_pp_caixa_pode_gravar(bigint);

begin;

create or replace function public.app_pp_caixa_pode_gravar(p_loja_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_caixa_pode_gerir(p_loja_id), false) or exists (
    select 1 from public.tab_usuarios u
     where lower(trim(u.email)) = lower(trim(coalesce(public.app_caller_email(), '')))
       and coalesce(u.ativo, false)
       and u.loja_id is not distinct from p_loja_id
       and coalesce(u.ids_acesso, '{}'::text[]) && array['admin', 'cashier', 'op_caixa', 'caixa', 'caixa-historico']);
$$;
revoke all on function public.app_pp_caixa_pode_gravar(bigint) from public, anon;
grant execute on function public.app_pp_caixa_pode_gravar(bigint) to authenticated;

-- Restritivas: somam à regra por loja já existente. Funções do servidor não passam por elas.
drop policy if exists caixa_opera_inserir on public.tab_caixas;
create policy caixa_opera_inserir on public.tab_caixas as restrictive for insert
  with check (public.app_pp_caixa_pode_gravar(loja_id));
drop policy if exists caixa_opera_alterar on public.tab_caixas;
create policy caixa_opera_alterar on public.tab_caixas as restrictive for update
  using (public.app_pp_caixa_pode_gravar(loja_id))
  with check (public.app_pp_caixa_pode_gravar(loja_id));
drop policy if exists caixa_mov_opera_inserir on public.tab_caixa_mov;
create policy caixa_mov_opera_inserir on public.tab_caixa_mov as restrictive for insert
  with check (public.app_pp_caixa_pode_gravar(loja_id));

revoke delete on public.tab_caixas from anon, authenticated;
revoke update, delete on public.tab_caixa_mov from anon, authenticated;

-- Sem security definer: vale só para a chamada direta do app (current_user é o
-- da API). Cascatas de chave estrangeira e manutenção no banco seguem livres.
create or replace function public.app_pp_caixa_fechado_imutavel()
returns trigger language plpgsql set search_path = public as $$
declare
  livres text[] := array['tesouraria_status', 'tesouraria_conferido_por', 'tesouraria_conferido_em', 'proximo_fundo_troco', 'senha_operador'];
begin
  if current_user in ('anon', 'authenticated') and old.status = 'fechado'
     and (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
    raise exception 'caixa_ja_fechado';
  end if;
  return new;
end;
$$;
-- "a_fechado": roda antes do tg_caixa_controle (ordem alfabética).
drop trigger if exists tg_caixa_a_fechado on public.tab_caixas;
create trigger tg_caixa_a_fechado before update on public.tab_caixas
  for each row execute function public.app_pp_caixa_fechado_imutavel();

create or replace function public.app_pp_caixa_mov_so_aberto()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.caixa_id is not null then
    -- "for share" espera um fechamento em andamento terminar.
    perform 1 from public.tab_caixas c
      where c.id = new.caixa_id and c.loja_id is not distinct from new.loja_id and c.status = 'aberto'
      for share;
    if not found then raise exception 'caixa_fechado'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.app_pp_caixa_mov_so_aberto() from public, anon, authenticated;
drop trigger if exists tg_caixa_mov_so_aberto on public.tab_caixa_mov;
create trigger tg_caixa_mov_so_aberto before insert on public.tab_caixa_mov
  for each row execute function public.app_pp_caixa_mov_so_aberto();

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: 3 | 2 | false. "sem_acesso" lista quantos
-- usuários ativos já lançaram no caixa e hoje não teriam mais acesso (esperado: 0).
select
  (select count(*) from pg_policies where schemaname = 'public' and policyname like 'caixa%opera%') as regras,
  (select count(*) from pg_trigger where tgname in ('tg_caixa_a_fechado', 'tg_caixa_mov_so_aberto')) as gatilhos,
  has_table_privilege('authenticated', 'public.tab_caixas', 'delete') as apaga_caixa,
  (select count(distinct u.id) from public.tab_caixa_mov m join public.tab_usuarios u on u.id = m.usuario_id
    where coalesce(u.ativo, false) and not coalesce(u.super_admin, false)
      and not (coalesce(u.ids_acesso, '{}'::text[]) && array['admin', 'cashier', 'op_caixa', 'caixa', 'caixa-historico'])
      and lower(coalesce(u.perfil, '')) not in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')) as sem_acesso;
