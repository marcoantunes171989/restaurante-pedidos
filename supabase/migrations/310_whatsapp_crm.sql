-- ════════════════════════════════════════════════════════════
--  310 — CRM do WhatsApp (classificação de contatos + funil de novos clientes)
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    1) tab_whatsapp_crm_contato — o que a EQUIPE anota de cada contato (por
--       loja + telefone): etapa manual, etiquetas, observação, próximo
--       contato, "não contatar" e origem do contato. A classificação
--       automática (lead / interessado / primeira compra / recorrente / vip /
--       inativo) é calculada no app a partir de conversa + pedidos.
--    2) app_crm_whatsapp_contatos(loja) — leitura (STABLE, só consulta):
--       junta conversas do WhatsApp + clientes dos pedidos + anotações do CRM
--       numa linha por telefone. Só gestor da loja (app_pp_gestor_da_loja).
--    3) app_crm_chave_telefone(text) — normaliza telefone (DDD + número,
--       sem o 55), a mesma chave nos três lados.
--
--  SEGURANÇA / DESEMPENHO
--    • RLS: navegador só LÊ a própria loja; escrita só pela Edge Function
--      whatsapp-evolution (service_role) — igual às demais tab_whatsapp_*.
--      Nenhuma função desta migration escreve (não entra no write fence).
--    • Pedidos varridos: últimos 24 meses, por loja (índice por loja_id).
--    • Resposta limitada a 3000 contatos por loja, mais recentes primeiro.
--    • Sem envio em massa: o CRM só organiza; mensagem sai uma a uma, pela
--      equipe (a Evolution é API não oficial — risco de bloqueio do número).
--
--  Rollback:
--    drop function if exists public.app_crm_whatsapp_contatos(bigint);
--    drop function if exists public.app_crm_chave_telefone(text);
--    drop table if exists public.tab_whatsapp_crm_contato;
-- ════════════════════════════════════════════════════════════
--  Depende da 239 (tab_whatsapp_*), da 222 (app_pp_gestor_da_loja) e dos
--  campos da 249 (link_aberto_em). Idempotente.
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_whatsapp_conversa') is null then
    raise exception 'precheck 310: rode a migration 239 antes.';
  end if;
  if to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null then
    raise exception 'precheck 310: função app_pp_gestor_da_loja não encontrada (migration 222).';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'tab_whatsapp_conversa' and column_name = 'link_aberto_em') then
    raise exception 'precheck 310: rode a migration 249 antes (link_aberto_em).';
  end if;
end $$;

-- ── 1) chave de telefone ─────────────────────────────────────
create or replace function public.app_crm_chave_telefone(p_tel text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when length(d) in (12, 13) and d like '55%' then substr(d, 3)
    when length(d) in (10, 11) then d
    else null
  end
  from (select regexp_replace(coalesce(p_tel, ''), '\D', '', 'g') as d) x
$$;

revoke all on function public.app_crm_chave_telefone(text) from public, anon;
grant execute on function public.app_crm_chave_telefone(text) to authenticated, service_role;

-- ── 2) anotações da equipe ───────────────────────────────────
create table if not exists public.tab_whatsapp_crm_contato (
  loja_id             bigint      not null references public.tab_lojas(id) on delete cascade,
  telefone            text        not null,  -- chave: DDD + número (sem 55)
  etapa_manual        text        check (etapa_manual is null or etapa_manual in
                        ('novo', 'interessado', 'frio', 'primeira_compra', 'recorrente', 'vip', 'inativo', 'perdido')),
  tags                text[]      not null default '{}',
  observacao          text,
  proximo_contato_em  timestamptz,
  nao_contatar        boolean     not null default false,
  origem_aquisicao    text,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  primary key (loja_id, telefone)
);

comment on table public.tab_whatsapp_crm_contato is
  'CRM do WhatsApp: anotações da equipe por contato (etapa manual, etiquetas, observação, próximo contato, não contatar, origem). A etapa automática é calculada no app.';

alter table public.tab_whatsapp_crm_contato enable row level security;
revoke all on public.tab_whatsapp_crm_contato from public, anon, authenticated;
grant select on public.tab_whatsapp_crm_contato to authenticated;
grant select, insert, update, delete on public.tab_whatsapp_crm_contato to service_role;

drop policy if exists whatsapp_crm_contato_select on public.tab_whatsapp_crm_contato;
create policy whatsapp_crm_contato_select on public.tab_whatsapp_crm_contato
  for select to authenticated
  using (public.app_pp_gestor_da_loja(loja_id));

create index if not exists idx_whatsapp_crm_contato_proximo
  on public.tab_whatsapp_crm_contato (loja_id, proximo_contato_em)
  where proximo_contato_em is not null;

-- ── 3) leitura consolidada ───────────────────────────────────
create or replace function public.app_crm_whatsapp_contatos(p_loja_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_res jsonb;
begin
  if p_loja_id is null or not public.app_pp_gestor_da_loja(p_loja_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with conv as (
    select distinct on (public.app_crm_chave_telefone(c.telefone))
           public.app_crm_chave_telefone(c.telefone) as chave,
           c.id as conversa_id, c.nome, c.nome_preferido, c.ultima_msg_em, c.ultima_direcao,
           c.ultima_previa, c.nao_lidas, c.precisa_equipe, c.link_enviado_em, c.link_aberto_em, c.criado_em
      from public.tab_whatsapp_conversa c
     where c.loja_id = p_loja_id
       and public.app_crm_chave_telefone(c.telefone) is not null
     order by public.app_crm_chave_telefone(c.telefone), c.ultima_msg_em desc
  ),
  ped as (
    select chave,
           count(*) filter (where status not in ('cancelled', 'cancelado'))                    as qtd,
           coalesce(sum(valor) filter (where status not in ('cancelled', 'cancelado')), 0)      as total,
           min(criado_em) filter (where status not in ('cancelled', 'cancelado'))              as primeiro,
           max(criado_em) filter (where status not in ('cancelled', 'cancelado'))              as ultimo,
           (array_agg(cliente order by criado_em desc) filter (where coalesce(cliente, '') <> ''))[1] as nome_pedido
      from (
        select public.app_crm_chave_telefone(p.cliente_telefone) as chave,
               p.status, p.criado_em, p.cliente,
               coalesce(p.taxa_entrega, 0) + coalesce((
                 select sum(
                          case when (i->>'price') ~ '^-?\d+(\.\d+)?$' then (i->>'price')::numeric else 0 end
                        * case when (i->>'quantity') ~ '^\d+(\.\d+)?$' then (i->>'quantity')::numeric else 0 end)
                   from jsonb_array_elements(case when jsonb_typeof(p.itens) = 'array' then p.itens else '[]'::jsonb end) i
               ), 0) as valor
          from public.tab_pedidos p
         where p.loja_id = p_loja_id
           and p.criado_em > now() - interval '24 months'
           and public.app_crm_chave_telefone(p.cliente_telefone) is not null
      ) x
     group by chave
  ),
  crm as (
    select * from public.tab_whatsapp_crm_contato where loja_id = p_loja_id
  ),
  chaves as (
    select chave from conv union select chave from ped union select telefone from crm
  ),
  linhas as (
    select k.chave as telefone,
           cv.conversa_id, cv.nome, cv.nome_preferido, cv.ultima_msg_em, cv.ultima_direcao, cv.ultima_previa,
           coalesce(cv.nao_lidas, 0) as nao_lidas, coalesce(cv.precisa_equipe, false) as precisa_equipe,
           cv.link_enviado_em, cv.link_aberto_em, cv.criado_em as contato_desde,
           coalesce(pd.qtd, 0) as pedidos_qtd, coalesce(pd.total, 0) as pedidos_total,
           pd.primeiro as primeiro_pedido_em, pd.ultimo as ultimo_pedido_em, pd.nome_pedido,
           cr.etapa_manual, coalesce(cr.tags, '{}') as tags, cr.observacao, cr.proximo_contato_em,
           coalesce(cr.nao_contatar, false) as nao_contatar, cr.origem_aquisicao
      from chaves k
      left join conv cv on cv.chave = k.chave
      left join ped  pd on pd.chave = k.chave
      left join crm  cr on cr.telefone = k.chave
     where k.chave is not null
     order by greatest(cv.ultima_msg_em, pd.ultimo) desc nulls last
     limit 3000
  )
  select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) into v_res from linhas l;

  return v_res;
end;
$$;

revoke all on function public.app_crm_whatsapp_contatos(bigint) from public, anon;
grant execute on function public.app_crm_whatsapp_contatos(bigint) to authenticated, service_role;

do $$
begin
  if to_regclass('public.tab_whatsapp_crm_contato') is null then
    raise exception 'validação 310: tabela tab_whatsapp_crm_contato não criada.';
  end if;
  if has_table_privilege('anon', 'public.tab_whatsapp_crm_contato', 'select') then
    raise exception 'validação 310: anon NÃO deveria ler tab_whatsapp_crm_contato.';
  end if;
  if has_table_privilege('authenticated', 'public.tab_whatsapp_crm_contato', 'insert') then
    raise exception 'validação 310: authenticated NÃO deveria escrever em tab_whatsapp_crm_contato.';
  end if;
  if public.app_crm_chave_telefone('+55 (18) 99999-0001') is distinct from '18999990001' then
    raise exception 'validação 310: chave de telefone incorreta.';
  end if;
end $$;

notify pgrst, 'reload schema';
