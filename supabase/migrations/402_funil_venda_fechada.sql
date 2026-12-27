-- ════════════════════════════════════════════════════════════
--  402 — Funil de vendas: venda fechada, motivo da perda e resultado da apresentação
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • Situação nova "convertido" (Venda fechada), com valor e data.
--    • "Sem interesse" passa a guardar o motivo da perda.
--    • Apresentação marcada pode ser encerrada: realizada, faltou ou cancelada.
--    • arquivado_em tira o cartão do quadro sem apagar nada; se a conversa andar,
--      ele volta sozinho.
--    • O cartão do CRM (331) acompanha: ganha, perdida com motivo, ou reaberta.
--    • NADA é enviado ao cliente e nenhum dado existente é alterado.
--
--  Depende de 334, 337, 340, 372 e 376. Idempotente.
--  Ordem: publicar a função whatsapp-evolution, aplicar esta, publicar o site.
--
--  Rollback: rodar de novo app_agente_lead_trigger da 340, app_agente_painel da 334
--  e app_funil_adicionar da 372;
--    drop trigger if exists trg_agente_lead_desarquivar on public.tab_agente_lead;
--    drop function if exists public.app_agente_lead_desarquivar();
--    drop function if exists public.app_funil_fechar(bigint, bigint, numeric);
--    drop function if exists public.app_funil_perder(bigint, bigint, text);
--    drop function if exists public.app_funil_apresentacao(bigint, bigint, text);
--  (as colunas e a situação nova podem ficar).
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regprocedure('public.app_funil_mover(bigint, bigint, text)') is null
     or to_regprocedure('public.app_funil_lote_diario(timestamptz)') is null then
    raise exception 'precheck 402: rode as migrations 372 e 376 antes.';
  end if;
end $$;

-- ── 1) colunas e situação nova ───────────────────────────────
alter table public.tab_agente_lead add column if not exists valor_fechado numeric(12,2);
alter table public.tab_agente_lead add column if not exists fechado_em timestamptz;
alter table public.tab_agente_lead add column if not exists motivo_perda text;
alter table public.tab_agente_lead add column if not exists arquivado_em timestamptz;

alter table public.tab_agente_lead drop constraint if exists tab_agente_lead_estado_check;
alter table public.tab_agente_lead add constraint tab_agente_lead_estado_check check (estado in
  ('para_contatar', 'contatado', 'a_contatar', 'apresentado', 'nome', 'cidade', 'segmento', 'mesas', 'canais', 'sistema',
   'horario', 'agendado', 'humano', 'realizado', 'proposta', 'convertido', 'encerrado', 'parado'));

-- ── 2) o cartão do CRM acompanha (versão da 340 + os trechos marcados 402) ──
create or replace function public.app_agente_lead_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_etapa_nome text;
  v_funil      bigint;
  v_etapa      bigint;
  v_ordem      int;
  v_motivo     bigint;
  v_op         public.tab_crm_oportunidade%rowtype;
  v_desmarcou  boolean := false;
  v_perda      text;
  v_titulo     text := left(coalesce(nullif(new.estabelecimento, ''), nullif(new.nome, ''), 'Contato ' || new.telefone), 120);
  v_obs        text := left(concat_ws(E'\n', 'Segmento: ' || nullif(new.segmento, ''), 'Cidade: ' || nullif(new.cidade, ''),
                                     'Mesas: ' || new.mesas::text, 'Pedidos por link: ' || nullif(new.canais, ''),
                                     'Controla hoje: ' || nullif(new.sistema_atual, ''),
                                     case when new.origem = 'captacao' then 'Origem: base pública de CNPJ' end,
                                     'Falta: ' || nullif(new.motivo_equipe, '')), 2000);
begin
  v_etapa_nome := case
    when new.estado in ('a_contatar', 'apresentado') then 'Novo contato'
    when new.estado in ('nome', 'cidade', 'segmento', 'mesas', 'canais', 'sistema') then 'Qualificando'
    when new.estado = 'horario'   then 'Escolhendo horário'
    when new.estado = 'agendado'  then 'Apresentação marcada'
    when new.estado = 'realizado' then 'Apresentação feita'
    when new.estado = 'proposta'  then 'Proposta'
  end;
  perform pg_advisory_xact_lock(hashtext('agente_funil'), new.loja_id::int);
  select id into v_funil from public.tab_crm_funil where loja_id = new.loja_id and nome = 'Agente de vendas' order by id limit 1;
  if v_funil is null then
    insert into public.tab_crm_funil (loja_id, nome) values (new.loja_id, 'Agente de vendas') returning id into v_funil;
    insert into public.tab_crm_etapa (loja_id, funil_id, nome, cor, probabilidade, dias_alerta, ordem) values
      (new.loja_id, v_funil, 'Novo contato',          '#012E46', 10, 1, 1),
      (new.loja_id, v_funil, 'Qualificando',          '#3B5B7A', 25, 2, 2),
      (new.loja_id, v_funil, 'Escolhendo horário',    '#F38525', 45, 2, 3),
      (new.loja_id, v_funil, 'Apresentação marcada',  '#7A3B69', 65, 0, 4),
      (new.loja_id, v_funil, 'Apresentação feita',    '#5E8C31', 75, 3, 5),
      (new.loja_id, v_funil, 'Proposta',              '#3F6420', 85, 5, 6);
  end if;
  select id, ordem into v_etapa, v_ordem from public.tab_crm_etapa
   where funil_id = v_funil and loja_id = new.loja_id and nome = v_etapa_nome order by ordem limit 1;

  if new.oportunidade_id is not null then
    select * into v_op from public.tab_crm_oportunidade where id = new.oportunidade_id and loja_id = new.loja_id;
  end if;

  -- 402: a venda foi reaberta: o cartão do CRM volta a ficar em aberto.
  if v_op.status = 'ganha' and new.estado <> 'convertido' then
    update public.tab_crm_oportunidade set status = 'aberta', fechado_em = null, atualizado_em = now() where id = v_op.id returning * into v_op;
  end if;

  -- 337: desmarcou (cancelou ou faltou): o cartão sai de "Apresentação marcada".
  if new.estado = 'parado' and v_op.status = 'aberta' and exists (select 1 from public.tab_crm_etapa e
       where e.id = v_op.etapa_id and e.funil_id = v_funil and e.nome = 'Apresentação marcada') then
    select id into v_etapa from public.tab_crm_etapa
     where funil_id = v_funil and loja_id = new.loja_id and nome = 'Escolhendo horário' order by ordem limit 1;
    v_desmarcou := v_etapa is not null;
  end if;

  if v_op.id is null or (v_op.status = 'perdida' and new.estado not in ('encerrado', 'parado')) then
    if v_etapa is null then
      select id into v_etapa from public.tab_crm_etapa where funil_id = v_funil order by ordem limit 1;
    end if;
    insert into public.tab_crm_oportunidade (loja_id, funil_id, etapa_id, titulo, contato_nome, telefone, origem, observacao)
    values (new.loja_id, v_funil, v_etapa, v_titulo, new.nome, new.telefone, 'whatsapp', v_obs)
    returning * into v_op;
    update public.tab_agente_lead set oportunidade_id = v_op.id where id = new.id;
  elsif v_op.status = 'aberta' then
    -- O cartão que a equipe levou adiante (ex.: Proposta) não volta sozinho.
    update public.tab_crm_oportunidade o
       set titulo = v_titulo, contato_nome = coalesce(new.nome, o.contato_nome), observacao = coalesce(nullif(v_obs, ''), o.observacao),
           funil_id = case when v_etapa is null then o.funil_id else v_funil end,
           etapa_id = case when v_etapa is null or exists (select 1 from public.tab_crm_etapa e
                              where e.id = o.etapa_id and e.funil_id = v_funil and e.ordem > 5) then o.etapa_id else v_etapa end,
           etapa_desde = case when v_etapa is null or o.etapa_id = v_etapa then o.etapa_desde else now() end,
           previsao_em = case when v_desmarcou then null else o.previsao_em end,
           atualizado_em = now()
     where o.id = v_op.id;
  end if;

  -- 402: venda fechada, com o valor (se informado).
  if new.estado = 'convertido' then
    update public.tab_crm_oportunidade
       set status = 'ganha', valor = coalesce(new.valor_fechado, valor), motivo_perda_id = null,
           fechado_em = coalesce(new.fechado_em, now()), atualizado_em = now()
     where id = v_op.id;
  end if;

  -- 402: o motivo escolhido na tela; sem escolha, silêncio de 3 meses ou recusa na conversa.
  if new.estado = 'encerrado' and v_op.status in ('aberta', 'perdida') then
    v_perda := coalesce(nullif(new.motivo_perda, ''), case when new.motivo_equipe = 'Sem retorno em 3 meses' then 'Não respondeu' else 'Sem interesse' end);
    select id into v_motivo from public.tab_crm_motivo_perda where loja_id = new.loja_id and nome = v_perda limit 1;
    if v_motivo is null then
      insert into public.tab_crm_motivo_perda (loja_id, nome) values (new.loja_id, v_perda) returning id into v_motivo;
    end if;
    update public.tab_crm_oportunidade set status = 'perdida', motivo_perda_id = v_motivo, fechado_em = coalesce(fechado_em, now()), atualizado_em = now()
     where id = v_op.id;
  end if;
  return null;
end $$;

revoke all on function public.app_agente_lead_trigger() from public, anon, authenticated;

drop trigger if exists trg_agente_lead on public.tab_agente_lead;
create trigger trg_agente_lead
  after insert or update of estado, estabelecimento, cidade, segmento, mesas, canais, sistema_atual, motivo_equipe, motivo_perda, valor_fechado on public.tab_agente_lead
  for each row execute function public.app_agente_lead_trigger();

-- Mudou de etapa: volta ao quadro, e o que era da etapa antiga (valor, motivo) não fica para trás.
create or replace function public.app_agente_lead_desarquivar()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.estado is distinct from old.estado then
    new.arquivado_em := null;
    if new.estado <> 'convertido' then new.valor_fechado := null; new.fechado_em := null; end if;
    if new.estado <> 'encerrado' then new.motivo_perda := null; end if;
  end if;
  return new;
end $$;

revoke all on function public.app_agente_lead_desarquivar() from public, anon, authenticated;

drop trigger if exists trg_agente_lead_desarquivar on public.tab_agente_lead;
create trigger trg_agente_lead_desarquivar
  before update of estado on public.tab_agente_lead
  for each row execute function public.app_agente_lead_desarquivar();

-- ── 3) painel: sem os arquivados (versão da 334) ─────────────
create or replace function public.app_agente_painel(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_agente_exigir_super();
  return jsonb_build_object(
    'config', coalesce((select c.config || jsonb_build_object('ativo', c.ativo) from public.tab_agente_config c where c.loja_id = p_loja_id), '{}'::jsonb),
    'whatsapp', (select jsonb_build_object('status', w.status, 'numero', w.numero_conectado, 'robo_ativo', w.robo_ativo)
                   from public.tab_whatsapp_config w where w.loja_id = p_loja_id),
    'leads', coalesce((select jsonb_agg(to_jsonb(x) order by x.atualizado_em desc) from (
        select * from public.tab_agente_lead l where l.loja_id = p_loja_id and l.arquivado_em is null order by l.atualizado_em desc limit 500) x), '[]'::jsonb),
    'agenda', coalesce((select jsonb_agg(to_jsonb(x) order by x.inicio) from (
        select a.id, a.lead_id, a.inicio, a.duracao_min, a.status, l.nome, l.estabelecimento, l.cidade, l.telefone
          from public.tab_agente_agendamento a join public.tab_agente_lead l on l.id = a.lead_id
         where a.loja_id = p_loja_id and a.status <> 'cancelado' and a.inicio > now() - interval '30 days'
         order by a.inicio limit 300) x), '[]'::jsonb));
end $$;

-- Inclusão manual (versão da 372): quem estava arquivado volta ao quadro.
create or replace function public.app_funil_adicionar(p_loja_id bigint, p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r           jsonb;
  v_tel       text;
  v_n         int;
  v_incluidos int := 0;
  v_repetidos int := 0;
  v_bloqueados int := 0;
  v_invalidos int := 0;
begin
  perform public.app_agente_exigir_super();
  if jsonb_typeof(p_itens) is distinct from 'array' then raise exception 'Lista inválida.'; end if;
  if jsonb_array_length(p_itens) > 100 then raise exception 'Inclua no máximo 100 por vez.'; end if;
  for r in select * from jsonb_array_elements(p_itens) loop
    v_tel := regexp_replace(coalesce(r->>'telefone', ''), '\D', '', 'g');
    if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
    if length(v_tel) not in (10, 11) or btrim(coalesce(r->>'estabelecimento', '')) = '' then
      v_invalidos := v_invalidos + 1; continue;
    end if;
    if exists (select 1 from public.tab_whatsapp_crm_contato c where c.loja_id = p_loja_id and c.telefone = v_tel and c.nao_contatar)
       or exists (select 1 from public.tab_captacao_bloqueio b where b.telefone = v_tel) then
      v_bloqueados := v_bloqueados + 1; continue;
    end if;
    insert into public.tab_agente_lead (loja_id, telefone, nome, estabelecimento, cidade, segmento, origem, estado, mensagem_inicial, perfil, proxima_acao_em)
    values (p_loja_id, v_tel, nullif(left(btrim(coalesce(r->>'nome', '')), 60), ''), left(btrim(r->>'estabelecimento'), 120),
            nullif(left(btrim(coalesce(r->>'cidade', '')), 80), ''), nullif(left(btrim(coalesce(r->>'segmento', '')), 60), ''),
            'pesquisa', 'para_contatar', nullif(left(btrim(coalesce(r->>'mensagem', '')), 1500), ''),
            jsonb_strip_nulls(jsonb_build_object('destaque', nullif(left(btrim(coalesce(r->>'destaque', '')), 200), ''))), null)
    on conflict (loja_id, telefone) do update
      set estado = 'para_contatar', arquivado_em = null, mensagem_inicial = excluded.mensagem_inicial, atualizado_em = now()
      where tab_agente_lead.arquivado_em is not null;
    get diagnostics v_n = row_count;
    if v_n = 1 then v_incluidos := v_incluidos + 1; else v_repetidos := v_repetidos + 1; end if;
  end loop;
  return jsonb_build_object('incluidos', v_incluidos, 'repetidos', v_repetidos, 'bloqueados', v_bloqueados, 'invalidos', v_invalidos);
end $$;

-- ── 4) ações da tela (super admin) ───────────────────────────
-- p_valor pode ficar vazio: a venda conta do mesmo jeito.
create or replace function public.app_funil_fechar(p_loja_id bigint, p_lead_id bigint, p_valor numeric default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.app_agente_exigir_super();
  if p_valor < 0 or p_valor > 9999999 then raise exception 'Valor inválido.'; end if;
  update public.tab_agente_lead
     set estado = 'convertido', valor_fechado = p_valor, fechado_em = coalesce(fechado_em, now()),
         proxima_acao_em = null, motivo_equipe = null, atualizado_em = now()
   where id = p_lead_id and loja_id = p_loja_id;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  -- Apresentação que já passou foi feita; a que ainda viria não precisa mais acontecer.
  update public.tab_agente_agendamento set status = case when inicio <= now() then 'realizado' else 'cancelado' end
   where loja_id = p_loja_id and lead_id = p_lead_id and status in ('marcado', 'confirmado');
end $$;

create or replace function public.app_funil_perder(p_loja_id bigint, p_lead_id bigint, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  perform public.app_agente_exigir_super();
  if length(v_motivo) not between 3 and 60 then raise exception 'Escolha o motivo.'; end if;
  update public.tab_agente_lead
     set estado = 'encerrado', motivo_perda = v_motivo, proxima_acao_em = null, motivo_equipe = null, atualizado_em = now()
   where id = p_lead_id and loja_id = p_loja_id;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  update public.tab_agente_agendamento set status = 'cancelado'
   where loja_id = p_loja_id and lead_id = p_lead_id and status in ('marcado', 'confirmado');
end $$;

-- Resultado da apresentação. Faltou ou cancelou: o cartão vai para "Sua vez", para combinar outro horário.
create or replace function public.app_funil_apresentacao(p_loja_id bigint, p_id bigint, p_resultado text)
returns void language plpgsql security definer set search_path = public as $$
declare v_lead bigint; v_inicio timestamptz;
begin
  perform public.app_agente_exigir_super();
  if p_resultado is null or p_resultado not in ('realizado', 'faltou', 'cancelado') then raise exception 'Resultado inválido.'; end if;
  select lead_id, inicio into v_lead, v_inicio from public.tab_agente_agendamento
   where id = p_id and loja_id = p_loja_id and status in ('marcado', 'confirmado') for update;
  if v_lead is null then raise exception 'Apresentação não encontrada ou já encerrada.'; end if;
  if p_resultado <> 'cancelado' and v_inicio > now() then raise exception 'Esta apresentação ainda não começou.'; end if;
  update public.tab_agente_agendamento set status = p_resultado where id = p_id;
  update public.tab_agente_lead
     set estado = case when p_resultado = 'realizado' then 'realizado' else 'humano' end,
         motivo_equipe = case p_resultado when 'faltou' then 'Não compareceu: combine outro horário' when 'cancelado' then 'Apresentação cancelada: combine outro horário' end,
         proxima_acao_em = null, atualizado_em = now()
   where id = v_lead and loja_id = p_loja_id and estado = 'agendado';
end $$;

do $$
declare f text;
begin
  foreach f in array array['app_agente_painel(bigint)', 'app_funil_fechar(bigint, bigint, numeric)', 'app_funil_perder(bigint, bigint, text)', 'app_funil_apresentacao(bigint, bigint, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
