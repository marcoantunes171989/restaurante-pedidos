-- ════════════════════════════════════════════════════════════
--  376 — Funil de vendas: lote diário da base pública de CNPJ
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • tab_captacao_lead guarda o nome do contato e aceita CNPJ com letras.
--    • app_funil_lote_diario: em dia útil, às 8h (Brasília), põe até N contatos da
--      base em "Novos contatos", na ordem das cidades configuradas. Para quando já
--      houver 60 da base sem contato. Roda quantas vezes for sem passar do lote do dia.
--    • Só cria cartões, sem proxima_acao_em e sem autorização: NADA é enviado.
--    • Nasce desligado (config captacao_diaria).
--
--  Depende de 319, 340, 372 e 374. Idempotente.
--
--  Rollback: select cron.unschedule('pp-funil-lote-diario');
--    drop function if exists public.app_funil_lote_diario(timestamptz);
--    drop function if exists public.app_funil_lote_resumo(bigint);
--    drop function if exists public.app_dia_util(date);
--    (a coluna contato e a checagem nova do CNPJ podem ficar).
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

alter table public.tab_captacao_lead add column if not exists contato text;
alter table public.tab_captacao_lead drop constraint if exists tab_captacao_lead_cnpj_check;
alter table public.tab_captacao_lead add constraint tab_captacao_lead_cnpj_check check (cnpj ~ '^[0-9A-Z]{12}\d{2}$');

-- ── 1) importação: igual à 319, com contato e CNPJ alfanumérico ──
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
    if exists (select 1 from public.tab_captacao_bloqueio b where b.loja_id = p_loja_id and b.telefone = v_tel)
       or exists (select 1 from public.tab_whatsapp_crm_contato c where c.loja_id = p_loja_id and c.telefone = v_tel and c.nao_contatar is true) then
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

-- ── 2) segunda a sexta, fora de feriado nacional (mesma regra de ehDiaUtil) ──
create or replace function public.app_dia_util(p_dia date)
returns boolean language plpgsql immutable set search_path = public as $$
declare
  y int := extract(year from p_dia)::int;
  a int := y % 19; b int := y / 100; c int := y % 100; h int; l int; m int; n int;
begin
  if extract(isodow from p_dia) > 5 then return false; end if;
  if to_char(p_dia, 'MM-DD') in ('01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25') then return false; end if;
  h := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
  l := (32 + 2 * (b % 4) + 2 * (c / 4) - h - (c % 4)) % 7;
  m := (a + 11 * h + 22 * l) / 451;
  n := h + l - 7 * m + 114;
  return p_dia <> make_date(y, n / 31, n % 31 + 1) - 2; -- Sexta-feira Santa
end $$;

-- ── 3) quem ainda pode entrar: novo, sem bloqueio, sem recusa e fora do funil ──
create or replace function public.app_funil_lote_livre(p_loja_id bigint, p_telefone text)
returns boolean language sql stable security definer set search_path = public as $$
  -- O mesmo celular pode estar gravado com e sem o 9.
  select not exists (select 1 from public.tab_captacao_bloqueio b where b.telefone in (p_telefone, left(p_telefone, 2) || right(p_telefone, 8)))
     and not exists (select 1 from public.tab_whatsapp_crm_contato w where w.loja_id = p_loja_id and w.nao_contatar
                       and w.telefone in (p_telefone, left(p_telefone, 2) || right(p_telefone, 8)))
     and not exists (select 1 from public.tab_agente_lead a where a.loja_id = p_loja_id
                       and a.telefone in (p_telefone, left(p_telefone, 2) || right(p_telefone, 8)));
$$;

-- ── 4) o lote do dia ─────────────────────────────────────────
create or replace function public.app_funil_lote_diario(p_agora timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_dia   date := (p_agora at time zone 'America/Sao_Paulo')::date;
  g       record;
  c       record;
  v_vagas int;
  v_total int := 0;
begin
  if not public.app_dia_util(v_dia) then return 0; end if;
  for g in select a.loja_id, a.config from public.tab_agente_config a where a.config->>'captacao_diaria' = 'true' loop
    perform pg_advisory_xact_lock(hashtext('funil_lote'), g.loja_id::int);
    select least(
      least(greatest(coalesce((g.config->>'captacao_por_dia')::int, 15), 1), 30)
        - (select count(*) from public.tab_agente_lead a where a.loja_id = g.loja_id and a.perfil->>'lote' = v_dia::text),
      60 - (select count(*) from public.tab_agente_lead a where a.loja_id = g.loja_id and a.estado = 'para_contatar' and a.perfil ? 'lote')
    ) into v_vagas;
    if v_vagas <= 0 then continue; end if;
    for c in
      select l.* from public.tab_captacao_lead l
        join jsonb_array_elements_text(coalesce(g.config->'captacao_cidades', '[]'::jsonb)) with ordinality z(cidade, ordem) on z.cidade = l.municipio
       where l.loja_id = g.loja_id and l.status = 'novo' and public.app_funil_lote_livre(l.loja_id, l.telefone)
       order by z.ordem, l.id
       limit v_vagas
       for update of l skip locked
    loop
      insert into public.tab_agente_lead (loja_id, telefone, nome, estabelecimento, cidade, segmento, origem, estado, captacao_lead_id, perfil, proxima_acao_em)
      values (g.loja_id, c.telefone, c.contato, left(c.nome_fantasia, 120), c.municipio,
              case c.segmento when 'food_truck' then 'Food truck' when 'acaiteria' then 'Sorveteria ou açaí' when 'japonesa' then 'Comida japonesa'
                              when 'buffet' then 'Bufê' else initcap(c.segmento) end,
              'captacao', 'para_contatar', c.id, jsonb_build_object('lote', v_dia::text, 'cnpj', c.cnpj), null)
      on conflict (loja_id, telefone) do nothing;
      update public.tab_captacao_lead set status = 'na_fila', status_em = now() where id = c.id;
      v_total := v_total + 1;
    end loop;
  end loop;
  return v_total;
end $$;

-- ── 5) resumo para a tela ────────────────────────────────────
create or replace function public.app_funil_lote_resumo(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_agente_exigir_super();
  return jsonb_build_object(
    'estoque', coalesce((select jsonb_object_agg(s.municipio, s.total) from (
        select l.municipio, count(*) as total from public.tab_captacao_lead l
         where l.loja_id = p_loja_id and l.status = 'novo' and l.municipio is not null
           and public.app_funil_lote_livre(l.loja_id, l.telefone) group by l.municipio) s), '{}'::jsonb),
    'sem_contato', (select count(*) from public.tab_agente_lead a where a.loja_id = p_loja_id and a.estado = 'para_contatar' and a.perfil ? 'lote'),
    'ultimo_dia', (select max(a.perfil->>'lote') from public.tab_agente_lead a where a.loja_id = p_loja_id),
    'ultimo_total', (select count(*) from public.tab_agente_lead a where a.loja_id = p_loja_id and a.perfil->>'lote' =
                       (select max(b.perfil->>'lote') from public.tab_agente_lead b where b.loja_id = p_loja_id)));
end $$;

revoke all on function public.app_dia_util(date) from public, anon;
revoke all on function public.app_funil_lote_livre(bigint, text) from public, anon, authenticated;
revoke all on function public.app_funil_lote_diario(timestamptz) from public, anon, authenticated;
revoke all on function public.app_funil_lote_resumo(bigint) from public, anon;
grant execute on function public.app_funil_lote_resumo(bigint) to authenticated, service_role;

-- 8h de Brasília = 11h UTC (sem horário de verão).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-funil-lote-diario';
    perform cron.schedule('pp-funil-lote-diario', '0 11 * * 1-5', 'select public.app_funil_lote_diario()');
  end if;
end $$;

notify pgrst, 'reload schema';
