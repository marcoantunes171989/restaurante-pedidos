-- ════════════════════════════════════════════════════════════
--  342 — Painel de Integrações: consumo e controle de acesso por empresa
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    * tab_integracao_consumo — registro de cada chamada paga (IA, áudio,
--      e-mail). Só o servidor grava (service role).
--    * tab_integracao_controle (+ histórico) — liga/desliga e limite mensal
--      de cada integração por empresa.
--    * tab_integracao_preco — preço usado para estimar o custo.
--    * app_integracoes_painel — relatório por empresa (só administrador geral),
--      montado sobre as tabelas que o sistema já grava (WhatsApp, fiscal, Pix,
--      campanhas, notificações, iFood) mais o registro novo.
--    * app_integracao_liberada — consultada pelo servidor antes de chamar a
--      integração (só as bloqueáveis: ia_whatsapp, transcricao, copiloto,
--      campanha).
--
--  Não altera nenhuma tabela, função ou dado existente.
--  Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).
--  As tabelas gravadas por função recebem a trava de manutenção (só onde ela existe).
--  Depende da 097 (app_is_super) e 336 (campanha). Idempotente.
--  Fontes opcionais (iFood 242, push, e-mail do formulário 338): o relatório só as
--  inclui quando a tabela/coluna existe, então roda em banco que ainda não as tem (PROD).
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop function if exists public.app_integracoes_painel(date, date);
-- drop function if exists public.app_integracao_liberada(bigint, text);
-- drop function if exists public.app_integracao_usos(timestamptz, timestamptz, bigint);
-- drop function if exists public.app_integracao_controle_salvar(bigint, text, boolean, integer, boolean, text);
-- drop function if exists public.app_integracao_preco_salvar(text, numeric, numeric, numeric, numeric);
-- drop table if exists public.tab_integracao_consumo, public.tab_integracao_controle,
--   public.tab_integracao_controle_historico, public.tab_integracao_preco;

do $$
begin
  if to_regprocedure('public.app_is_super()') is null then
    raise exception 'precheck 342: falta app_is_super (migration 097).';
  end if;
  if to_regclass('public.tab_whatsapp_campanha_envio') is null then
    raise exception 'precheck 342: rode a migration 336 antes.';
  end if;
end $$;

-- ── Registro de consumo (só o servidor grava) ───────────────
create table if not exists public.tab_integracao_consumo (
  id             bigint primary key generated always as identity,
  loja_id        bigint references public.tab_lojas(id) on delete cascade,  -- nulo = plataforma
  servico        text not null check (servico ~ '^[a-z_]{2,30}$'),
  operacao       text,
  modelo         text,
  sucesso        boolean not null default true,
  tokens_entrada bigint not null default 0,
  tokens_saida   bigint not null default 0,
  tokens_cache_leitura bigint not null default 0,
  tokens_cache_escrita bigint not null default 0,
  criado_em      timestamptz not null default now()
);
create index if not exists idx_tab_integracao_consumo_periodo
  on public.tab_integracao_consumo (criado_em, loja_id);
create index if not exists idx_tab_integracao_consumo_loja
  on public.tab_integracao_consumo (loja_id, servico, criado_em);

-- ── Controle por empresa ────────────────────────────────────
create table if not exists public.tab_integracao_controle (
  loja_id           bigint not null references public.tab_lojas(id) on delete cascade,
  servico           text not null check (servico ~ '^[a-z_]{2,30}$'),
  liberado          boolean not null default true,
  limite_mensal     integer check (limite_mensal is null or limite_mensal >= 0),
  bloquear_no_limite boolean not null default false,
  observacao        text,
  atualizado_por    text,
  atualizado_em     timestamptz not null default now(),
  primary key (loja_id, servico)
);

create table if not exists public.tab_integracao_controle_historico (
  id                bigint primary key generated always as identity,
  loja_id           bigint not null references public.tab_lojas(id) on delete cascade,
  servico           text not null,
  liberado          boolean not null,
  limite_mensal     integer,
  bloquear_no_limite boolean not null,
  observacao        text,
  usuario           text,
  em                timestamptz not null default now()
);
create index if not exists idx_tab_integracao_controle_hist
  on public.tab_integracao_controle_historico (loja_id, em desc);

-- ── Preços (US$ por 1 milhão de tokens; 'usd_brl' = cotação em "entrada") ──
create table if not exists public.tab_integracao_preco (
  chave         text primary key,
  entrada       numeric(12,4),
  saida         numeric(12,4),
  cache_leitura numeric(12,4),
  cache_escrita numeric(12,4),
  atualizado_em timestamptz not null default now()
);
-- Preço de tabela da API da Anthropic (consultado em 15/12/2026). Editável na tela.
insert into public.tab_integracao_preco (chave, entrada, saida, cache_leitura, cache_escrita) values
  ('claude-opus-5-5',   4,   20,  0.20, 5),
  ('claude-opus-4-8',   5,   25,  0.50, 6.25),
  ('claude-sonnet-5-5', 2,   10,  0.10, 2.50),
  ('claude-haiku-5-5',  0.1, 0.5, 0.01, 0.125)
on conflict (chave) do nothing;

alter table public.tab_integracao_consumo            enable row level security;
alter table public.tab_integracao_controle           enable row level security;
alter table public.tab_integracao_controle_historico enable row level security;
alter table public.tab_integracao_preco              enable row level security;

-- Trava de manutenção nas tabelas gravadas por função (mesma regra da 331 a 334).
-- O registro de consumo fica de fora: é só medição e não muda dado do negócio.
do $trava$
declare t text;
begin
  -- A produção não tem a trava de manutenção (cadeia 139-171, só HML).
  if to_regprocedure('public.app_maintenance_business_write_trigger()') is not null then
    drop trigger if exists aaa_maintenance_guard_tab_integracao_controle on public.tab_integracao_controle;
    create trigger aaa_maintenance_guard_tab_integracao_controle
      before insert or update or delete on public.tab_integracao_controle
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_integracao_controle_historico on public.tab_integracao_controle_historico;
    create trigger aaa_maintenance_guard_tab_integracao_controle_historico
      before insert or update or delete on public.tab_integracao_controle_historico
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_integracao_preco on public.tab_integracao_preco;
    create trigger aaa_maintenance_guard_tab_integracao_preco
      before insert or update or delete on public.tab_integracao_preco
      for each statement
      execute function public.app_maintenance_business_write_trigger();
  end if;
end $trava$;

-- Sem acesso direto do navegador: tudo passa pelas funções abaixo.
revoke all on table public.tab_integracao_consumo, public.tab_integracao_controle,
  public.tab_integracao_controle_historico, public.tab_integracao_preco from anon, authenticated;
grant select, insert on table public.tab_integracao_consumo to service_role;

-- ── Uso por empresa/integração/dia, a partir do que já é gravado ──
-- Montada em texto: iFood, push (notificações) e e-mail do formulário só entram
-- quando a tabela/coluna existe no banco (a produção ainda pode não ter).
create or replace function public.app_integracao_usos(p_ini timestamptz, p_fim timestamptz, p_loja_id bigint default null)
returns table (loja_id bigint, servico text, dia date, usos bigint, falhas bigint)
language plpgsql stable security definer
set search_path = public
as $fn$
declare
  v_sql text;
begin
  v_sql := $q$
    select m.loja_id::bigint as loja_id, 'whatsapp'::text as servico, m.criado_em as em,
           1 as uso, (m.envio_falhou_em is not null)::int as falha
      from public.tab_whatsapp_mensagem m
     where m.direcao = 'saida' and m.criado_em >= $1 and m.criado_em < $2
       and ($3 is null or m.loja_id = $3)
    union all
    select m.loja_id::bigint, 'whatsapp_recebidas', m.criado_em, 1, 0
      from public.tab_whatsapp_mensagem m
     where m.direcao = 'entrada' and m.criado_em >= $1 and m.criado_em < $2
       and ($3 is null or m.loja_id = $3)
    union all
    select m.loja_id::bigint, 'ia_whatsapp', m.criado_em, 1, 0
      from public.tab_whatsapp_mensagem m
     where m.origem = 'ia' and m.criado_em >= $1 and m.criado_em < $2
       and ($3 is null or m.loja_id = $3)
    union all
    select c.loja_id, c.servico, c.criado_em, 0, 1
      from public.tab_integracao_consumo c
     where c.servico = 'ia_whatsapp' and not c.sucesso and c.criado_em >= $1 and c.criado_em < $2
       and ($3 is null or c.loja_id = $3)
    union all
    select c.loja_id, c.servico, c.criado_em, c.sucesso::int, (not c.sucesso)::int
      from public.tab_integracao_consumo c
     where c.servico in ('transcricao', 'copiloto', 'email') and c.criado_em >= $1 and c.criado_em < $2
       and ($3 is null or c.loja_id = $3)
    union all
    select e.loja_id::bigint, 'campanha', e.tentado_em, (e.status = 'enviado')::int, (e.status = 'falhou')::int
      from public.tab_whatsapp_campanha_envio e
     where e.status in ('enviado', 'falhou') and e.tentado_em >= $1 and e.tentado_em < $2
       and ($3 is null or e.loja_id = $3)
    union all
    select d.loja_id::bigint, 'fiscal', coalesce(d.dh_emissao, d.criado_em),
           (d.status in ('autorizado', 'cancelado'))::int, (d.status in ('rejeitado', 'erro'))::int
      from public.loja_fiscal_documento d
     where d.status in ('autorizado', 'cancelado', 'rejeitado', 'erro')
       and coalesce(d.dh_emissao, d.criado_em) >= $1 and coalesce(d.dh_emissao, d.criado_em) < $2
       and ($3 is null or d.loja_id = $3)
    union all
    select q.loja_id::bigint, 'pix', q.criado_em, 1, (q.status = 'divergente')::int
      from public.tab_whatsapp_cobranca q
     where q.criado_em >= $1 and q.criado_em < $2
       and ($3 is null or q.loja_id = $3)
  $q$;

  -- E-mail de confirmação do formulário do site (plataforma, sem empresa).
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'tab_leads' and column_name = 'email_confirmacao_em') then
    v_sql := v_sql || $q$
    union all
    select null::bigint, 'email', l.email_confirmacao_em, 1, 0
      from public.tab_leads l
     where $3 is null and l.email_confirmacao_em >= $1 and l.email_confirmacao_em < $2
    $q$;
  end if;
  if to_regclass('public.tab_notificacoes') is not null then
    v_sql := v_sql || $q$
    union all
    select n.loja_id::bigint, 'push', n.criado_em, 1, 0
      from public.tab_notificacoes n
     where n.criado_em >= $1 and n.criado_em < $2
       and ($3 is null or n.loja_id = $3)
    $q$;
  end if;
  if to_regclass('public.tab_pedido_canal_externo') is not null then
    v_sql := v_sql || $q$
    union all
    select x.loja_id::bigint, 'ifood', x.criado_em, 1, 0
      from public.tab_pedido_canal_externo x
     where x.canal = 'ifood' and x.criado_em >= $1 and x.criado_em < $2
       and ($3 is null or x.loja_id = $3)
    $q$;
  end if;

  return query execute
    'select l.loja_id, l.servico, (l.em at time zone ''America/Sao_Paulo'')::date, sum(l.uso)::bigint, sum(l.falha)::bigint from ('
    || v_sql || ') l group by 1, 2, 3'
    using p_ini, p_fim, p_loja_id;
end $fn$;

-- ── A empresa pode usar a integração agora? (servidor) ──────
create or replace function public.app_integracao_liberada(p_loja_id bigint, p_servico text)
returns boolean
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_c     public.tab_integracao_controle%rowtype;
  v_ini   timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_usado bigint;
begin
  select * into v_c from public.tab_integracao_controle where loja_id = p_loja_id and servico = p_servico;
  if not found then return true; end if;
  if not v_c.liberado then return false; end if;
  if v_c.limite_mensal is null or not v_c.bloquear_no_limite then return true; end if;
  select coalesce(sum(usos), 0) into v_usado
    from public.app_integracao_usos(v_ini, now() + interval '1 minute', p_loja_id)
   where servico = p_servico;
  return v_usado < v_c.limite_mensal;
end $$;

-- ── Relatório do painel (só administrador geral) ────────────
create or replace function public.app_integracoes_painel(p_de date, p_ate date)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_ini timestamptz;
  v_fim timestamptz;
  v_mes timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_lojas jsonb;
  v_ifood text := 'null::jsonb';
  v_push  text := '0';
begin
  if public.app_is_super() is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 366 then
    raise exception 'Período inválido (máximo de um ano).' using errcode = '22023';
  end if;
  v_ini := p_de::timestamp at time zone 'America/Sao_Paulo';
  v_fim := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';

  -- iFood e push só entram quando as tabelas existem neste banco.
  if to_regclass('public.loja_integracao_ifood') is not null then
    v_ifood := $q$(select jsonb_build_object('ativo', i.ativo, 'homologado', i.homologado)
                    from public.loja_integracao_ifood i where i.loja_id = l.id limit 1)$q$;
  end if;
  if to_regclass('public.tab_push_subscriptions') is not null then
    v_push := $q$(select count(*) from public.tab_push_subscriptions s where s.loja_id = l.id and s.ativo)$q$;
  end if;
  execute $q$
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'nome', l.nome, 'ativo', l.ativo, 'plano', l.plano,
        'whatsapp', (select jsonb_build_object('status', w.status, 'numero', w.numero_conectado,
                       'robo_ativo', w.robo_ativo, 'ia_ativa', w.ia_ativa, 'pix_provedor', w.pix_provedor,
                       'asaas_ativo', w.asaas_ativo_em is not null)
                       from public.tab_whatsapp_config w where w.loja_id = l.id limit 1),
        'fiscal', (select jsonb_build_object('nfce', e.nfce_habilitada, 'nfe', e.nfe_habilitada, 'ambiente', e.nfce_ambiente)
                     from public.loja_fiscal_emitente e where e.loja_id = l.id limit 1),
        'certificado_validade', (select max(c.validade_fim) from public.loja_fiscal_credencial c
                                  where c.loja_id = l.id and c.status = 'ativo' and c.validade_fim is not null),
        'ifood', $q$ || v_ifood || $q$,
        'push_dispositivos', $q$ || v_push || $q$
      ) order by l.nome), '[]'::jsonb)
      from public.tab_lojas l$q$ into v_lojas;

  return jsonb_build_object(
    'gerado_em', now(),
    'medindo_desde', (select min(criado_em) from public.tab_integracao_consumo),
    'lojas', v_lojas,
    'usos', coalesce((select jsonb_agg(to_jsonb(u)) from public.app_integracao_usos(v_ini, v_fim) u), '[]'::jsonb),
    'usos_mes', coalesce((
      select jsonb_agg(to_jsonb(m)) from (
        select u.loja_id, u.servico, sum(u.usos)::bigint as usos
          from public.app_integracao_usos(v_mes, now() + interval '1 minute') u
         group by 1, 2) m), '[]'::jsonb),
    'tokens', coalesce((
      select jsonb_agg(to_jsonb(t)) from (
        select c.loja_id, c.servico, c.modelo, count(*)::bigint as chamadas,
               sum(c.tokens_entrada)::bigint as entrada, sum(c.tokens_saida)::bigint as saida,
               sum(c.tokens_cache_leitura)::bigint as cache_leitura, sum(c.tokens_cache_escrita)::bigint as cache_escrita
          from public.tab_integracao_consumo c
         where c.criado_em >= v_ini and c.criado_em < v_fim and c.modelo is not null
         group by 1, 2, 3) t), '[]'::jsonb),
    'pix', coalesce((
      select jsonb_agg(to_jsonb(p)) from (
        select q.loja_id, count(*)::bigint as cobrancas,
               count(*) filter (where q.status = 'pago')::bigint as pagas,
               coalesce(sum(q.valor_pago) filter (where q.status = 'pago'), 0) as valor_pago
          from public.tab_whatsapp_cobranca q
         where q.criado_em >= v_ini and q.criado_em < v_fim
         group by 1) p), '[]'::jsonb),
    'controles', coalesce((select jsonb_agg(to_jsonb(k)) from public.tab_integracao_controle k), '[]'::jsonb),
    'historico', coalesce((
      select jsonb_agg(to_jsonb(h)) from (
        select * from public.tab_integracao_controle_historico order by em desc limit 100) h), '[]'::jsonb),
    'precos', coalesce((select jsonb_agg(to_jsonb(r) order by r.chave) from public.tab_integracao_preco r), '[]'::jsonb)
  );
end $$;

-- ── Gravações (só administrador geral) ──────────────────────
create or replace function public.app_integracao_controle_salvar(
  p_loja_id bigint, p_servico text, p_liberado boolean,
  p_limite_mensal integer default null, p_bloquear_no_limite boolean default false, p_observacao text default null
) returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_usuario text := public.app_caller_email();
  v_obs     text := nullif(left(trim(coalesce(p_observacao, '')), 300), '');
  v_bloq    boolean := coalesce(p_bloquear_no_limite, false) and p_limite_mensal is not null;
begin
  if public.app_is_super() is not true then
    raise exception 'Somente o administrador geral controla as integrações.' using errcode = '42501';
  end if;
  if p_loja_id is null or p_liberado is null
     or p_servico not in ('whatsapp', 'ia_whatsapp', 'transcricao', 'copiloto', 'campanha', 'fiscal', 'pix', 'push', 'ifood', 'email') then
    raise exception 'Dados inválidos.' using errcode = '22023';
  end if;
  -- Só estas o servidor sabe bloquear; nas demais o limite serve de alerta.
  if p_servico not in ('ia_whatsapp', 'transcricao', 'copiloto', 'campanha') and (not p_liberado or v_bloq) then
    raise exception 'Esta integração é somente de acompanhamento.' using errcode = '22023';
  end if;

  insert into public.tab_integracao_controle as k
    (loja_id, servico, liberado, limite_mensal, bloquear_no_limite, observacao, atualizado_por, atualizado_em)
  values (p_loja_id, p_servico, p_liberado, p_limite_mensal, v_bloq, v_obs, v_usuario, now())
  on conflict (loja_id, servico) do update set
    liberado = excluded.liberado, limite_mensal = excluded.limite_mensal,
    bloquear_no_limite = excluded.bloquear_no_limite, observacao = excluded.observacao,
    atualizado_por = excluded.atualizado_por, atualizado_em = excluded.atualizado_em;

  insert into public.tab_integracao_controle_historico
    (loja_id, servico, liberado, limite_mensal, bloquear_no_limite, observacao, usuario)
  values (p_loja_id, p_servico, p_liberado, p_limite_mensal, v_bloq, v_obs, v_usuario);
end $$;

create or replace function public.app_integracao_preco_salvar(
  p_chave text, p_entrada numeric, p_saida numeric default null,
  p_cache_leitura numeric default null, p_cache_escrita numeric default null
) returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if public.app_is_super() is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(trim(p_chave), '') = '' or least(p_entrada, p_saida, p_cache_leitura, p_cache_escrita) < 0 then
    raise exception 'Preço inválido.' using errcode = '22023';
  end if;
  insert into public.tab_integracao_preco (chave, entrada, saida, cache_leitura, cache_escrita, atualizado_em)
  values (left(trim(p_chave), 60), p_entrada, p_saida, p_cache_leitura, p_cache_escrita, now())
  on conflict (chave) do update set
    entrada = excluded.entrada, saida = excluded.saida, cache_leitura = excluded.cache_leitura,
    cache_escrita = excluded.cache_escrita, atualizado_em = excluded.atualizado_em;
end $$;

revoke all on function public.app_integracao_usos(timestamptz, timestamptz, bigint) from public, anon, authenticated;
revoke all on function public.app_integracao_liberada(bigint, text) from public, anon, authenticated;
revoke all on function public.app_integracoes_painel(date, date) from public, anon;
revoke all on function public.app_integracao_controle_salvar(bigint, text, boolean, integer, boolean, text) from public, anon;
revoke all on function public.app_integracao_preco_salvar(text, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.app_integracao_usos(timestamptz, timestamptz, bigint) to service_role;
grant execute on function public.app_integracao_liberada(bigint, text) to service_role;
grant execute on function public.app_integracoes_painel(date, date) to authenticated, service_role;
grant execute on function public.app_integracao_controle_salvar(bigint, text, boolean, integer, boolean, text) to authenticated, service_role;
grant execute on function public.app_integracao_preco_salvar(text, numeric, numeric, numeric, numeric) to authenticated, service_role;

notify pgrst, 'reload schema';
