-- 303_listar_produtos_venda_por_peso_para_caixa.sql
--
-- Bug achado em HML (07/12/2026): o botão "Pesar prato" (Ctrl+B) do caixa não
-- aparecia quando o caixa era operado por um usuário sem perfil admin/gestor/
-- gerente (o usuário "caixa" do dia a dia). Com o Administrador aparecia.
--
-- Causa raiz: o ramo "não-admin" de app_listar_produtos devolve
-- 'operacao' = '{}' (esconde as configurações operacionais do produto). A marca
-- "Vendido por peso" mora justamente em operacao.vendaPorPeso — então, para o
-- caixa, nenhum produto era "por peso": sem botão Pesar prato, e o produto por
-- quilo não pedia a balança na Nova venda/Adicionar item (a migration 302 ainda
-- barra no servidor o lançamento sem pesagem).
--
-- Fix (mesmo raciocínio da 273): o ramo não-admin passa a devolver SÓ a chave
-- vendaPorPeso de `operacao` (o caixa precisa dela para vender); o resto de
-- `operacao` (margem, prioridade, canais…) continua escondido. Os ramos admin
-- e super admin não mudam.
--
-- Como é aplicada: troca cirúrgica da ÚNICA linha `'operacao', '{}'::jsonb,`
-- no corpo ATUAL da função (HML e PROD têm corpos diferentes em outros pontos;
-- os dois têm essa linha exatamente uma vez — conferido em 07/12/2026).
-- Idempotente: se já estiver aplicada, não faz nada. Se a linha não existir
-- exatamente uma vez, para com erro sem mudar nada. Permissões (GRANT) da
-- função são mantidas pelo CREATE OR REPLACE. Sem begin/commit próprios.
--
-- Rollback:
-- do $rb$
-- declare
--   d text := pg_get_functiondef('public.app_listar_produtos()'::regprocedure);
--   certo constant text := $t$'operacao', case when p.operacao ? 'vendaPorPeso' then jsonb_build_object('vendaPorPeso', p.operacao->'vendaPorPeso') else '{}'::jsonb end,$t$;
-- begin
--   if position(certo in d) > 0 then
--     execute replace(d, certo, $t$'operacao', '{}'::jsonb,$t$);
--   end if;
-- end $rb$;

do $mig$
declare
  d text := pg_get_functiondef('public.app_listar_produtos()'::regprocedure);
  antigo constant text := $t$'operacao', '{}'::jsonb,$t$;
  certo  constant text := $t$'operacao', case when p.operacao ? 'vendaPorPeso' then jsonb_build_object('vendaPorPeso', p.operacao->'vendaPorPeso') else '{}'::jsonb end,$t$;
  n int;
begin
  if position(certo in d) > 0 then
    raise notice '303: já aplicada — nada a fazer.';
    return;
  end if;
  n := (length(d) - length(replace(d, antigo, ''))) / length(antigo);
  if n <> 1 then
    raise exception '303: esperava 1 linha "%" em app_listar_produtos, achei %. Nada foi alterado.', antigo, n;
  end if;
  execute replace(d, antigo, certo);
end $mig$;
