-- ════════════════════════════════════════════════════════════
--  301 — Usuário aceita maiúsculas e minúsculas (como digitado)
--
--  Roda no HOMOLOGAÇÃO e na PRODUÇÃO, depois da 300.
--
--  Pedido (07/12/2026): permitir maiúsculas e minúsculas no cadastro de
--  usuário e nas telas ligadas a ele. A 300 forçava CAIXA ALTA.
--
--  • O gatilho de tab_usuarios passa a guardar o usuário COMO DIGITADO
--    (só tira espaços das pontas). O padrão gerado a partir do e-mail volta
--    a ser minúsculo, como na 298.
--  • A busca do login (pub_login_usuario) e o índice único por empresa já
--    comparam com lower(): "Maria", "MARIA" e "maria" continuam sendo o
--    mesmo usuário — não pode haver dois na mesma loja.
--  • Senha: o servidor grava como digitada (diferencia maiúsculas). O login
--    da 300 continua aceitando quem cadastrou a senha na fase de caixa alta.
--  • Os usuários que já existem NÃO são alterados (continuam como estão até
--    alguém editar o cadastro).
-- ════════════════════════════════════════════════════════════

--  Desfazer: reaplicar a função app_tab_usuarios_usuario_padrao da
--  300_login_caixa_alta_nome_unico.sql.

-- Rollback:
-- select 1;

begin;

do $pre$
begin
  if to_regprocedure('public.app_tab_usuarios_usuario_padrao()') is null then
    raise exception 'precheck 301: falta a migration 298 (gatilho do usuário); nada foi alterado';
  end if;
end;
$pre$;

create or replace function public.app_tab_usuarios_usuario_padrao()
returns trigger
language plpgsql
set search_path = public
as $fn$
declare
  v_base text;
  v_cand text;
  v_n    integer := 1;
begin
  if new.usuario is not null and btrim(new.usuario) <> '' then
    new.usuario := btrim(new.usuario);
    return new;
  end if;
  v_base := nullif(lower(split_part(btrim(coalesce(new.email, '')), '@', 1)), '');
  v_base := coalesce(v_base, 'usuario');
  v_cand := v_base;
  while exists (
    select 1 from public.tab_usuarios u
     where coalesce(u.loja_id, 0) = coalesce(new.loja_id, 0)
       and lower(u.usuario) = lower(v_cand)
       and u.id is distinct from new.id
  ) loop
    v_n := v_n + 1;
    v_cand := v_base || v_n::text;
  end loop;
  new.usuario := v_cand;
  return new;
end;
$fn$;

commit;
