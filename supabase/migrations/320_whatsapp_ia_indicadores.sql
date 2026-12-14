-- ════════════════════════════════════════════════════════════
--  320 — WhatsApp: indicadores do ATENDENTE VIRTUAL (IA)
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    app_whatsapp_ia_indicadores(loja, desde, ate) — SÓ LEITURA (STABLE), só gestor da loja.
--    Devolve, para o período (máx. 92 dias):
--      conversas            conversas com mensagem do cliente no período
--      com_ia               conversas em que a IA respondeu
--      ia_sozinha           conversas em que a IA respondeu e a equipe NÃO precisou entrar
--      encaminhadas         conversas em que a equipe entrou (atendente respondeu ou foi chamada)
--      pedidos_pela_ia      pedidos (não cancelados) registrados pelo robô/IA na conversa
--      mediana_resposta_ia_seg   mediana do tempo até a 1ª resposta da IA
--      mensagens_ia         respostas enviadas pela IA
--
--  Nenhuma função escreve em tabela (não entra no write fence). Não muda ACL/RLS.
--  Depende da 239 e da 222 (app_pp_gestor_da_loja). Idempotente.
--
--  Rollback:  drop function if exists public.app_whatsapp_ia_indicadores(bigint, timestamptz, timestamptz);
-- ════════════════════════════════════════════════════════════

do $$
begin
  if to_regclass('public.tab_whatsapp_mensagem') is null or to_regclass('public.tab_whatsapp_conversa') is null then
    raise exception 'precheck 320: rode a migration 239 antes.';
  end if;
  if to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null then
    raise exception 'precheck 320: falta app_pp_gestor_da_loja (migration 222).';
  end if;
end $$;

create or replace function public.app_whatsapp_ia_indicadores(p_loja_id bigint, p_desde timestamptz default null, p_ate timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ate   timestamptz := coalesce(p_ate, now());
  v_desde timestamptz := coalesce(p_desde, coalesce(p_ate, now()) - interval '7 days');
  v_res   jsonb;
begin
  if p_loja_id is null or not public.app_pp_gestor_da_loja(p_loja_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_ate - v_desde > interval '92 days' then v_desde := v_ate - interval '92 days'; end if;

  with msg as (
    select m.conversa_id, m.direcao, m.origem, m.criado_em, m.pedido_id
      from public.tab_whatsapp_mensagem m
     where m.loja_id = p_loja_id and m.criado_em >= v_desde and m.criado_em <= v_ate and m.conversa_id is not null
  ),
  conv as (
    select conversa_id,
           min(criado_em) filter (where direcao = 'entrada')                           as primeira_entrada,
           bool_or(direcao = 'saida' and origem = 'ia')                                  as teve_ia,
           bool_or(direcao = 'saida' and origem = 'atendente')                           as teve_atendente,
           count(*) filter (where direcao = 'saida' and origem = 'ia')                   as msgs_ia
      from msg group by conversa_id
    having bool_or(direcao = 'entrada')
  ),
  resp as (
    select c.conversa_id, extract(epoch from (min(m.criado_em) - c.primeira_entrada)) as seg
      from conv c
      join msg m on m.conversa_id = c.conversa_id and m.direcao = 'saida' and m.origem = 'ia' and m.criado_em > c.primeira_entrada
     group by c.conversa_id, c.primeira_entrada
  ),
  precisou as (
    select c.conversa_id,
           (c.teve_atendente or coalesce(v.precisa_equipe, false)) as equipe
      from conv c join public.tab_whatsapp_conversa v on v.id = c.conversa_id
  ),
  pedidos as (
    select distinct m.pedido_id
      from msg m
     where m.direcao = 'saida' and m.origem in ('ia', 'robo') and m.pedido_id is not null
       and not exists (select 1 from public.tab_pedidos p where p.id::text = m.pedido_id and p.status in ('cancelled', 'cancelado'))
  )
  select jsonb_build_object(
    'conversas', (select count(*) from conv),
    'com_ia', (select count(*) from conv where teve_ia),
    'ia_sozinha', (select count(*) from conv c join precisou p using (conversa_id) where c.teve_ia and not p.equipe),
    'encaminhadas', (select count(*) from precisou where equipe),
    'pedidos_pela_ia', (select count(*) from pedidos),
    'mensagens_ia', (select coalesce(sum(msgs_ia), 0) from conv),
    'mediana_resposta_ia_seg', (select percentile_cont(0.5) within group (order by seg) from resp)
  ) into v_res;

  return v_res;
end;
$$;

revoke all on function public.app_whatsapp_ia_indicadores(bigint, timestamptz, timestamptz) from public, anon;
grant execute on function public.app_whatsapp_ia_indicadores(bigint, timestamptz, timestamptz) to authenticated, service_role;

do $$
begin
  if to_regprocedure('public.app_whatsapp_ia_indicadores(bigint, timestamptz, timestamptz)') is null then
    raise exception 'validação 320: função não criada.';
  end if;
end $$;

notify pgrst, 'reload schema';
