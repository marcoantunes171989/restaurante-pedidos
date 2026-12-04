-- ════════════════════════════════════════════════════════════════════════
--  274 — CORREÇÃO: a migration 272 (PIN de supervisor) nunca aplicou,
--  nem em HML nem em PROD.
--
--  Causa raiz (mesmo bug da migration 112, já corrigido uma vez pela 113):
--  no Supabase o pgcrypto é instalado no schema `extensions`, não em
--  `public` nem num schema chamado `pgcrypto`. A migration 272 tinha dois
--  problemas:
--
--   1) O precheck checava `to_regprocedure('pgcrypto.crypt(text,text)')`
--      (schema que não existe) e `to_regprocedure('public.crypt(text,text)')`
--      (schema errado) — os dois sempre voltam null, então o precheck
--      SEMPRE lançava a exceção "falta tab_usuarios ou a extensão pgcrypto",
--      mesmo com o pgcrypto instalado e funcionando (em `extensions`).
--      Foi exatamente esse erro que apareceu em Atualizar Produção
--      (arquivo 272_pin_supervisor_pdv.sql) e reverteu a tentativa.
--
--   2) Mesmo se o precheck passasse, a função `app_pdv_verificar_pin_supervisor`
--      tinha `set search_path = public` (sem `extensions`): o `crypt()`
--      dentro dela não resolveria em tempo de execução — igual à migration
--      112 antes da 113.
--
--  Esta migration refaz 272 com os dois pontos corrigidos. Idempotente:
--  pode rodar em cima de um banco onde 272 nunca aplicou (HML e PROD,
--  confirmado) sem problema. Sem begin/commit explícitos (executor de PROD
--  roda via EXECUTE — ver 237).
-- ════════════════════════════════════════════════════════════════════════

do $$ begin
  if to_regclass('public.tab_usuarios') is null
     or (to_regprocedure('extensions.crypt(text,text)') is null and to_regprocedure('public.crypt(text,text)') is null) then
    raise exception 'precheck 274: falta tab_usuarios ou a extensão pgcrypto (migration 112/113); nada foi alterado.';
  end if;
end $$;

alter table public.tab_usuarios
  add column if not exists pin_supervisor_hash text;

comment on column public.tab_usuarios.pin_supervisor_hash is
  'Hash bcrypt (pgcrypto crypt/gen_salt bf) do PIN de autorização do PDV. NUNCA retornar nem comparar fora do banco. Cadastrado manualmente por quem tem acesso de escrita ao banco (ver cabeçalho da migration 272) até existir uma função/tela própria.';

create or replace function public.app_pdv_verificar_pin_supervisor(p_loja_id bigint, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  r record;
begin
  if p_loja_id is null or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;

  for r in
    select id, nome, pin_supervisor_hash
    from public.tab_usuarios
    where coalesce(ativo, true) = true
      and pin_supervisor_hash is not null
      and (coalesce(super_admin, false) = true or loja_id = p_loja_id)
      and (coalesce(super_admin, false) = true or 'admin' = any(coalesce(ids_acesso, '{}'::text[])))
  loop
    if r.pin_supervisor_hash = crypt(p_pin, r.pin_supervisor_hash) then
      return jsonb_build_object('ok', true, 'usuario', jsonb_build_object('id', r.id, 'nome', r.nome));
    end if;
  end loop;

  return jsonb_build_object('ok', false, 'code', 'INVALID_PIN');
end;
$$;
revoke all on function public.app_pdv_verificar_pin_supervisor(bigint, text) from public;
grant execute on function public.app_pdv_verificar_pin_supervisor(bigint, text) to anon, authenticated;
comment on function public.app_pdv_verificar_pin_supervisor(bigint, text) is
  'Verifica PIN de supervisor por HASH para autorizações do PDV (V3 seção 4.3/7). Só leitura. NUNCA retorna PIN nem hash.';

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_usuarios' and column_name = 'pin_supervisor_hash') as tem_coluna,
  exists (select 1 from pg_proc where proname = 'app_pdv_verificar_pin_supervisor') as tem_funcao_verificar,
  (crypt('teste-sanidade-274', gen_salt('bf', 4)) is not null) as pgcrypto_ok;

-- Rollback:
-- revoke execute on function public.app_pdv_verificar_pin_supervisor(bigint, text) from anon, authenticated;
-- drop function if exists public.app_pdv_verificar_pin_supervisor(bigint, text);
-- alter table public.tab_usuarios drop column if exists pin_supervisor_hash;
