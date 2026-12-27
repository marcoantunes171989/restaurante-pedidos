-- Teste da 394 em banco SEM o iFood (sem a 345), em Postgres local descartável (nunca em HML/PROD).
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/caixas-394-sem-ifood.sql   (a partir da raiz do projeto)
\i supabase/tests/estorno-226-integration.sql

create table public.tab_pdvs (id bigint primary key, loja_id bigint, codigo text, padrao boolean default false, ativo boolean default true);
create table public.tab_caixa_politica (loja_id bigint primary key, controla boolean);
alter table public.tab_caixas add column pdv_id bigint, add column aberto_em timestamptz default now();
create or replace function public.tg_pedido_grava_pdv() returns trigger language plpgsql as $$ begin return new; end $$;

-- Duas vezes: tem de aceitar rodar de novo.
\i supabase/migrations/394_varios_caixas_abertos.sql
\i supabase/migrations/394_varios_caixas_abertos.sql

do $t$
begin
  if to_regprocedure('public.app_ifood_baixar(bigint,bigint)') is not null then raise exception 'FALHOU: criou função do iFood'; end if;
  if to_regprocedure('public.app_venda_estornar(bigint,text,bigint)') is null then raise exception 'FALHOU: estorno sem caixa'; end if;
  if position('394 fim' in pg_get_functiondef('public.app_fechar_conta(text[],jsonb,numeric,numeric,boolean,text,text,text,boolean,bigint,boolean)'::regprocedure)) = 0 then
    raise exception 'FALHOU: conta não exige o caixa';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'tg_pedido_pdv_que_recebeu' and not tgisinternal) then raise exception 'FALHOU: gatilho'; end if;
end
$t$;
select '394 sem iFood: tudo certo' as resultado;
