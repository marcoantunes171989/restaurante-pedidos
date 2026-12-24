-- ════════════════════════════════════════════════════════════
--  370 — Funil de vendas simplificado: captar, 1ª mensagem pronta e envio manual
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • tab_agente_lead guarda a 1ª mensagem pronta e quando a pessoa a enviou.
--    • Situações novas: para_contatar, contatado e proposta. Origem nova: pesquisa.
--    • Funções do super admin para incluir em lote, editar e mover o cartão.
--    • NADA é enviado ao cliente: todo cartão nasce sem proxima_acao_em, então a
--      rotina do agente (334) não o enxerga. O 1º contato é sempre manual.
--
--  Depende de 319, 334 e 340. Idempotente.
--
--  Rollback: drop function if exists public.app_funil_adicionar(bigint, jsonb);
--    drop function if exists public.app_funil_editar(bigint, bigint, jsonb);
--    drop function if exists public.app_funil_mover(bigint, bigint, text);
--  (as colunas e situações novas podem ficar).
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'tab_agente_lead' and column_name = 'perfil') then
    raise exception 'precheck 370: rode as migrations 334 e 340 antes.';
  end if;
end $$;

alter table public.tab_agente_lead add column if not exists mensagem_inicial text;
alter table public.tab_agente_lead add column if not exists contatado_em timestamptz;

alter table public.tab_agente_lead drop constraint if exists tab_agente_lead_origem_check;
alter table public.tab_agente_lead add constraint tab_agente_lead_origem_check
  check (origem in ('whatsapp', 'formulario', 'manual', 'site', 'captacao', 'pesquisa'));
alter table public.tab_agente_lead drop constraint if exists tab_agente_lead_estado_check;
alter table public.tab_agente_lead add constraint tab_agente_lead_estado_check check (estado in
  ('para_contatar', 'contatado', 'a_contatar', 'apresentado', 'nome', 'cidade', 'segmento', 'mesas', 'canais', 'sistema',
   'horario', 'agendado', 'humano', 'realizado', 'proposta', 'encerrado', 'parado'));

-- Inclui em lote. Pula repetido e quem pediu para não receber contato.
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
    on conflict (loja_id, telefone) do nothing;
    get diagnostics v_n = row_count;
    if v_n = 1 then v_incluidos := v_incluidos + 1; else v_repetidos := v_repetidos + 1; end if;
  end loop;
  return jsonb_build_object('incluidos', v_incluidos, 'repetidos', v_repetidos, 'bloqueados', v_bloqueados, 'invalidos', v_invalidos);
end $$;

create or replace function public.app_funil_editar(p_loja_id bigint, p_lead_id bigint, p_dados jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.app_agente_exigir_super();
  update public.tab_agente_lead
     set nome = case when p_dados ? 'nome' then nullif(left(btrim(coalesce(p_dados->>'nome', '')), 60), '') else nome end,
         mensagem_inicial = case when p_dados ? 'mensagem' then nullif(left(btrim(coalesce(p_dados->>'mensagem', '')), 1500), '') else mensagem_inicial end,
         atualizado_em = now()
   where id = p_lead_id and loja_id = p_loja_id;
  if not found then raise exception 'Cliente não encontrado.'; end if;
end $$;

-- Move o cartão à mão. "agendado" fica de fora: só existe com horário na agenda.
create or replace function public.app_funil_mover(p_loja_id bigint, p_lead_id bigint, p_estado text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.app_agente_exigir_super();
  if p_estado is null or p_estado not in ('para_contatar', 'contatado', 'apresentado', 'horario', 'humano', 'realizado', 'proposta', 'encerrado') then
    raise exception 'Etapa inválida.';
  end if;
  if p_estado in ('para_contatar', 'contatado', 'encerrado') then
    update public.tab_agente_agendamento set status = 'cancelado'
     where loja_id = p_loja_id and lead_id = p_lead_id and status in ('marcado', 'confirmado');
  end if;
  update public.tab_agente_lead
     set estado = p_estado,
         contatado_em = case when p_estado = 'contatado' then coalesce(contatado_em, now()) when p_estado = 'para_contatar' then null else contatado_em end,
         proxima_acao_em = null, motivo_equipe = null, atualizado_em = now()
   where id = p_lead_id and loja_id = p_loja_id;
  if not found then raise exception 'Cliente não encontrado.'; end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['app_funil_adicionar(bigint, jsonb)', 'app_funil_editar(bigint, bigint, jsonb)', 'app_funil_mover(bigint, bigint, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
