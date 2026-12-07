-- ════════════════════════════════════════════════════════════
--  296 — Cadastro de usuário: servidor volta a poder gravar a senha protegida
--
--  Roda no HOMOLOGAÇÃO e na PRODUÇÃO (idempotente).
--
--  Problema (HML, 07/12/2026): o servidor do sistema (service_role) estava sem
--  permissão de EXECUTE em app_definir_senha_hash. A rota
--  /api/gerenciar-usuario-auth cria o login, grava a linha em tab_usuarios e
--  chama essa função; sem a permissão, o cadastro falhava (CREATE_INCONSISTENT)
--  e nenhum usuário novo conseguia entrar.
--
--  Esta é a permissão definida na 112 (grant ... to service_role) e na
--  baseline de ACL da 170 (service_role = EXECUTE). Na PRODUÇÃO ela já existe:
--  lá o grant não muda nada.
--
--  Só dá permissão ao service_role (chave que fica apenas no servidor).
--  anon e authenticated continuam SEM acesso.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- revoke execute on function public.app_definir_senha_hash(bigint, text) from service_role;

begin;

do $pre$
begin
  if to_regprocedure('public.app_definir_senha_hash(bigint, text)') is null then
    raise exception 'precheck 296: falta app_definir_senha_hash (migration 112); nada foi alterado';
  end if;
end;
$pre$;

grant execute on function public.app_definir_senha_hash(bigint, text) to service_role;
revoke execute on function public.app_definir_senha_hash(bigint, text) from public, anon, authenticated;

do $pos$
begin
  if not has_function_privilege('service_role', 'public.app_definir_senha_hash(bigint, text)', 'execute') then
    raise exception 'poscheck 296: service_role continua sem EXECUTE';
  end if;
  if has_function_privilege('anon', 'public.app_definir_senha_hash(bigint, text)', 'execute')
     or has_function_privilege('authenticated', 'public.app_definir_senha_hash(bigint, text)', 'execute') then
    raise exception 'poscheck 296: anon/authenticated não podem executar app_definir_senha_hash';
  end if;
end;
$pos$;

commit;
