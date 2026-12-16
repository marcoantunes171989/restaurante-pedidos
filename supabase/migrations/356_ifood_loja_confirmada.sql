-- ════════════════════════════════════════════════════════════
--  356 — iFood: ID de loja novo só vale depois que o suporte confirmar
--
--  Escopo-release: hml
--
--  A credencial do iFood é uma só para todas as lojas, então quem soubesse o ID
--  (merchantId) de um restaurante já autorizado e ainda não ligado poderia
--  vinculá-lo e receber os pedidos dele. Agora todo ID novo ou trocado nasce
--  "não confirmado" (gatilho, vale para qualquer caminho de gravação) e só o
--  administrador geral confirma, pelo servidor. As ligações que já existem
--  continuam valendo.
--
--  Depende da 242 (loja_integracao_ifood) e da 345 (app_ifood_contexto). Idempotente.
--  Rollback:
--    drop trigger if exists trg_ifood_loja_confirmacao on public.loja_integracao_ifood;
--    drop function if exists public.app_pp_ifood_loja_confirmacao();
--    alter table public.loja_integracao_ifood drop column if exists merchant_confirmado;
--    (e rodar de novo o app_ifood_contexto da 345)
-- ════════════════════════════════════════════════════════════

do $$
begin
  if to_regclass('public.loja_integracao_ifood') is null
     or to_regprocedure('public.app_ifood_contexto(bigint)') is null then
    raise exception 'precheck 356: rode antes as migrations 242 e 345; nada foi alterado.';
  end if;

  -- Só na primeira vez: quem já estava ligado continua valendo.
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'loja_integracao_ifood' and column_name = 'merchant_confirmado') then
    alter table public.loja_integracao_ifood add column merchant_confirmado boolean not null default false;
    update public.loja_integracao_ifood set merchant_confirmado = true;
  end if;
end $$;

create or replace function public.app_pp_ifood_loja_confirmacao()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.merchant_id is distinct from old.merchant_id then
    new.merchant_confirmado := false;
  end if;
  return new;
end;
$$;
revoke all on function public.app_pp_ifood_loja_confirmacao() from public, anon, authenticated;

drop trigger if exists trg_ifood_loja_confirmacao on public.loja_integracao_ifood;
create trigger trg_ifood_loja_confirmacao
  before insert or update on public.loja_integracao_ifood
  for each row execute function public.app_pp_ifood_loja_confirmacao();

-- Mesmo corpo da 345, informando também se quem chama é o administrador geral.
create or replace function public.app_ifood_contexto(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_super boolean := coalesce(v_u.super_admin, false);
  v_ids text[] := coalesce(v_u.ids_acesso, '{}'::text[]);
begin
  if p_loja_id is null or (not v_super and (v_u.loja_id is distinct from p_loja_id
     or not (v_ids && array['cashier','admin','kitchen','ifood']))) then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'lojaId', p_loja_id,
    'superAdmin', v_super,
    'podeConfigurar', v_super or 'admin' = any(v_ids),
    'podeReceber', v_super or 'cashier' = any(v_ids));
end;
$$;
revoke all on function public.app_ifood_contexto(bigint) from public, anon;
grant execute on function public.app_ifood_contexto(bigint) to authenticated, service_role;

notify pgrst, 'reload schema';
