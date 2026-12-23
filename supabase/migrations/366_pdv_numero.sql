-- ════════════════════════════════════════════════════════════
--  366 — Número do PDV no Cadastro de PDV
--
--  Acrescenta tab_pdvs.numero (1 a 9999), além do código e do nome. Não repete na mesma empresa.
--  PDVs já cadastrados recebem 1, 2, 3… na ordem de cadastro. Se o número não vier no cadastro
--  (app antigo ainda aberto), o banco usa o próximo da empresa.
--
--  Aditivo e idempotente. Requer a 360 (tab_pdvs). Rodar ANTES de publicar a tela nova.
--  Rollback no final do arquivo.
-- ════════════════════════════════════════════════════════════

do $$ begin
  if to_regclass('public.tab_pdvs') is null then
    raise exception 'precheck 366: falta a migration 360 (tab_pdvs); nada foi alterado.';
  end if;
end $$;

alter table public.tab_pdvs add column if not exists numero integer;

comment on column public.tab_pdvs.numero is 'Número do PDV na empresa (1 a 9999), informado no Cadastro de PDV.';

-- PDVs já existentes: numera por empresa, depois do maior número que já houver.
update public.tab_pdvs p
   set numero = n.numero
  from (
    select id,
           coalesce((select max(m.numero) from public.tab_pdvs m where m.loja_id = s.loja_id), 0)
           + row_number() over (partition by s.loja_id order by s.id) as numero
      from public.tab_pdvs s
     where s.numero is null
  ) n
 where p.id = n.id;

-- Sem número informado: na inclusão usa o próximo da empresa; na alteração mantém o atual.
create or replace function public.tg_pdv_numero()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.numero is null then
    if tg_op = 'UPDATE' then
      new.numero := old.numero;
    end if;
    if new.numero is null then
      select coalesce(max(p.numero), 0) + 1 into new.numero from public.tab_pdvs p where p.loja_id = new.loja_id;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.tg_pdv_numero() from public, anon, authenticated;

drop trigger if exists tg_pdv_numero on public.tab_pdvs;
create trigger tg_pdv_numero before insert or update on public.tab_pdvs
  for each row execute function public.tg_pdv_numero();

alter table public.tab_pdvs alter column numero set not null;

alter table public.tab_pdvs drop constraint if exists tab_pdvs_numero_faixa;
alter table public.tab_pdvs add constraint tab_pdvs_numero_faixa check (numero between 1 and 9999);

create unique index if not exists tab_pdvs_numero_unico on public.tab_pdvs (loja_id, numero);

-- Conferência
select
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'tab_pdvs' and column_name = 'numero') as coluna_numero,
  to_regclass('public.tab_pdvs_numero_unico') is not null                                          as numero_unico,
  (select count(*) from public.tab_pdvs where numero is null)                                      as pdvs_sem_numero;

-- Rollback:
-- drop trigger if exists tg_pdv_numero on public.tab_pdvs;
-- drop function if exists public.tg_pdv_numero();
-- drop index if exists public.tab_pdvs_numero_unico;
-- alter table public.tab_pdvs drop constraint if exists tab_pdvs_numero_faixa;
-- alter table public.tab_pdvs drop column if exists numero;
