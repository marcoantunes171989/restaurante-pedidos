-- ════════════════════════════════════════════════════════════
--  412 — Funil de vendas: o mesmo celular com e sem o 9
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • Cadastrar em Captar clientes um celular que já está no funil, com ou sem o 9,
--      conta como repetido em vez de criar outro cartão.
--    • Número bloqueado vale com e sem o 9 no cadastro, na autorização e na importação.
--    • Só troca funções. Nenhum contato é alterado ou removido.
--
--  Depende de 374, 376 e 402. Idempotente.
--
--  Rollback: rodar de novo app_funil_autorizar (374), app_captacao_importar (376) e app_funil_adicionar (402); depois
--    drop function if exists public.app_telefone_variantes(text);
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regprocedure('public.app_funil_perder(bigint, bigint, text)') is null
     or to_regprocedure('public.app_funil_autorizar(bigint, bigint, text, text)') is null then
    raise exception 'precheck 412: rode as migrations 374, 376 e 402 antes.';
  end if;
end $$;

-- DDD + número, sem 55. Celular começa com 6 a 9 depois do nono dígito; telefone fixo só tem uma forma.
create or replace function public.app_telefone_variantes(p_tel text)
returns text[] language sql immutable set search_path = public as $$
  select case
    when p_tel ~ '^\d{2}9[6-9]\d{7}$' then array[p_tel, left(p_tel, 2) || right(p_tel, 8)]
    when p_tel ~ '^\d{2}[6-9]\d{7}$' then array[p_tel, left(p_tel, 2) || '9' || right(p_tel, 8)]
    else array[p_tel]
  end
$$;

-- ── cadastro em Captar clientes (versão da 402) ──────────────
create or replace function public.app_funil_adicionar(p_loja_id bigint, p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r           jsonb;
  v_tel       text;
  v_existe    text;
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
    if exists (select 1 from public.tab_whatsapp_crm_contato c where c.loja_id = p_loja_id and c.telefone = any (public.app_telefone_variantes(v_tel)) and c.nao_contatar)
       or exists (select 1 from public.tab_captacao_bloqueio b where b.telefone = any (public.app_telefone_variantes(v_tel))) then
      v_bloqueados := v_bloqueados + 1; continue;
    end if;
    -- O mesmo celular pode já estar no funil com ou sem o 9: usa o número do cartão que existe.
    select l.telefone into v_existe from public.tab_agente_lead l
     where l.loja_id = p_loja_id and l.telefone = any (public.app_telefone_variantes(v_tel)) order by (l.telefone = v_tel) desc limit 1;
    v_tel := coalesce(v_existe, v_tel);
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

-- ── autorização da 1ª mensagem automática (versão da 374) ────
create or replace function public.app_funil_autorizar(p_loja_id bigint, p_lead_id bigint, p_como text, p_mensagem text)
returns void language plpgsql security definer set search_path = public as $$
declare v_tel text;
begin
  perform public.app_agente_exigir_super();
  select telefone into v_tel from public.tab_agente_lead
   where id = p_lead_id and loja_id = p_loja_id and estado in ('para_contatar', 'a_contatar');
  if v_tel is null then raise exception 'Este cliente não está em Para contatar.'; end if;
  if p_como is null then
    update public.tab_agente_lead
       set consentimento_em = null, consentimento_como = null, proxima_acao_em = null, atualizado_em = now()
     where id = p_lead_id;
    return;
  end if;
  if p_como not in ('Ligação', 'Visita', 'Indicação aceita pela pessoa', 'A pessoa pediu contato') then
    raise exception 'Escolha como a pessoa autorizou.';
  end if;
  if length(btrim(coalesce(p_mensagem, ''))) not between 1 and 1500 then raise exception 'Escreva a primeira mensagem.'; end if;
  if exists (select 1 from public.tab_whatsapp_crm_contato c where c.loja_id = p_loja_id and c.telefone = any (public.app_telefone_variantes(v_tel)) and c.nao_contatar)
     or exists (select 1 from public.tab_captacao_bloqueio b where b.telefone = any (public.app_telefone_variantes(v_tel))) then
    raise exception 'Este cliente pediu para não receber contato.';
  end if;
  update public.tab_agente_lead
     set estado = 'para_contatar', consentimento_em = now(), consentimento_como = p_como,
         mensagem_inicial = btrim(p_mensagem), proxima_acao_em = now(), motivo_equipe = null, atualizado_em = now()
   where id = p_lead_id;
end $$;

-- ── importação da base de CNPJ (versão da 376) ───────────────
create or replace function public.app_captacao_importar(p_loja_id bigint, p_fonte_data date, p_leads jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_rec int := 0; v_ins int := 0; v_dup int := 0; v_blq int := 0; v_inv int := 0; v_n int;
  v_cnpj text; v_tel text; v_nome text; v_seg text; v_uf text;
  v_segs constant text[] := array['restaurante','lanchonete','bar','padaria','marmitaria','buffet','food_truck','pizzaria','hamburgueria','acaiteria','churrascaria','japonesa','pastelaria'];
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  if jsonb_typeof(p_leads) <> 'array' then raise exception 'Envie uma lista de leads.' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_leads) > 1000 then raise exception 'Máximo de 1000 leads por lote.' using errcode = 'P0001'; end if;
  for r in select * from jsonb_array_elements(p_leads) loop
    v_rec := v_rec + 1;
    v_cnpj := regexp_replace(upper(coalesce(r->>'cnpj', '')), '[^0-9A-Z]', '', 'g');
    v_tel  := regexp_replace(coalesce(r->>'telefone', ''), '\D', '', 'g');
    v_nome := left(trim(coalesce(r->>'nome_fantasia', '')), 120);
    v_seg  := coalesce(r->>'segmento', '');
    v_uf   := upper(coalesce(r->>'uf', ''));
    if v_cnpj !~ '^[0-9A-Z]{12}\d{2}$' or v_tel !~ '^\d{2}9\d{8}$' or v_nome = '' or v_uf !~ '^[A-Z]{2}$' or not (v_seg = any (v_segs)) then
      v_inv := v_inv + 1; continue;
    end if;
    if exists (select 1 from public.tab_captacao_bloqueio b where b.loja_id = p_loja_id and b.telefone = any (public.app_telefone_variantes(v_tel)))
       or exists (select 1 from public.tab_whatsapp_crm_contato c where c.loja_id = p_loja_id and c.telefone = any (public.app_telefone_variantes(v_tel)) and c.nao_contatar is true) then
      v_blq := v_blq + 1; continue;
    end if;
    insert into public.tab_captacao_lead (loja_id, cnpj, nome_fantasia, razao_social, cnae_principal, segmento, uf, municipio, telefone, origem, fonte_data, contato)
    values (p_loja_id, v_cnpj, v_nome, nullif(left(trim(coalesce(r->>'razao_social', '')), 160), ''),
            nullif(regexp_replace(coalesce(r->>'cnae_principal', ''), '\D', '', 'g'), ''), v_seg, v_uf,
            nullif(left(trim(coalesce(r->>'municipio', '')), 80), ''), v_tel, 'cnpj_rfb', p_fonte_data, nullif(left(btrim(coalesce(r->>'contato', '')), 60), ''))
    on conflict do nothing;
    get diagnostics v_n = row_count;
    if v_n = 1 then v_ins := v_ins + 1; else v_dup := v_dup + 1; end if;
  end loop;
  return jsonb_build_object('recebidos', v_rec, 'inseridos', v_ins, 'duplicados', v_dup, 'bloqueados', v_blq, 'invalidos', v_inv);
end $$;

do $$
declare f text;
begin
  foreach f in array array['app_telefone_variantes(text)', 'app_funil_adicionar(bigint, jsonb)', 'app_funil_autorizar(bigint, bigint, text, text)', 'app_captacao_importar(bigint, date, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
