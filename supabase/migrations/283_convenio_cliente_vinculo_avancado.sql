-- ════════════════════════════════════════════════════════════════════════
--  283 — Convênio: vínculo de cliente mais completo (tela "Financeiro ›
--  Convênios › Clientes vinculados" redesenhada)
--
--  Novos campos em tab_clientes, pedidos pelo mockup da tela de vínculo:
--    matricula_convenio        — identificador da empresa pro cliente (ex.: RS-0045)
--    limite_ciclo_convenio     — teto individual deste cliente; null = usa o
--                                limite_cliente_padrao da empresa (282)
--    validade_vinculo_convenio — data até quando o vínculo vale; null = sem validade
--    pin_convenio_hash         — hash bcrypt (pgcrypto) do PIN de compra no PDV;
--                                MESMA técnica das 272/276 — NUNCA devolvido nem
--                                comparado fora do banco, só via app_convenio_
--                                cliente_definir_pin (abaixo).
--    setor_convenio            — setor/centro de custo, texto livre
--    autorizou_desconto_folha  — cliente assinou o termo de desconto em folha
--    pode_comprar_dependentes  — pode comprar em nome de dependentes vinculados
--                                (tab_clientes_vinculos, migration 265)
--    bloqueado_convenio        — bloqueio INDIVIDUAL do cliente (diferente do
--                                bloqueio da empresa inteira, 259/282); histórico
--                                e títulos continuam visíveis, só novas compras
--                                em convênio param.
--    motivo_bloqueio_convenio  — texto livre (ex.: "desligado")
--
--  Tudo aditivo e idempotente. Requer a 265 (empresa_convenio_id/documento em
--  tab_clientes) e a pgcrypto (112/113, mesma extensão já usada pela 272/276).
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_clientes') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_clientes' and column_name = 'empresa_convenio_id')
     or (to_regprocedure('extensions.crypt(text,text)') is null and to_regprocedure('public.crypt(text,text)') is null) then
    raise exception 'precheck 283: falta a migration 265 (tab_clientes.empresa_convenio_id) ou a extensão pgcrypto (112/113); nada foi alterado.';
  end if;
end $$;

alter table public.tab_clientes
  add column if not exists matricula_convenio        text,
  add column if not exists limite_ciclo_convenio      numeric,
  add column if not exists validade_vinculo_convenio  date,
  add column if not exists pin_convenio_hash          text,
  add column if not exists setor_convenio             text,
  add column if not exists autorizou_desconto_folha   boolean not null default false,
  add column if not exists pode_comprar_dependentes   boolean not null default false,
  add column if not exists bloqueado_convenio          boolean not null default false,
  add column if not exists motivo_bloqueio_convenio    text;

comment on column public.tab_clientes.pin_convenio_hash is
  'Hash bcrypt (pgcrypto) do PIN de compra no PDV deste cliente conveniado. NUNCA devolver nem comparar fora do banco — só via app_convenio_cliente_definir_pin.';

-- ── Define/troca o PIN de compra (hash — mesma técnica da 272/276) ─────
create or replace function public.app_convenio_cliente_definir_pin(p_cliente_id bigint, p_pin text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_cliente_id is null or not exists (select 1 from public.tab_clientes c where c.id = p_cliente_id and c.empresa_convenio_id is not null) then
    raise exception 'cliente_sem_vinculo_convenio';
  end if;
  if p_pin is null or trim(p_pin) = '' then
    return; -- nada informado: mantém o PIN atual (mesma regra de "opcional a cada chamada" da 276)
  end if;
  if p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'pin_invalido';
  end if;
  update public.tab_clientes set pin_convenio_hash = crypt(p_pin, gen_salt('bf', 10)) where id = p_cliente_id;
end;
$$;
revoke all on function public.app_convenio_cliente_definir_pin(bigint, text) from public, anon;
grant execute on function public.app_convenio_cliente_definir_pin(bigint, text) to authenticated;
comment on function public.app_convenio_cliente_definir_pin(bigint, text) is
  'Define/troca o PIN de compra no PDV de um cliente conveniado (hash bcrypt). Chamar com p_pin nulo/vazio não altera o PIN atual.';

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_clientes' and column_name = 'pin_convenio_hash') as tem_coluna_pin_hash,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_clientes' and column_name = 'bloqueado_convenio') as tem_bloqueio_individual,
  has_function_privilege('authenticated', 'public.app_convenio_cliente_definir_pin(bigint, text)', 'execute') as navegador_pode_definir_pin;

-- Rollback:
-- drop function if exists public.app_convenio_cliente_definir_pin(bigint, text);
-- alter table public.tab_clientes
--   drop column if exists motivo_bloqueio_convenio,
--   drop column if exists bloqueado_convenio,
--   drop column if exists pode_comprar_dependentes,
--   drop column if exists autorizou_desconto_folha,
--   drop column if exists setor_convenio,
--   drop column if exists pin_convenio_hash,
--   drop column if exists validade_vinculo_convenio,
--   drop column if exists limite_ciclo_convenio,
--   drop column if exists matricula_convenio;
