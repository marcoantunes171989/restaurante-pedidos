-- ════════════════════════════════════════════════════════════
--  246 — WhatsApp: cobrança Pix no atendimento
--
--  Dois modos por loja (tab_whatsapp_config.pix_provedor):
--   • 'chave'  — Pix copia e cola gerado com a chave Pix da loja; a equipe
--                confere o comprovante que o cliente manda.
--   • 'asaas'  — QR Pix por pedido gerado na conta Asaas DA LOJA (o dinheiro
--                cai na conta dela); o Asaas avisa o pagamento por webhook e o
--                cliente recebe a confirmação + comprovante na conversa.
--
--  A chave de API do Asaas fica no Vault (um segredo por loja), nunca em
--  tabela; só a Edge Function whatsapp-evolution (service_role) lê/grava.
--  Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop function if exists public.whatsapp_asaas_chave(bigint);
-- drop function if exists public.whatsapp_asaas_salvar_chave(bigint, text);
-- drop table if exists public.tab_whatsapp_cobranca;
-- alter table public.tab_whatsapp_config drop constraint if exists tab_whatsapp_config_pix_tipo_chk, drop constraint if exists tab_whatsapp_config_pix_provedor_chk, drop constraint if exists tab_whatsapp_config_asaas_ambiente_chk;
-- alter table public.tab_whatsapp_config drop column if exists pix_provedor, drop column if exists pix_tipo, drop column if exists pix_chave, drop column if exists pix_nome, drop column if exists pix_cidade, drop column if exists asaas_ambiente, drop column if exists asaas_chave_pix, drop column if exists asaas_ativo_em;

-- 1) Configuração do Pix por loja ------------------------------------------
alter table public.tab_whatsapp_config
  add column if not exists pix_provedor     text not null default 'chave',
  add column if not exists pix_tipo         text,
  add column if not exists pix_chave        text,
  add column if not exists pix_nome         text,
  add column if not exists pix_cidade       text,
  add column if not exists asaas_ambiente   text,
  add column if not exists asaas_chave_pix  text,
  add column if not exists asaas_ativo_em   timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tab_whatsapp_config_pix_tipo_chk') then
    alter table public.tab_whatsapp_config add constraint tab_whatsapp_config_pix_tipo_chk
      check (pix_tipo is null or pix_tipo in ('cpf', 'cnpj', 'telefone', 'email', 'aleatoria'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tab_whatsapp_config_pix_provedor_chk') then
    alter table public.tab_whatsapp_config add constraint tab_whatsapp_config_pix_provedor_chk
      check (pix_provedor in ('chave', 'asaas'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tab_whatsapp_config_asaas_ambiente_chk') then
    alter table public.tab_whatsapp_config add constraint tab_whatsapp_config_asaas_ambiente_chk
      check (asaas_ambiente is null or asaas_ambiente in ('sandbox', 'producao'));
  end if;
end $$;

comment on column public.tab_whatsapp_config.pix_chave is
  'Chave Pix da loja para o Pix copia e cola no WhatsApp (modo chave). Vazia = não envia Pix.';
comment on column public.tab_whatsapp_config.asaas_chave_pix is
  'Chave Pix cadastrada na conta Asaas da loja (recebe os QR Codes de cada pedido).';

-- 2) Cobranças Pix enviadas pela conversa ----------------------------------
create table if not exists public.tab_whatsapp_cobranca (
  id              bigserial primary key,
  loja_id         bigint not null references public.tab_lojas(id) on delete cascade,
  pedido_id       text   not null,
  conversa_id     bigint references public.tab_whatsapp_conversa(id) on delete set null,
  provedor        text   not null default 'asaas' check (provedor in ('asaas', 'chave')),
  qr_id           text,
  pagamento_id    text,
  valor           numeric(12,2) not null check (valor > 0),
  valor_pago      numeric(12,2),
  status          text   not null default 'pendente' check (status in ('pendente', 'pago', 'expirado', 'cancelado', 'divergente')),
  copia_cola      text,
  comprovante_url text,
  criado_em       timestamptz not null default now(),
  pago_em         timestamptz
);
create unique index if not exists tab_whatsapp_cobranca_qr_uk        on public.tab_whatsapp_cobranca (qr_id) where qr_id is not null;
create unique index if not exists tab_whatsapp_cobranca_pagamento_uk on public.tab_whatsapp_cobranca (pagamento_id) where pagamento_id is not null;
create index if not exists tab_whatsapp_cobranca_pedido_idx          on public.tab_whatsapp_cobranca (loja_id, pedido_id);

alter table public.tab_whatsapp_cobranca enable row level security;
revoke all on table public.tab_whatsapp_cobranca from anon, authenticated;
grant select on table public.tab_whatsapp_cobranca to authenticated;
drop policy if exists whatsapp_cobranca_select on public.tab_whatsapp_cobranca;
create policy whatsapp_cobranca_select on public.tab_whatsapp_cobranca
  for select to authenticated using (public.app_pp_gestor_da_loja(loja_id));

-- 3) Chave de API do Asaas por loja, no Vault (só service_role) ------------
create or replace function public.whatsapp_asaas_salvar_chave(p_loja_id bigint, p_chave text)
returns void
language plpgsql
security definer
set search_path = public, vault
as $$
declare
  v_nome text := 'asaas_api_key_loja_' || p_loja_id;
  v_id   uuid;
begin
  if p_loja_id is null then raise exception 'loja obrigatória'; end if;
  select id into v_id from vault.secrets where name = v_nome;
  if coalesce(trim(p_chave), '') = '' then
    if v_id is not null then delete from vault.secrets where id = v_id; end if;
    return;
  end if;
  if v_id is null then
    perform vault.create_secret(trim(p_chave), v_nome, 'Chave de API do Asaas da loja ' || p_loja_id || ' (Pix pelo WhatsApp)');
  else
    perform vault.update_secret(v_id, trim(p_chave));
  end if;
end;
$$;
revoke all on function public.whatsapp_asaas_salvar_chave(bigint, text) from public, anon, authenticated;
grant execute on function public.whatsapp_asaas_salvar_chave(bigint, text) to service_role;

create or replace function public.whatsapp_asaas_chave(p_loja_id bigint)
returns text
language sql
stable
security definer
set search_path = public, vault
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'asaas_api_key_loja_' || p_loja_id;
$$;
revoke all on function public.whatsapp_asaas_chave(bigint) from public, anon, authenticated;
grant execute on function public.whatsapp_asaas_chave(bigint) to service_role;
