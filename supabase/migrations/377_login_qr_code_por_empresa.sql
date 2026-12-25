-- ════════════════════════════════════════════════════════════
--  377 — Entrar com QR Code é parâmetro da empresa (Parâmetros › Acesso ao sistema)
--
--  Escopo-release: prod
--
--  Padrão NÃO para todas as empresas, novas e existentes: o botão de QR Code só aparece na
--  tela de login depois que a empresa marcar Sim. Antes do login a tela só consegue ler o
--  Sim/Não pelo CNPJ. Gravação: administrador ou gestor da empresa (ou administrador geral).
--
--  Aditivo e idempotente. Requer a 218 (app_pp_quem_chama). Rodar antes de publicar a tela nova;
--  sem ela o QR Code fica escondido (vale o padrão Não). Rollback no final do arquivo.
-- ════════════════════════════════════════════════════════════

do $$ begin
  if to_regprocedure('public.app_pp_quem_chama()') is null then
    raise exception 'precheck 377: falta a migration 218 (app_pp_quem_chama); nada foi alterado.';
  end if;
end $$;

alter table public.tab_lojas add column if not exists login_qr_code boolean not null default false;

create or replace function public.pub_login_qr_code(p_documento text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select l.login_qr_code
      from public.tab_lojas l
     where length(regexp_replace(coalesce(p_documento, ''), '[^0-9A-Za-z]', '', 'g')) >= 11
       and l.documento is not null
       and upper(regexp_replace(l.documento, '[^0-9A-Za-z]', '', 'g'))
         = upper(regexp_replace(p_documento, '[^0-9A-Za-z]', '', 'g'))
     limit 1), false);
$$;

create or replace function public.app_login_qr_code(p_loja_id bigint)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  if not coalesce(v_u.super_admin, false) and v_u.loja_id is distinct from p_loja_id then raise exception 'forbidden'; end if;
  return coalesce((select l.login_qr_code from public.tab_lojas l where l.id = p_loja_id), false);
end;
$$;

create or replace function public.app_salvar_login_qr_code(p_loja_id bigint, p_ativo boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  if not coalesce(v_u.super_admin, false) and (
       v_u.loja_id is distinct from p_loja_id
       or not (lower(coalesce(v_u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
               or 'admin' = any(coalesce(v_u.ids_acesso, '{}'::text[])))) then
    raise exception 'forbidden';
  end if;
  if p_ativo is null then raise exception 'parametro_invalido'; end if;
  -- Onde existe a trava de manutenção, ela vale aqui também.
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;
  update public.tab_lojas set login_qr_code = p_ativo where id = p_loja_id;
  if not found then raise exception 'loja_nao_encontrada'; end if;
  return p_ativo;
end;
$$;

revoke all on function public.pub_login_qr_code(text) from public, anon, authenticated;
revoke all on function public.app_login_qr_code(bigint) from public, anon, authenticated;
revoke all on function public.app_salvar_login_qr_code(bigint, boolean) from public, anon, authenticated;
grant execute on function public.pub_login_qr_code(text) to anon, authenticated;
grant execute on function public.app_login_qr_code(bigint) to authenticated;
grant execute on function public.app_salvar_login_qr_code(bigint, boolean) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada)
select
  to_regprocedure('public.pub_login_qr_code(text)') is not null                   as consulta_login,
  to_regprocedure('public.app_login_qr_code(bigint)') is not null                 as leitura,
  to_regprocedure('public.app_salvar_login_qr_code(bigint, boolean)') is not null as gravacao;

-- Rollback:
-- drop function if exists public.app_salvar_login_qr_code(bigint, boolean);
-- drop function if exists public.app_login_qr_code(bigint);
-- drop function if exists public.pub_login_qr_code(text);
-- alter table public.tab_lojas drop column if exists login_qr_code;
