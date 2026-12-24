-- ════════════════════════════════════════════════════════════════════════
--  369 — Convênio: título só muda pelo processo do Convênio
--
--  A tela Contas a Receber deixava baixar, editar e excluir o título de uma
--  venda em convênio direto na tabela, até o de um lote já faturado. Agora o
--  banco recusa mudança e exclusão feitas direto pelo app (papéis anon e
--  authenticated). O processo do Convênio (faturar, dar baixa, mesclar,
--  boleto, nota) continua valendo: são funções SECURITY DEFINER, que rodam
--  como dono do banco e não passam por esta trava.
--
--  Aditiva e idempotente. Requer 258.
--
-- Rollback:
--   drop trigger if exists trg_convenio_titulo_protegido on public.tab_lancamentos;
--   drop function if exists public.app_convenio_titulo_protegido();
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_lancamentos' and column_name = 'empresa_convenio_id') then
    raise exception 'precheck 369: falta a migration 258 (Convênio); nada foi alterado.';
  end if;
end $$;

-- SECURITY INVOKER de propósito: current_user precisa ser o papel de quem pede a mudança.
create or replace function public.app_convenio_titulo_protegido()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'convenio_titulo_protegido: título de convênio só muda pela tela Convênio.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_convenio_titulo_protegido on public.tab_lancamentos;
create trigger trg_convenio_titulo_protegido
  before update or delete on public.tab_lancamentos
  for each row
  when (old.empresa_convenio_id is not null)
  execute function public.app_convenio_titulo_protegido();
