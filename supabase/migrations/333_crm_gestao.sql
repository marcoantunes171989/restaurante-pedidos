-- ════════════════════════════════════════════════════════════
--  333 — CRM: gestão do funil (relatório, metas e formulário de captação)
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--      tab_crm_meta       — meta do mês por funil (valor e quantidade)
--      tab_crm_formulario — formulário público de cada loja
--      app_crm_relatorio  — conversão por período, motivo, origem e responsável
--      pub_crm_formulario / pub_crm_formulario_enviar — a página pública
--
--  SEGURANÇA DA PARTE PÚBLICA (visitante sem login)
--    • Só existe para loja que ligou o formulário; o endereço usa um código
--      sorteado, não o número da loja.
--    • Só grava: cria uma oportunidade no funil escolhido (ou uma anotação, se
--      o telefone já tem uma aberta vinda do formulário). Nada é devolvido.
--    • Limite por visitante (app_limite_publico, 216) e por loja (100/dia),
--      tamanhos conferidos, campo-isca contra robô e aceite obrigatório.
--    • Trava de manutenção nas tabelas novas.
--
--  Depende da 331, 332 e 216. Idempotente.
--
--  Rollback:
--    drop function if exists public.pub_crm_formulario(text);
--    drop function if exists public.pub_crm_formulario_enviar(text, jsonb);
--    drop function if exists public.app_crm_relatorio(bigint, bigint, date, date);
--    drop function if exists public.app_crm_meta_salvar(bigint, bigint, date, numeric, integer);
--    drop function if exists public.app_crm_formulario_ler(bigint);
--    drop function if exists public.app_crm_formulario_salvar(bigint, jsonb);
--    drop table if exists public.tab_crm_formulario;
--    drop table if exists public.tab_crm_meta;
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_crm_historico') is null then
    raise exception 'precheck 333: rode as migrations 331 e 332 antes.';
  end if;
  if to_regprocedure('public.app_limite_publico(text, bigint, text, integer, integer)') is null then
    raise exception 'precheck 333: rode a migration 216 antes (app_limite_publico).';
  end if;
end $$;

-- ── 1) tabelas ───────────────────────────────────────────────
create table if not exists public.tab_crm_meta (
  funil_id   bigint        not null references public.tab_crm_funil(id) on delete cascade,
  loja_id    bigint        not null references public.tab_lojas(id) on delete cascade,
  mes        date          not null check (extract(day from mes) = 1),
  valor      numeric(12,2) not null default 0 check (valor >= 0),
  quantidade int           not null default 0 check (quantidade >= 0),
  primary key (funil_id, mes)
);

create table if not exists public.tab_crm_formulario (
  loja_id  bigint  primary key references public.tab_lojas(id) on delete cascade,
  codigo   text    not null unique,
  ativo    boolean not null default false,
  funil_id bigint  references public.tab_crm_funil(id) on delete set null,
  titulo   text    not null default 'Fale com a gente',
  texto    text    not null default ''
);

do $$
declare t text;
begin
  foreach t in array array['tab_crm_meta', 'tab_crm_formulario'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Escritas uma a uma: o teste do write fence lê o texto do script.
do $trava$
begin
  -- A produção não tem a trava de manutenção (cadeia 139-171, só HML).
  if to_regprocedure('public.app_maintenance_business_write_trigger()') is not null then
    drop trigger if exists aaa_maintenance_guard_tab_crm_meta on public.tab_crm_meta;
    create trigger aaa_maintenance_guard_tab_crm_meta
      before insert or update or delete on public.tab_crm_meta
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_crm_formulario on public.tab_crm_formulario;
    create trigger aaa_maintenance_guard_tab_crm_formulario
      before insert or update or delete on public.tab_crm_formulario
      for each statement
      execute function public.app_maintenance_business_write_trigger();
  end if;
end $trava$;

-- ── 2) relatório e metas (gestor da loja) ────────────────────
create or replace function public.app_crm_relatorio(p_loja_id bigint, p_funil_id bigint, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_ini timestamptz;
  v_fim timestamptz;
  v_mes date;
  v_res jsonb;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 731 then raise exception 'Período inválido.'; end if;
  v_ini := p_de::timestamp at time zone 'America/Sao_Paulo';
  v_fim := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';
  v_mes := date_trunc('month', p_ate)::date;

  with todas as (
    select * from public.tab_crm_oportunidade where loja_id = p_loja_id and funil_id = p_funil_id
  ), criadas as (
    select * from todas where criado_em >= v_ini and criado_em < v_fim
  ), fechadas as (
    select * from todas where status <> 'aberta' and fechado_em >= v_ini and fechado_em < v_fim
  )
  select jsonb_build_object(
    'criadas', (select count(*) from criadas),
    'valor_criado', (select coalesce(sum(valor), 0) from criadas),
    'ganhas', (select count(*) from fechadas where status = 'ganha'),
    'valor_ganho', (select coalesce(sum(valor), 0) from fechadas where status = 'ganha'),
    'perdidas', (select count(*) from fechadas where status = 'perdida'),
    'valor_perdido', (select coalesce(sum(valor), 0) from fechadas where status = 'perdida'),
    'dias_para_ganhar', (select round(avg(extract(epoch from fechado_em - criado_em) / 86400)::numeric, 1) from fechadas where status = 'ganha'),
    'por_motivo', coalesce((select jsonb_agg(to_jsonb(x) order by x.qtd desc, x.nome) from (
        select coalesce(m.nome, 'Sem motivo') as nome, count(*) as qtd, coalesce(sum(f.valor), 0) as valor
          from fechadas f left join public.tab_crm_motivo_perda m on m.id = f.motivo_perda_id and m.loja_id = p_loja_id
         where f.status = 'perdida' group by 1) x), '[]'::jsonb),
    'por_origem', coalesce((select jsonb_agg(to_jsonb(x) order by x.criadas desc, x.origem) from (
        select coalesce(k.origem, '') as origem,
               count(*) filter (where k.tipo = 'criada') as criadas,
               count(*) filter (where k.tipo = 'ganha') as ganhas,
               coalesce(sum(k.valor) filter (where k.tipo = 'ganha'), 0) as valor_ganho
          from (select origem, valor, 'criada' as tipo from criadas
                union all select origem, valor, status from fechadas) k
         group by 1) x), '[]'::jsonb),
    'por_responsavel', coalesce((select jsonb_agg(to_jsonb(x) order by x.valor_ganho desc, x.responsavel) from (
        select coalesce(responsavel, '') as responsavel,
               count(*) filter (where status = 'ganha') as ganhas,
               count(*) filter (where status = 'perdida') as perdidas,
               coalesce(sum(valor) filter (where status = 'ganha'), 0) as valor_ganho
          from fechadas group by 1) x), '[]'::jsonb),
    'meta', (select jsonb_build_object(
        'mes', v_mes,
        'valor', coalesce(max(g.valor), 0), 'quantidade', coalesce(max(g.quantidade), 0),
        'feito_valor', (select coalesce(sum(valor), 0) from todas where status = 'ganha'
                         and date_trunc('month', fechado_em at time zone 'America/Sao_Paulo')::date = v_mes),
        'feito_quantidade', (select count(*) from todas where status = 'ganha'
                         and date_trunc('month', fechado_em at time zone 'America/Sao_Paulo')::date = v_mes))
      from public.tab_crm_meta g where g.loja_id = p_loja_id and g.funil_id = p_funil_id and g.mes = v_mes)
  ) into v_res;
  return v_res;
end $$;

create or replace function public.app_crm_meta_salvar(p_loja_id bigint, p_funil_id bigint, p_mes date, p_valor numeric, p_quantidade integer)
returns void language plpgsql security definer set search_path = public as $$
declare v_mes date := date_trunc('month', p_mes)::date;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if v_mes is null then raise exception 'Informe o mês.'; end if;
  if not exists (select 1 from public.tab_crm_funil where id = p_funil_id and loja_id = p_loja_id) then raise exception 'Funil não encontrado.'; end if;
  if coalesce(p_valor, 0) <= 0 and coalesce(p_quantidade, 0) <= 0 then
    delete from public.tab_crm_meta where funil_id = p_funil_id and mes = v_mes and loja_id = p_loja_id;
    return;
  end if;
  insert into public.tab_crm_meta (funil_id, loja_id, mes, valor, quantidade)
  values (p_funil_id, p_loja_id, v_mes, greatest(coalesce(p_valor, 0), 0), greatest(coalesce(p_quantidade, 0), 0))
  on conflict (funil_id, mes) do update set valor = excluded.valor, quantidade = excluded.quantidade;
end $$;

-- ── 3) formulário de captação (configuração do gestor) ───────
create or replace function public.app_crm_formulario_ler(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  return (select jsonb_build_object('codigo', codigo, 'ativo', ativo, 'funil_id', funil_id, 'titulo', titulo, 'texto', texto)
            from public.tab_crm_formulario where loja_id = p_loja_id);
end $$;

create or replace function public.app_crm_formulario_salvar(p_loja_id bigint, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_funil bigint := nullif(p_dados->>'funil_id', '')::bigint;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if v_funil is not null and not exists (select 1 from public.tab_crm_funil where id = v_funil and loja_id = p_loja_id) then
    raise exception 'Funil não encontrado.';
  end if;
  insert into public.tab_crm_formulario (loja_id, codigo, ativo, funil_id, titulo, texto)
  values (p_loja_id, replace(gen_random_uuid()::text, '-', ''), coalesce((p_dados->>'ativo')::boolean, false), v_funil,
          coalesce(nullif(left(btrim(p_dados->>'titulo'), 80), ''), 'Fale com a gente'), left(btrim(coalesce(p_dados->>'texto', '')), 400))
  on conflict (loja_id) do update set ativo = excluded.ativo, funil_id = excluded.funil_id, titulo = excluded.titulo, texto = excluded.texto;
  return public.app_crm_formulario_ler(p_loja_id);
end $$;

-- ── 4) página pública ────────────────────────────────────────
create or replace function public.pub_crm_formulario(p_codigo text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('loja', l.nome, 'titulo', f.titulo, 'texto', f.texto)
    from public.tab_crm_formulario f
    join public.tab_lojas l on l.id = f.loja_id
   where f.codigo = p_codigo and f.ativo
$$;

create or replace function public.pub_crm_formulario_enviar(p_codigo text, p_dados jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  f        public.tab_crm_formulario%rowtype;
  v_nome   text := left(btrim(regexp_replace(coalesce(p_dados->>'nome', ''), '\s+', ' ', 'g')), 80);
  v_tel    text := regexp_replace(coalesce(p_dados->>'telefone', ''), '\D', '', 'g');
  v_msg    text := left(btrim(coalesce(p_dados->>'mensagem', '')), 500);
  v_funil  bigint;
  v_etapa  bigint;
  v_op     bigint;
begin
  select * into f from public.tab_crm_formulario where codigo = p_codigo and ativo;
  if not found then raise exception 'Formulário indisponível.'; end if;
  -- Campo-isca: só robô preenche. Responde como se tivesse dado certo.
  if coalesce(p_dados->>'site', '') <> '' then return true; end if;
  if length(v_nome) < 2 then raise exception 'Informe o seu nome.'; end if;
  if length(v_tel) not between 10 and 13 then raise exception 'Informe o WhatsApp com DDD.'; end if;
  if coalesce(p_dados->>'aceite', '') <> 'true' then raise exception 'Marque o aceite para enviar.'; end if;
  if not public.app_limite_publico('crm_formulario', f.loja_id, null, 5, 60) then
    raise exception 'Muitos envios. Tente de novo mais tarde.';
  end if;
  -- Teto por loja, para um ataque de vários endereços não encher o funil.
  perform pg_advisory_xact_lock(hashtext('crm_formulario'), f.loja_id::int);
  if (select count(*) from public.tab_crm_historico h
        join public.tab_crm_oportunidade o on o.id = h.oportunidade_id
       where h.loja_id = f.loja_id and o.origem = 'formulario' and h.tipo in ('criada', 'nota') and h.autor is not distinct from 'formulário'
         and h.criado_em > now() - interval '24 hours') >= 100 then
    raise exception 'Não foi possível receber agora. Fale com a loja pelo WhatsApp.';
  end if;

  select id into v_funil from public.tab_crm_funil where loja_id = f.loja_id and id = f.funil_id;
  if v_funil is null then select id into v_funil from public.tab_crm_funil where loja_id = f.loja_id order by id limit 1; end if;
  select id into v_etapa from public.tab_crm_etapa where funil_id = v_funil and loja_id = f.loja_id order by ordem, id limit 1;
  if v_etapa is null then raise exception 'Formulário indisponível.'; end if;

  select id into v_op from public.tab_crm_oportunidade
   where loja_id = f.loja_id and funil_id = v_funil and origem = 'formulario' and status = 'aberta' and telefone = v_tel
   order by id desc limit 1;
  if v_op is null then
    insert into public.tab_crm_oportunidade (loja_id, funil_id, etapa_id, titulo, contato_nome, telefone, origem, observacao)
    values (f.loja_id, v_funil, v_etapa, 'Formulário: ' || v_nome, v_nome, v_tel, 'formulario', nullif(v_msg, ''))
    returning id into v_op;
  end if;
  insert into public.tab_crm_historico (loja_id, oportunidade_id, tipo, texto, autor)
  values (f.loja_id, v_op, 'nota', 'Enviou o formulário (aceitou ser contatado).' || coalesce(E'\n' || nullif(v_msg, ''), ''), 'formulário');
  return true;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'app_crm_relatorio(bigint, bigint, date, date)', 'app_crm_meta_salvar(bigint, bigint, date, numeric, integer)',
    'app_crm_formulario_ler(bigint)', 'app_crm_formulario_salvar(bigint, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach f in array array['pub_crm_formulario(text)', 'pub_crm_formulario_enviar(text, jsonb)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated, service_role', f);
  end loop;
  if has_table_privilege('anon', 'public.tab_crm_formulario', 'select') then
    raise exception 'validação 333: anon NÃO deveria ler tab_crm_formulario.';
  end if;
end $$;

notify pgrst, 'reload schema';
