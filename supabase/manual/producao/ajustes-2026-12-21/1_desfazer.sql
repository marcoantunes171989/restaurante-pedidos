-- ════════════════════════════════════════════════════════════════════════
--  SÓ PRODUÇÃO — desfaz o ajuste 1
--  Volta a regra anterior (qualquer usuário da loja lê).
-- ════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '5s';

drop policy if exists whatsapp_config_select on public.tab_whatsapp_config;
create policy whatsapp_config_select on public.tab_whatsapp_config
  for select to authenticated
  using ((select public.app_is_super()) or public.app_pode_gerir_loja(loja_id));

drop policy if exists whatsapp_conversa_select on public.tab_whatsapp_conversa;
create policy whatsapp_conversa_select on public.tab_whatsapp_conversa
  for select to authenticated
  using ((select public.app_is_super()) or public.app_pode_gerir_loja(loja_id));

drop policy if exists whatsapp_mensagem_select on public.tab_whatsapp_mensagem;
create policy whatsapp_mensagem_select on public.tab_whatsapp_mensagem
  for select to authenticated
  using ((select public.app_is_super()) or public.app_pode_gerir_loja(loja_id));

notify pgrst, 'reload schema';
commit;

-- Conferência: 3 linhas, todas com a expressão esperada.
select tablename, qual from pg_policies where schemaname = 'public'
  and policyname in ('whatsapp_config_select', 'whatsapp_conversa_select', 'whatsapp_mensagem_select') order by 1;
