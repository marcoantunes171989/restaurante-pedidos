-- ════════════════════════════════════════════════════════════
--  312 — CRM PASSIVO do WhatsApp (controle do atendimento interno)
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  CRM ATIVO  = a loja procura o cliente (captação, reativação)  → 310/311.
--  CRM PASSIVO = o cliente procura a loja: aqui a loja controla a QUALIDADE do
--  atendimento — fila, tempo de resposta, status, responsável, motivo,
--  quanto o robô resolve e quanto vai para a equipe.
--
--  O QUE FAZ
--    1) tab_whatsapp_conversa: status do atendimento (aberta, em_atendimento,
--       resolvida), responsável, motivo do contato e data de resolução.
--    2) tab_whatsapp_config: SLA de resposta (minutos) — meta da loja.
--    3) app_crm_passivo_conversas(loja, desde, ate) — leitura (STABLE, só consulta):
--       uma linha por conversa com movimento no período, já com contagem de
--       mensagens e horários da 1ª entrada/1ª resposta (robô/IA e equipe).
--       Só gestor da loja (app_pp_gestor_da_loja). Período máximo 92 dias,
--       até 2000 conversas, índice (conversa_id, criado_em) da 243.
--
--  SEGURANÇA: não muda ACL/policies das tabelas (navegador só LÊ a própria loja
--  pela RLS da 239; toda escrita é da Edge Function whatsapp-evolution).
--  Nenhuma função desta migration escreve em tabela (não entra no write fence).
--  Sem backfill: conversas antigas ficam "aberta"; a tela só trata como pendente
--  quem tem a ÚLTIMA mensagem do cliente sem resposta.
--
--  Rollback:
--    drop function if exists public.app_crm_passivo_conversas(bigint, timestamptz, timestamptz);
--    alter table public.tab_whatsapp_conversa drop column if exists status_atendimento, drop column if exists responsavel_nome,
--      drop column if exists responsavel_em, drop column if exists motivo, drop column if exists resolvida_em;
--    alter table public.tab_whatsapp_config drop column if exists sla_resposta_min;
-- ════════════════════════════════════════════════════════════
--  Depende da 239/243 e da 222. Idempotente.
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_whatsapp_conversa') is null or to_regclass('public.tab_whatsapp_mensagem') is null then
    raise exception 'precheck 312: rode a migration 239 antes.';
  end if;
  if to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null then
    raise exception 'precheck 312: função app_pp_gestor_da_loja não encontrada (migration 222).';
  end if;
end $$;

alter table public.tab_whatsapp_conversa
  add column if not exists status_atendimento text not null default 'aberta',
  add column if not exists responsavel_nome   text,
  add column if not exists responsavel_em     timestamptz,
  add column if not exists motivo             text,
  add column if not exists resolvida_em       timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.tab_whatsapp_conversa'::regclass
                  and conname = 'tab_whatsapp_conversa_status_atendimento_check') then
    alter table public.tab_whatsapp_conversa
      add constraint tab_whatsapp_conversa_status_atendimento_check
      check (status_atendimento in ('aberta', 'em_atendimento', 'resolvida'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.tab_whatsapp_conversa'::regclass
                  and conname = 'tab_whatsapp_conversa_motivo_check') then
    alter table public.tab_whatsapp_conversa
      add constraint tab_whatsapp_conversa_motivo_check
      check (motivo is null or motivo in ('duvida', 'pedido', 'status_pedido', 'reclamacao', 'elogio', 'pagamento', 'outro'));
  end if;
end $$;

alter table public.tab_whatsapp_config
  add column if not exists sla_resposta_min integer not null default 10;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.tab_whatsapp_config'::regclass
                  and conname = 'tab_whatsapp_config_sla_resposta_check') then
    alter table public.tab_whatsapp_config
      add constraint tab_whatsapp_config_sla_resposta_check check (sla_resposta_min between 1 and 240);
  end if;
end $$;

create index if not exists idx_whatsapp_conversa_status
  on public.tab_whatsapp_conversa (loja_id, status_atendimento, ultima_msg_em desc);

-- ── leitura consolidada do período ───────────────────────────
create or replace function public.app_crm_passivo_conversas(p_loja_id bigint, p_desde timestamptz default null, p_ate timestamptz default null)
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

  select coalesce(jsonb_agg(to_jsonb(x) order by x.ultima_msg_em desc), '[]'::jsonb) into v_res
    from (
      select c.id as conversa_id, c.telefone, c.nome, c.nome_preferido,
             c.status_atendimento, c.responsavel_nome, c.motivo, c.resolvida_em,
             c.precisa_equipe, c.humano_ate, c.nao_lidas, c.ultima_msg_em, c.ultima_direcao, c.ultima_previa, c.criado_em,
             m.entradas, m.saidas_robo, m.saidas_atendente, m.primeira_entrada_em,
             r.primeira_resposta_em, r.primeira_resposta_humana_em
        from public.tab_whatsapp_conversa c
        cross join lateral (
          select count(*) filter (where mm.direcao = 'entrada')                                   as entradas,
                 count(*) filter (where mm.direcao = 'saida' and mm.origem in ('robo', 'ia'))     as saidas_robo,
                 count(*) filter (where mm.direcao = 'saida' and mm.origem = 'atendente')         as saidas_atendente,
                 min(mm.criado_em) filter (where mm.direcao = 'entrada')                           as primeira_entrada_em
            from public.tab_whatsapp_mensagem mm
           where mm.conversa_id = c.id and mm.criado_em >= v_desde and mm.criado_em <= v_ate
        ) m
        cross join lateral (
          select min(mm.criado_em) filter (where mm.origem in ('robo', 'ia', 'atendente')) as primeira_resposta_em,
                 min(mm.criado_em) filter (where mm.origem = 'atendente')                   as primeira_resposta_humana_em
            from public.tab_whatsapp_mensagem mm
           where mm.conversa_id = c.id and mm.direcao = 'saida'
             and m.primeira_entrada_em is not null
             and mm.criado_em > m.primeira_entrada_em and mm.criado_em <= v_ate
        ) r
       where c.loja_id = p_loja_id and m.entradas > 0
       order by c.ultima_msg_em desc
       limit 2000
    ) x;

  return v_res;
end;
$$;

revoke all on function public.app_crm_passivo_conversas(bigint, timestamptz, timestamptz) from public, anon;
grant execute on function public.app_crm_passivo_conversas(bigint, timestamptz, timestamptz) to authenticated, service_role;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                  and table_name = 'tab_whatsapp_conversa' and column_name = 'status_atendimento') then
    raise exception 'validação 312: coluna status_atendimento não criada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                  and table_name = 'tab_whatsapp_config' and column_name = 'sla_resposta_min') then
    raise exception 'validação 312: coluna sla_resposta_min não criada.';
  end if;
  if has_function_privilege('anon', 'public.app_crm_passivo_conversas(bigint, timestamptz, timestamptz)', 'execute') then
    raise exception 'validação 312: anon NÃO deveria executar app_crm_passivo_conversas.';
  end if;
end $$;

notify pgrst, 'reload schema';
