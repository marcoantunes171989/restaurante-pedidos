-- ════════════════════════════════════════════════════════════
--  284 — Sessão canônica: TTL mais folgado (não cair por inatividade
--  com a aba aberta)
--
--  app_canonical_session_ttl_seconds() (migration 161) valia 120s —
--  junto com o heartbeat do cliente pulando a aba em segundo plano
--  ("hidden"), uma aba aberta mas sem foco (ex.: aba do admin ao lado
--  enquanto o operador usa o caixa em outra) vencia sozinha e pedia
--  login de novo, mesmo sem ninguém ter fechado nem deslogado nada.
--
--  O frontend (src/hooks/useUserSessionHeartbeat.js) já não pula mais
--  o pulso com a aba oculta — ele continua a cada 45s mesmo em segundo
--  plano. Esta migration aumenta o TTL (120s → 1800s = 30 min) só como
--  margem de segurança contra o navegador atrasar/agrupar timers de
--  aba em segundo plano — na prática, com o pulso de 45s, a sessão não
--  deve mais vencer com a aba aberta. Fechar a aba continua pedindo
--  login de novo (sessionStorage da aba some sozinho).
--
--  NÃO altera corpo de nenhuma outra função, tabela, RLS ou dado —
--  só o valor de retorno desta função.
--
--  Escopo-release: hml
--  (depende da 161, que é só do HML — no PROD a função não existe e o
--  precheck acima pararia a publicação.)
-- ════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.app_canonical_session_ttl_seconds()') is null then
    raise exception 'precheck 284: app_canonical_session_ttl_seconds() não encontrada — migration 161 ausente?';
  end if;
end
$$;

create or replace function public.app_canonical_session_ttl_seconds()
returns integer
language sql
immutable
set search_path = public
as $$
  select 1800;
$$;

comment on function public.app_canonical_session_ttl_seconds() is
  'TTL vivo canônico em segundos (migration 284: 1800 = 30 min, era 120 na migration 161). '
  'Margem de segurança: o heartbeat do cliente (45s) agora roda mesmo com a aba em segundo '
  'plano, então a sessão não deve vencer com a aba aberta — este valor só cobre atraso de '
  'timer do navegador e aba realmente travada/fechada sem logout explícito.';

do $$
declare
  v_ttl integer;
begin
  select public.app_canonical_session_ttl_seconds() into v_ttl;
  if v_ttl is distinct from 1800 then
    raise exception 'validação 284: TTL deveria ser 1800, veio %.', v_ttl;
  end if;
end
$$;

commit;
