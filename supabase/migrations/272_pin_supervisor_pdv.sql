-- ════════════════════════════════════════════════════════════════════════
--  272_pin_supervisor_pdv.sql — PIN de supervisor para autorizações do PDV
--  (seção 4.3/7 da especificação "PDV Premium V3"): desconto/acréscimo
--  acima do limite da empresa, e cancelamento de item, passam a poder ser
--  autorizados por um PIN curto — sem reaproveitar o login completo
--  (auth.signInWithPassword trocaria a sessão do operador do caixa).
--
--  Mesma técnica da migration 112 (hash de senha por bcrypt/pgcrypto),
--  agora num campo PRÓPRIO: `pin_supervisor_hash`. O PIN NUNCA é comparado
--  no navegador nem devolvido por nenhuma função — só o hash fica no banco.
--
--  app_pdv_verificar_pin_supervisor(loja, pin): acha, entre os usuários
--  ativos da loja (ou super_admin) com `admin` em ids_acesso e PIN já
--  cadastrado, algum cujo PIN bata. Devolve {ok, usuario:{id,nome}} ou
--  {ok:false, code}. Concedida a anon+authenticated (mesmo padrão de
--  app_validar_login) porque o PDV roda com a sessão do OPERADOR do caixa,
--  não a do supervisor — ela não pode depender de um JWT de admin. Só LÊ
--  (nenhum insert/update/delete): não entra no inventário de "escritores de
--  negócio" do write-fence (tests/server/db-release-i2d1-write-fence.test.js).
--
--  NÃO inclui, de propósito, uma função para CADASTRAR o PIN (ela
--  escreveria em tab_usuarios e precisaria entrar no manifesto do write-fence
--  — server/db-release-write-fence-manifest.js — com guard e hash
--  corretos, o que é trabalho à parte, de quem já mexe nesse manifesto).
--  Até existir essa função (ou uma tela), o PIN de cada supervisor é
--  cadastrado manualmente por quem tem acesso de escrita ao banco:
--    update tab_usuarios set pin_supervisor_hash = crypt('1234', gen_salt('bf', 10))
--      where id = <id do supervisor>;
--
--  Tudo aditivo e idempotente.
--
--  CORRIGIDO EM 04/12/2026 (achado ao publicar em PROD pela tela Atualizar
--  Produção — nunca tinha aplicado em nenhum ambiente): o precheck abaixo
--  checava os schemas errados do pgcrypto (`pgcrypto.crypt`/`public.crypt`
--  — no Supabase o crypt() mora em `extensions`), então SEMPRE lançava a
--  exceção, mesmo com o pgcrypto instalado e funcionando. Mesma classe de
--  bug da migration 112, já corrigida uma vez pela 113. Como esta migration
--  roda automaticamente em ordem pela tela Atualizar Produção e para na
--  primeira que falhar, deixá-la quebrada travaria TODA publicação futura
--  pra sempre — por isso a correção foi feita aqui, direto no arquivo (e
--  não numa migration nova), já que ela nunca chegou a aplicar em lugar
--  nenhum (sem risco de "desfazer algo que já está no ar").
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_usuarios') is null
     or (to_regprocedure('extensions.crypt(text,text)') is null and to_regprocedure('public.crypt(text,text)') is null) then
    raise exception 'precheck 272: falta tab_usuarios ou a extensão pgcrypto (migration 112/113); nada foi alterado.';
  end if;
end $$;

alter table public.tab_usuarios
  add column if not exists pin_supervisor_hash text;

comment on column public.tab_usuarios.pin_supervisor_hash is
  'Hash bcrypt (pgcrypto crypt/gen_salt bf) do PIN de autorização do PDV. NUNCA retornar nem comparar fora do banco. Cadastrado manualmente por quem tem acesso de escrita ao banco (ver cabeçalho desta migration) até existir uma função/tela própria.';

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

-- Conferência (não altera nada). Esperado: true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_usuarios' and column_name = 'pin_supervisor_hash') as tem_coluna,
  exists (select 1 from pg_proc where proname = 'app_pdv_verificar_pin_supervisor') as tem_funcao_verificar;

-- Rollback:
-- revoke execute on function public.app_pdv_verificar_pin_supervisor(bigint, text) from anon, authenticated;
-- drop function if exists public.app_pdv_verificar_pin_supervisor(bigint, text);
-- alter table public.tab_usuarios drop column if exists pin_supervisor_hash;
