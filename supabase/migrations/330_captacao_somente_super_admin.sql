-- ════════════════════════════════════════════════════════════
--  330 — Captação ativa: o SERVIDOR passa a exigir super admin
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  POR QUÊ
--    A tela "Captação ativa" só aparece para o super admin, mas as RPCs da 319/321 aceitavam
--    qualquer gestor da loja (app_pp_gestor_da_loja). Captação é prospecção da PLATAFORMA.
--
--  O QUE FAZ
--    Troca a checagem de app_captacao_exigir_gestor, por onde passam TODAS as RPCs app_captacao_*
--    (config_ler, config_salvar, modelo_salvar, importar, resumo, listar, bloquear, marcar,
--    gerar_fila_simulada), de "gestor da loja" para "super admin" (app_is_super).
--    O nome da função continua o mesmo para não recriar as nove RPCs.
--    Não altera tabelas nem dados. O trigger de opt-out do CRM (319) continua igual.
--    A Edge Function pipedrive-sync recebe a mesma regra (publicar junto).
--
--  Depende da 319 e da 097 (app_is_super). Idempotente.
--  Se a 319 for rodada de novo, rode esta outra vez (a 319 recria a checagem antiga).
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- create or replace function public.app_captacao_exigir_gestor(p_loja_id bigint)
-- returns void language plpgsql stable security definer set search_path = public as $$
-- begin
--   if p_loja_id is null or not public.app_pp_gestor_da_loja(p_loja_id) then
--     raise exception 'forbidden' using errcode = '42501';
--   end if;
-- end $$;
-- comment on function public.app_captacao_exigir_gestor(bigint) is null;

do $$
begin
  if to_regprocedure('public.app_captacao_exigir_gestor(bigint)') is null then
    raise exception 'precheck 330: rode a migration 319 antes.';
  end if;
  if to_regprocedure('public.app_is_super()') is null then
    raise exception 'precheck 330: falta app_is_super (migration 097).';
  end if;
end $$;

create or replace function public.app_captacao_exigir_gestor(p_loja_id bigint)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  -- "is not true": resposta nula também recusa.
  if p_loja_id is null or public.app_is_super() is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;
revoke all on function public.app_captacao_exigir_gestor(bigint) from public, anon;
grant execute on function public.app_captacao_exigir_gestor(bigint) to authenticated, service_role;

comment on function public.app_captacao_exigir_gestor(bigint) is
  'Portão das RPCs app_captacao_*: somente super admin (330). O nome é o original da 319.';

notify pgrst, 'reload schema';
