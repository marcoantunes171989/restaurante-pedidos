-- ════════════════════════════════════════════════════════════
--  234 — Manutenção automática em PROD durante o deploy (RELEASE-AUTO-08).
--
--  Rodar SÓ no PROD. Depende da 172 (tab_sistema_status). Mesmo padrão de
--  confiança da 174/231: o servidor do HML só tem a chave anon do PROD,
--  nunca uma senha de banco — estas duas funções são chamáveis por anon,
--  MAS exigem uma chave de release separada (p_chave, conferida por hash
--  em tab_release_manutencao_chave — uma chave própria, diferente das de
--  174 e 231, menor blast radius se uma vazar).
--
--  O fluxo de publicação (api/releases.js) liga a manutenção logo depois
--  de confirmar que ninguém está usando a produção (checarProducao) e
--  ANTES de aplicar qualquer migration — cobre a janela entre a checagem
--  e o deploy terminar de verdade. Desliga sozinho assim que a release
--  termina (sucesso, falha ou bloqueio). Mensagem e tela já existentes
--  (tab_sistema_status, TelaManutencao.jsx) — isto só aciona o mesmo
--  interruptor que o painel usa manualmente, automaticamente.
--
--  Idempotente.
--
--  Rollback:
--    drop function if exists public.app_release_manutencao_desligar(text);
--    drop function if exists public.app_release_manutencao_ligar(text, text, integer);
--    drop table if exists public.tab_release_manutencao_chave;
-- ════════════════════════════════════════════════════════════

do $pre234$
begin
  if to_regclass('public.tab_sistema_status') is null then
    raise exception 'migration 234: rode antes a 172 (tab_sistema_status ausente)';
  end if;
end;
$pre234$;

create table if not exists public.tab_release_manutencao_chave (
  id smallint primary key default 1,
  chave_hash text not null,
  atualizado_em timestamptz not null default now(),
  constraint tab_release_manutencao_chave_linha_unica check (id = 1),
  constraint tab_release_manutencao_chave_hash_formato check (chave_hash ~ '^[0-9a-f]{64}$')
);

comment on table public.tab_release_manutencao_chave is
  'Linha única: hash SHA-256 da chave que o servidor do HML usa para app_release_manutencao_ligar/desligar. Chave própria, separada da 174 e da 231. Sem acesso para anon/authenticated.';

alter table public.tab_release_manutencao_chave enable row level security;
revoke all on table public.tab_release_manutencao_chave from public, anon, authenticated;

create or replace function public.app_release_manutencao_ligar(p_chave text, p_mensagem text, p_minutos integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
begin
  select chave_hash into v_hash from public.tab_release_manutencao_chave where id = 1;
  if v_hash is null
     or p_chave is null
     or char_length(p_chave) < 32
     or encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') <> v_hash then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.tab_sistema_status
    set em_manutencao = true,
        mensagem = coalesce(nullif(btrim(p_mensagem), ''), mensagem),
        previsao_fim = now() + make_interval(mins => greatest(coalesce(p_minutos, 5), 1)),
        atualizado_em = now(),
        atualizado_por = 'release-auto'
    where id = 1;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.app_release_manutencao_ligar(text, text, integer) from public;
grant execute on function public.app_release_manutencao_ligar(text, text, integer) to anon, authenticated;

create or replace function public.app_release_manutencao_desligar(p_chave text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
begin
  select chave_hash into v_hash from public.tab_release_manutencao_chave where id = 1;
  if v_hash is null
     or p_chave is null
     or char_length(p_chave) < 32
     or encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') <> v_hash then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.tab_sistema_status
    set em_manutencao = false,
        previsao_fim = null,
        atualizado_em = now(),
        atualizado_por = 'release-auto'
    where id = 1;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.app_release_manutencao_desligar(text) from public;
grant execute on function public.app_release_manutencao_desligar(text) to anon, authenticated;
