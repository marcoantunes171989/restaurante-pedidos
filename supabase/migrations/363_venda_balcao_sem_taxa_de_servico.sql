-- 363: venda balcão não paga taxa de serviço (mesma regra de src/lib/taxaServico.js).
-- Troca, em toda função do banco que calcula a taxa, o filtro "só retirada/entrega ficam de fora"
-- por "retirada, entrega e balcão ficam de fora". O restante de cada função não muda.
-- Vendas já pagas não são recalculadas (o valor cobrado está gravado em tab_pagamentos.composicao).
-- Requer 291 e 324. Pode rodar mais de uma vez.

do $mig$
declare
  antigo constant text := $t$'^\s*Externo · (Retirada|Entrega)\y'$t$;
  novo   constant text := $t$'^\s*(Externo · (Retirada|Entrega)\y|Balc[aã]o\s*$)'$t$;
  f record;
begin
  for f in
    select p.oid from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and position(antigo in p.prosrc) > 0
  loop
    execute replace(pg_get_functiondef(f.oid), antigo, novo);
  end loop;

  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and position(antigo in p.prosrc) > 0)
     or not exists (select 1 from pg_proc p where p.proname = 'app_fechar_conta' and position(novo in p.prosrc) > 0) then
    raise exception '363: a regra da taxa não foi trocada';
  end if;
end
$mig$;

notify pgrst, 'reload schema';

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- do $rb$
-- declare
--   antigo constant text := $t$'^\s*Externo · (Retirada|Entrega)\y'$t$;
--   novo   constant text := $t$'^\s*(Externo · (Retirada|Entrega)\y|Balc[aã]o\s*$)'$t$;
--   f record;
-- begin
--   for f in select p.oid from pg_proc p
--             where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and position(novo in p.prosrc) > 0
--   loop
--     execute replace(pg_get_functiondef(f.oid), novo, antigo);
--   end loop;
-- end
-- $rb$;
-- notify pgrst, 'reload schema';

-- Conferência (não altera nada): lista as funções que já usam a regra nova.
select p.proname
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and position('Balc[aã]o\s*$' in p.prosrc) > 0
 order by 1;
