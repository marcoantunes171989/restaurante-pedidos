-- ════════════════════════════════════════════════════════════════════════
--  SÓ PRODUÇÃO — WhatsApp: só o gestor lê configuração, conversas e mensagens
--  Mesma regra da migration 239 e do homologação. Não altera dados. Pode rodar de novo.
--  Desfazer: 1_desfazer.sql
-- ════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '5s';

do $pre$
begin
  if to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null
     or not has_function_privilege('authenticated', 'public.app_pp_gestor_da_loja(bigint)', 'execute') then
    raise exception 'Falta app_pp_gestor_da_loja (migration 222) ou a permissão dela. Nada foi alterado.';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and cmd = 'SELECT'
       and policyname in ('whatsapp_config_select', 'whatsapp_conversa_select', 'whatsapp_mensagem_select')
       and (qual like '%app_pode_gerir_loja%' or qual like '%app_pp_gestor_da_loja%')) <> 3 then
    raise exception 'As regras de leitura do WhatsApp mudaram desde a conferência. Nada foi alterado.';
  end if;
end $pre$;

drop policy if exists whatsapp_config_select on public.tab_whatsapp_config;
create policy whatsapp_config_select on public.tab_whatsapp_config
  for select to authenticated
  using (public.app_pp_gestor_da_loja(loja_id));

drop policy if exists whatsapp_conversa_select on public.tab_whatsapp_conversa;
create policy whatsapp_conversa_select on public.tab_whatsapp_conversa
  for select to authenticated
  using (public.app_pp_gestor_da_loja(loja_id));

drop policy if exists whatsapp_mensagem_select on public.tab_whatsapp_mensagem;
create policy whatsapp_mensagem_select on public.tab_whatsapp_mensagem
  for select to authenticated
  using (public.app_pp_gestor_da_loja(loja_id));

notify pgrst, 'reload schema';
commit;

-- Conferência: 3 linhas, todas com a expressão esperada.
select tablename, qual from pg_policies where schemaname = 'public'
  and policyname in ('whatsapp_config_select', 'whatsapp_conversa_select', 'whatsapp_mensagem_select') order by 1;
