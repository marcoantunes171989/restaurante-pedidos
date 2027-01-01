-- ════════════════════════════════════════════════════════════
--  420 — Copiloto IA: histórico das perguntas
--
--  Escopo-release: prod
--
--  Guarda o que cada usuário perguntou ao Copiloto, para abrir de novo em qualquer aparelho. Fica a pergunta e as
--  datas; a resposta não: a tela calcula de novo com os dados da loja. Cada usuário só vê as próprias conversas, e só
--  na empresa em que perguntou. Limites: 50 perguntas por conversa e as 100 conversas mais recentes.
--
--  Aditivo e idempotente. Requer a 218 (app_pp_quem_chama). Sem ela aplicada, a tela funciona e o histórico dura
--  até fechar a página. Rollback no final do arquivo.
-- ════════════════════════════════════════════════════════════

do $$ begin
  if to_regprocedure('public.app_pp_quem_chama()') is null then
    raise exception 'precheck 420: falta a migration 218 (app_pp_quem_chama); nada foi alterado.';
  end if;
end $$;

create table if not exists public.tab_copiloto_conversas (
  id            uuid primary key,
  loja_id       bigint not null references public.tab_lojas(id) on delete cascade,
  usuario_id    bigint not null references public.tab_usuarios(id) on delete cascade,
  mensagens     jsonb not null default '[]'::jsonb check (jsonb_typeof(mensagens) = 'array'),
  criada_em     timestamptz not null default now(),
  atualizada_em timestamptz not null default now()
);
comment on table public.tab_copiloto_conversas is
  'Histórico do Copiloto IA (420), por usuário e empresa. mensagens: [{"pergunta","periodo","de","ate","em"}].';
create index if not exists idx_copiloto_conversas_usuario on public.tab_copiloto_conversas (loja_id, usuario_id, atualizada_em desc);

-- Só as funções abaixo leem e gravam.
alter table public.tab_copiloto_conversas enable row level security;
revoke all on table public.tab_copiloto_conversas from public, anon, authenticated;

-- As conversas de quem chama, da mais recente para a mais antiga.
create or replace function public.app_copiloto_conversas(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  if not coalesce(v_u.super_admin, false) and v_u.loja_id is distinct from p_loja_id then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'mensagens', c.mensagens, 'atualizada_em', c.atualizada_em) order by c.atualizada_em desc)
      from (select * from public.tab_copiloto_conversas x
             where x.loja_id = p_loja_id and x.usuario_id = v_u.id
             order by x.atualizada_em desc limit 100) c), '[]'::jsonb);
end;
$$;

-- Acrescenta uma pergunta; na primeira, a conversa é criada com o id que a tela gerou.
create or replace function public.app_copiloto_guardar(p_loja_id bigint, p_conversa uuid, p_pergunta text, p_periodo text, p_de date, p_ate date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_texto text := trim(coalesce(p_pergunta, ''));
  v_nova jsonb;
begin
  if not coalesce(v_u.super_admin, false) and v_u.loja_id is distinct from p_loja_id then raise exception 'forbidden'; end if;
  -- Onde existe a trava de manutenção, ela vale aqui também.
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;
  if p_loja_id is null or p_conversa is null or v_texto = '' or length(v_texto) > 300 or p_de is null or p_ate is null or p_de > p_ate
     or p_periodo is null or p_periodo not in ('hoje', 'ontem', '7', '15', '30', 'mes', 'periodo') then
    raise exception 'pergunta_invalida';
  end if;
  v_nova := jsonb_build_array(jsonb_build_object('pergunta', v_texto, 'periodo', p_periodo, 'de', p_de, 'ate', p_ate, 'em', now()));

  insert into public.tab_copiloto_conversas as c (id, loja_id, usuario_id, mensagens)
  values (p_conversa, p_loja_id, v_u.id, v_nova)
  on conflict (id) do update set mensagens = c.mensagens || v_nova, atualizada_em = now()
   where c.loja_id = p_loja_id and c.usuario_id = v_u.id and jsonb_array_length(c.mensagens) < 50;
  if not found then raise exception 'conversa_invalida'; end if;

  delete from public.tab_copiloto_conversas c
   where c.loja_id = p_loja_id and c.usuario_id = v_u.id
     and c.id in (select x.id from public.tab_copiloto_conversas x
                   where x.loja_id = p_loja_id and x.usuario_id = v_u.id
                   order by x.atualizada_em desc offset 100);
end;
$$;

revoke all on function public.app_copiloto_conversas(bigint) from public, anon, authenticated;
revoke all on function public.app_copiloto_guardar(bigint, uuid, text, text, date, date) from public, anon, authenticated;
grant execute on function public.app_copiloto_conversas(bigint) to authenticated;
grant execute on function public.app_copiloto_guardar(bigint, uuid, text, text, date, date) to authenticated;

-- Conferência
select
  to_regclass('public.tab_copiloto_conversas') is not null                                             as tabela,
  to_regprocedure('public.app_copiloto_conversas(bigint)') is not null                                 as leitura,
  to_regprocedure('public.app_copiloto_guardar(bigint, uuid, text, text, date, date)') is not null     as gravacao;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop function if exists public.app_copiloto_guardar(bigint, uuid, text, text, date, date);
-- drop function if exists public.app_copiloto_conversas(bigint);
-- drop table if exists public.tab_copiloto_conversas;
