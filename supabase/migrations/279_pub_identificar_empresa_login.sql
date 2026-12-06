-- ════════════════════════════════════════════════════════════════════════
--  279_pub_identificar_empresa_login.sql
--
--  NOVO: etapa de identificação da empresa (CNPJ/CPF) ANTES da tela de
--  e-mail/senha no login. Para mostrar o nome/logo certo antes de pedir
--  as credenciais, o front precisa de uma consulta pública (sem JWT, o
--  usuário ainda não está autenticado) que resolva "este CNPJ pertence a
--  qual empresa do Pedido Prime".
--
--  RPC pública SÓ DE LEITURA, no mesmo padrão das outras pub_* (security
--  definer, projeção literal, nunca dado sensível):
--    pub_identificar_empresa_login(p_documento) → id, nome, prefixo,
--      logo_url, ativo, licenca_bloqueada
--  • documento comparado normalizado (sem máscara, maiúsculo) dos dois
--    lados, para bater com "11.222.333/0001-81" ou "11222333000181";
--  • documento com menos de 11 caracteres normalizados (CPF) não busca —
--    evita casar com loja sem CNPJ/CPF cadastrado (documento vazio/nulo);
--  • nunca razão social, endereço, e-mail do responsável, config_externo
--    nem config_crm — só o necessário para branding + conferência.
--  Não altera tabelas, policies, permissões de tabela nem dados.
--  Idempotente (create or replace). Rode primeiro em HOMOLOGAÇÃO; depois,
--  ao promover, em PRODUÇÃO. Sem esta função a nova etapa de login não
--  funciona, mas o login atual (e-mail + senha) continua intacto.
-- ════════════════════════════════════════════════════════════════════════

-- Rollback:
-- revoke all on function public.pub_identificar_empresa_login(text) from anon, authenticated;
-- drop function if exists public.pub_identificar_empresa_login(text);

do $$
begin
  if to_regclass('public.tab_lojas') is null then
    raise exception 'precheck 279: tab_lojas não encontrada.';
  end if;
end $$;

create or replace function public.pub_identificar_empresa_login(p_documento text)
returns table(
  id                bigint,
  nome              text,
  prefixo           text,
  logo_url          text,
  ativo             boolean,
  licenca_bloqueada boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select l.id, l.nome, l.prefixo, l.logo_url, l.ativo, l.licenca_bloqueada
    from public.tab_lojas l
   where length(regexp_replace(coalesce(p_documento, ''), '[^0-9A-Za-z]', '', 'g')) >= 11
     and l.documento is not null
     and upper(regexp_replace(l.documento, '[^0-9A-Za-z]', '', 'g'))
       = upper(regexp_replace(p_documento, '[^0-9A-Za-z]', '', 'g'))
   limit 1;
$$;

revoke all on function public.pub_identificar_empresa_login(text) from public;
revoke all on function public.pub_identificar_empresa_login(text) from anon, authenticated;
grant execute on function public.pub_identificar_empresa_login(text) to anon, authenticated;

comment on function public.pub_identificar_empresa_login(text) is
  'Identifica a empresa pelo CNPJ/CPF ANTES do login (etapa de identificação da tela de login): '
  'id, nome, prefixo, logo_url, ativo e licenca_bloqueada. Nunca razão social, endereço, '
  'e-mail do responsável nem configs internas.';

-- Avisa a API para enxergar a função nova sem esperar.
notify pgrst, 'reload schema';

-- Conferência (não altera nada): deve devolver 1 linha para um CNPJ cadastrado.
-- select * from public.pub_identificar_empresa_login('11222333000181');
