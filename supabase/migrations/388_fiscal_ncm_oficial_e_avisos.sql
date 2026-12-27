-- ════════════════════════════════════════════════════════════
--  388 — Tabela oficial de NCM (Siscomex) e avisos da central (etapa 7C)
--  Escopo-release: prod
--
--  1) Guarda os NCM vigentes, lidos uma vez por dia da API pública do Siscomex.
--     O caixa confere os itens ANTES de reservar o número da nota: NCM que não
--     existe ou venceu é rejeição certa. Sem a tabela, a emissão segue como antes.
--  2) Aviso de mudança fiscal aprovada, por WhatsApp e e-mail: usa os números do
--     aviso de SEFAZ (349) e vem DESLIGADO (avisar_atualizacoes = false).
--  Depende da 349 e da 386. Aditiva e idempotente. Não altera produto nem regra.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   drop function if exists public.app_fiscal_ncm_gravar(jsonb, text);
--   drop function if exists public.app_fiscal_ncm_conferir(text[]);
--   drop table if exists public.tab_fiscal_ncm_oficial;
--   drop table if exists public.tab_fiscal_aviso_envio;
--   alter table public.tab_sefaz_aviso_config drop column if exists avisar_atualizacoes;
--   alter table public.tab_sefaz_aviso_config drop column if exists emails;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create table if not exists public.tab_fiscal_ncm_oficial (
  codigo    text primary key check (codigo ~ '^[0-9]{8}$'),
  descricao text not null,
  inicio    date,
  fim       date
);
alter table public.tab_fiscal_ncm_oficial enable row level security;
revoke all on table public.tab_fiscal_ncm_oficial from public, anon, authenticated;
grant select on table public.tab_fiscal_ncm_oficial to service_role;

-- Troca a tabela inteira de uma vez. Lista curta demais é leitura incompleta: recusa e mantém a anterior.
create or replace function public.app_fiscal_ncm_gravar(p_itens jsonb, p_erro text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_qtd integer := case when jsonb_typeof(p_itens) = 'array' then jsonb_array_length(p_itens) else 0 end;
begin
  if p_erro is not null or v_qtd < 9000 then
    insert into public.tab_fiscal_publicacao_leitura (fonte, lida_em, erro) values ('ncm-siscomex', now(), left(coalesce(p_erro, 'Tabela de NCM incompleta.'), 200))
    on conflict (fonte) do update set lida_em = now(), erro = excluded.erro;
    return jsonb_build_object('ok', true, 'gravados', 0);
  end if;
  delete from public.tab_fiscal_ncm_oficial t where not exists (select 1 from jsonb_array_elements(p_itens) i where i ->> 'codigo' = t.codigo);
  insert into public.tab_fiscal_ncm_oficial (codigo, descricao, inicio, fim)
  select distinct on (i ->> 'codigo') i ->> 'codigo', left(i ->> 'descricao', 500), nullif(i ->> 'inicio', '')::date, nullif(i ->> 'fim', '')::date
    from jsonb_array_elements(p_itens) i order by i ->> 'codigo', nullif(i ->> 'fim', '')::date desc nulls first
  on conflict (codigo) do update set descricao = excluded.descricao, inicio = excluded.inicio, fim = excluded.fim
   where (tab_fiscal_ncm_oficial.descricao, tab_fiscal_ncm_oficial.inicio, tab_fiscal_ncm_oficial.fim) is distinct from (excluded.descricao, excluded.inicio, excluded.fim);
  insert into public.tab_fiscal_publicacao_leitura (fonte, lida_em, sucesso_em, erro, quantidade) values ('ncm-siscomex', now(), now(), null, v_qtd)
  on conflict (fonte) do update set lida_em = now(), sucesso_em = now(), erro = null, quantidade = excluded.quantidade;
  return jsonb_build_object('ok', true, 'gravados', v_qtd);
end;
$$;

-- Confere os códigos pedidos. Tabela vazia ou parada há mais de 15 dias: conferido = false (não bloqueia ninguém com dado velho).
create or replace function public.app_fiscal_ncm_conferir(p_codigos text[])
returns jsonb language sql stable security definer set search_path = public as $$
  with base as (
    select exists (select 1 from public.tab_fiscal_ncm_oficial) and exists (
      select 1 from public.tab_fiscal_publicacao_leitura l where l.fonte = 'ncm-siscomex' and l.sucesso_em > now() - interval '15 days') as pronta
  ), pedidos as (
    select distinct regexp_replace(coalesce(c, ''), '\D', '', 'g') as codigo from unnest(p_codigos[1:500]) c
  ), hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select jsonb_build_object('ok', true, 'conferido', b.pronta, 'problemas', case when not b.pronta then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('codigo', p.codigo, 'motivo', case when o.codigo is null then 'INEXISTENTE' when o.fim < h.d then 'VENCIDO' else 'FUTURO' end) order by p.codigo)
      from pedidos p cross join hoje h left join public.tab_fiscal_ncm_oficial o on o.codigo = p.codigo
     where p.codigo <> '' and (o.codigo is null or o.fim < h.d or o.inicio > h.d)), '[]'::jsonb) end)
  from base b;
$$;

alter table public.tab_sefaz_aviso_config add column if not exists avisar_atualizacoes boolean not null default false;
alter table public.tab_sefaz_aviso_config add column if not exists emails text[] not null default '{}';

-- Um envio por publicação, loja e canal: duas rotinas que se cruzem nunca mandam a mesma mudança duas vezes.
create table if not exists public.tab_fiscal_aviso_envio (
  id            bigint primary key generated always as identity,
  publicacao_id bigint not null references public.tab_fiscal_publicacao(id) on delete cascade,
  loja_id       bigint not null references public.tab_lojas(id) on delete cascade,
  canal         text not null check (canal in ('whatsapp', 'email')),
  status        text not null default 'pendente' check (status in ('pendente', 'enviado', 'falhou')),
  tentativas    integer not null default 0,
  criado_em     timestamptz not null default now(),
  enviado_em    timestamptz,
  unique (publicacao_id, loja_id, canal)
);
alter table public.tab_fiscal_aviso_envio enable row level security;
revoke all on table public.tab_fiscal_aviso_envio from public, anon, authenticated;
grant select, insert, update on table public.tab_fiscal_aviso_envio to service_role;

revoke all on function public.app_fiscal_ncm_gravar(jsonb, text) from public, anon, authenticated;
revoke all on function public.app_fiscal_ncm_conferir(text[]) from public, anon;
grant execute on function public.app_fiscal_ncm_gravar(jsonb, text) to service_role;
grant execute on function public.app_fiscal_ncm_conferir(text[]) to authenticated, service_role;

notify pgrst, 'reload schema';
