-- 359 — Hora do fechamento do caixa vem do SERVIDOR, não do relógio do computador.
-- O front gravava fechado_em com new Date() do navegador; num computador com o relógio
-- atrasado/adiantado a hora ficava errada (e podia sair antes da abertura). aberto_em já usa now().
-- Este gatilho carimba fechado_em (e tesouraria_conferido_em) com now() do banco na transição.
-- Idempotente; não altera dados já gravados.

create or replace function public.tab_caixas_carimbar_hora_servidor()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'fechado' and old.status is distinct from 'fechado' then
    new.fechado_em := now();
  end if;
  if new.tesouraria_status = 'conferido' and old.tesouraria_status is distinct from 'conferido' then
    new.tesouraria_conferido_em := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tab_caixas_carimbar_hora_servidor on public.tab_caixas;
create trigger trg_tab_caixas_carimbar_hora_servidor
  before update on public.tab_caixas
  for each row execute function public.tab_caixas_carimbar_hora_servidor();

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop trigger if exists trg_tab_caixas_carimbar_hora_servidor on public.tab_caixas;
-- drop function if exists public.tab_caixas_carimbar_hora_servidor();
