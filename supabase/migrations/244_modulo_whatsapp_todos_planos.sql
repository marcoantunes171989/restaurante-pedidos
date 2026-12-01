-- ════════════════════════════════════════════════════════════
--  244 — Módulo "Atendimento WhatsApp" liberado em todos os planos
--
--  O QUE FAZ:
--    • Cadastra o módulo 'whatsapp' em tab_modulos (tela Operação →
--      Atendimento WhatsApp; slug usado por canAccessModule no front).
--    • Libera o módulo (pode_acessar = true) para TODOS os planos ativos
--      (start, profissional, prime, personalizado) em tab_plano_modulos.
--
--  NÃO altera: outros módulos, preços, assinaturas, ACL ou policies.
--  Idempotente (on conflict).
--
--  Rollback:
--    delete from public.tab_plano_modulos
--     where modulo_id = (select id from public.tab_modulos where slug = 'whatsapp');
--    delete from public.tab_modulos where slug = 'whatsapp';
--
--  Rode primeiro no HOMOLOGAÇÃO; depois, ao promover, no PRODUÇÃO.
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_modulos') is null
     or to_regclass('public.tab_plano_modulos') is null
     or to_regclass('public.tab_planos') is null then
    raise exception 'precheck 244: tab_modulos/tab_plano_modulos/tab_planos não encontradas.';
  end if;
end $$;

insert into public.tab_modulos (nome, slug, descricao, ordem, ativo)
values ('Atendimento WhatsApp', 'whatsapp',
        'Robô, IA, avisos de status e caixa de entrada do WhatsApp da loja',
        coalesce((select max(ordem) from public.tab_modulos), 0) + 1, true)
on conflict (slug) do update
  set nome = excluded.nome, descricao = excluded.descricao, ativo = true;

insert into public.tab_plano_modulos (plano_id, modulo_id, pode_acessar)
select p.id, m.id, true
  from public.tab_planos p
 cross join public.tab_modulos m
 where m.slug = 'whatsapp' and p.ativo is true
on conflict (plano_id, modulo_id) do update set pode_acessar = true;

do $$
declare
  v_faltando integer;
begin
  select count(*) into v_faltando
    from public.tab_planos p
   where p.ativo is true
     and not exists (
       select 1 from public.tab_plano_modulos pm
         join public.tab_modulos m on m.id = pm.modulo_id
        where pm.plano_id = p.id and m.slug = 'whatsapp' and pm.pode_acessar is true);
  if v_faltando > 0 then
    raise exception 'validação 244: % plano(s) ativo(s) sem o módulo whatsapp liberado.', v_faltando;
  end if;
end $$;

notify pgrst, 'reload schema';
