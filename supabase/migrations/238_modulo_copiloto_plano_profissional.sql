-- Migration 238: módulo "Copiloto IA" no catálogo de planos
--
-- Decisão de produto (29/11/2026): o Copiloto IA vale a partir do plano
-- Profissional (Profissional, Prime e Personalizado). No Start fica bloqueado,
-- com o convite de upgrade.
--
-- Antes desta migration o slug `copiloto` não existia em tab_modulos. Como o
-- app usa a lista do banco (tab_plano_modulos) quando ela existe, qualquer
-- empresa COM assinatura via o Copiloto bloqueado, em qualquer plano.
-- Empresas sem assinatura e o super admin não são afetados (acesso total).
--
-- O que faz (idempotente — pode rodar de novo sem efeito):
--   1. cadastra o módulo `copiloto` em tab_modulos (ordem 30);
--   2. libera para os planos profissional, prime e personalizado
--      (personalizado recebe todos os módulos, como no seed da 037).
--   O plano start NÃO recebe o vínculo.
--
-- Rollback:
--   delete from public.tab_plano_modulos
--    where modulo_id = (select id from public.tab_modulos where slug = 'copiloto');
--   delete from public.tab_modulos where slug = 'copiloto';

insert into public.tab_modulos (nome, slug, ordem)
values ('Copiloto IA', 'copiloto', 30)
on conflict (slug) do nothing;

insert into public.tab_plano_modulos (plano_id, modulo_id, pode_acessar)
select p.id, m.id, true
  from public.tab_planos p
  join public.tab_modulos m on m.slug = 'copiloto'
 where p.slug in ('profissional', 'prime', 'personalizado')
on conflict (plano_id, modulo_id) do nothing;
