-- ════════════════════════════════════════════════════════════
--  362 — Parâmetro "Impressão do comprovante de compra" (Configurações › Parâmetros do caixa)
--
--  Escopo-release: prod
--
--  Por loja. 'perguntar' (padrão, como já era): ao concluir o pagamento o PDV pergunta
--  "Deseja imprimir o comprovante?" — Sim abre a prévia para imprimir, Não só volta ao PDV.
--  'direta': o PDV imprime o comprovante sozinho, sem perguntar.
--  Só o PDV lê; o servidor não muda nenhuma regra de venda. Idempotente.
-- ════════════════════════════════════════════════════════════
alter table public.tab_lojas
  add column if not exists comprovante_impressao text not null default 'perguntar';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tab_lojas_comprovante_impressao_chk') then
    alter table public.tab_lojas
      add constraint tab_lojas_comprovante_impressao_chk check (comprovante_impressao in ('perguntar', 'direta'));
  end if;
end $$;

comment on column public.tab_lojas.comprovante_impressao is
  'Parâmetro do caixa (362): perguntar (padrão) = pergunta se imprime o comprovante; direta = imprime sem perguntar.';

-- Lê o parâmetro (qualquer usuário logado da loja ou super admin).
create or replace function public.app_comprovante_impressao_config(p_loja_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
begin
  if v_email is null or trim(v_email) = '' then raise exception 'not_authenticated'; end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then raise exception 'forbidden'; end if;
  if not coalesce(v_caller.super_admin, false) and v_caller.loja_id is distinct from p_loja_id then
    raise exception 'forbidden';
  end if;
  return jsonb_build_object(
    'modo', coalesce((select l.comprovante_impressao from public.tab_lojas l where l.id = p_loja_id), 'perguntar')
  );
end;
$$;
revoke all on function public.app_comprovante_impressao_config(bigint) from public, anon, authenticated;
grant execute on function public.app_comprovante_impressao_config(bigint) to authenticated;

-- Define o modo (só administrador).
create or replace function public.app_comprovante_impressao_definir(p_loja_id bigint, p_modo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
begin
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    perform public.app_assert_business_write_allowed(null, null);
  end if;
  if v_email is null or trim(v_email) = '' then raise exception 'not_authenticated'; end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then raise exception 'forbidden'; end if;
  if not (
    coalesce(v_caller.super_admin, false)
    or lower(coalesce(v_caller.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]))
  ) then raise exception 'forbidden'; end if;
  if not coalesce(v_caller.super_admin, false) and v_caller.loja_id is distinct from p_loja_id then
    raise exception 'forbidden';
  end if;
  if p_modo is null or p_modo not in ('perguntar', 'direta') then raise exception 'modo_invalido'; end if;
  update public.tab_lojas set comprovante_impressao = p_modo where id = p_loja_id;
  if not found then raise exception 'loja_nao_encontrada'; end if;
  return jsonb_build_object('modo', p_modo);
end;
$$;
revoke all on function public.app_comprovante_impressao_definir(bigint, text) from public, anon, authenticated;
grant execute on function public.app_comprovante_impressao_definir(bigint, text) to authenticated;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop function if exists public.app_comprovante_impressao_definir(bigint, text);
-- drop function if exists public.app_comprovante_impressao_config(bigint);
-- alter table public.tab_lojas drop constraint if exists tab_lojas_comprovante_impressao_chk;
-- alter table public.tab_lojas drop column if exists comprovante_impressao;
