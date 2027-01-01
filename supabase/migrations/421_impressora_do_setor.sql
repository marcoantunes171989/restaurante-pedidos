-- ════════════════════════════════════════════════════════════
--  421 — Impressora do setor (Operação › Setores de Produtos)
--
--  Escopo-release: prod
--
--  Cada setor passa a ter a própria impressora. Ordem usada pelo sistema para cada item do pedido:
--  impressora do produto, depois a do setor e, se nenhum dos dois tiver, a da categoria.
--  Ninguém muda de impressora ao aplicar: a coluna nasce vazia e vale a regra de hoje até alguém escolher.
--
--  Aditivo e idempotente. Aplicar ANTES de publicar a tela. Não altera pedido, produto nem categoria.
--  Rollback no final do arquivo.
-- ════════════════════════════════════════════════════════════

do $$ begin
  if to_regclass('public.tab_setores_cozinha') is null or to_regclass('public.tab_impressoras') is null then
    raise exception 'precheck 421: faltam tab_setores_cozinha ou tab_impressoras; nada foi alterado.';
  end if;
end $$;

-- Impressora excluída: o setor fica sem impressora e volta a valer a da categoria.
alter table public.tab_setores_cozinha
  add column if not exists impressora_id bigint references public.tab_impressoras(id) on delete set null;
comment on column public.tab_setores_cozinha.impressora_id is
  'Impressora do setor (421). Vale quando o produto não tem impressora própria; vazio = a da categoria.';
create index if not exists idx_setores_cozinha_impressora on public.tab_setores_cozinha (impressora_id) where impressora_id is not null;

-- O setor só aceita impressora da própria empresa.
create or replace function public.app_trg_setor_impressora_da_loja()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.impressora_id is not null and not exists (
    select 1 from public.tab_impressoras i where i.id = new.impressora_id and i.loja_id is not distinct from new.loja_id
  ) then
    raise exception 'impressora_de_outra_empresa';
  end if;
  return new;
end;
$$;
revoke all on function public.app_trg_setor_impressora_da_loja() from public, anon, authenticated;
drop trigger if exists trg_setor_impressora_da_loja on public.tab_setores_cozinha;
create trigger trg_setor_impressora_da_loja
  before insert or update of impressora_id, loja_id on public.tab_setores_cozinha
  for each row execute function public.app_trg_setor_impressora_da_loja();

notify pgrst, 'reload schema';

-- Conferência: as duas colunas devem vir true.
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_setores_cozinha' and column_name = 'impressora_id') as coluna,
  exists (select 1 from pg_trigger where tgname = 'trg_setor_impressora_da_loja' and not tgisinternal) as trava;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop trigger if exists trg_setor_impressora_da_loja on public.tab_setores_cozinha;
-- drop function if exists public.app_trg_setor_impressora_da_loja();
-- alter table public.tab_setores_cozinha drop column if exists impressora_id;
