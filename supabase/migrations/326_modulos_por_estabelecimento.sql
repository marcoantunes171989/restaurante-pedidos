-- ════════════════════════════════════════════════════════════
--  326 — Módulos e telas por estabelecimento ("Meu Plano")
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  Sobre o plano padrão da empresa, o administrador geral pode incluir ou
--  remover um MÓDULO ou uma TELA, liberar como DEMONSTRAÇÃO por 30 dias
--  (vence sozinha) ou CONTRATAR como adicional. Cada mudança vai para o
--  histórico. Nada é apagado dos dados da empresa.
--
--  Sem nenhuma linha em tab_loja_liberacoes, NADA muda para ninguém.
--
--  Bloqueio no servidor: app_api_pre_request() roda antes de cada chamada da
--  API (pgrst.db_pre_request) e recusa (403) as gravações e consultas das
--  telas que a empresa teve REMOVIDAS ou cuja demonstração venceu. Não age
--  para administrador geral, chamadas anônimas (cardápio do cliente),
--  service_role (funções de borda) nem para empresa sem liberação gravada.
--  O bloqueio que já vinha só do plano continua como era (na tela).
--
--  Catálogo de módulos: espelho de src/lib/modulos.js (o teste confere).
--  O rollback mantém as duas tabelas (são registros).
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- alter role authenticator reset pgrst.db_pre_request;
-- notify pgrst, 'reload config';
-- drop function if exists public.app_api_pre_request();
-- drop function if exists public.app_loja_liberacao_salvar(bigint, text, text, text, numeric, text);
-- drop function if exists public.app_tela_bloqueada(bigint, text);
-- drop function if exists public.app_tela_liberada(bigint, text);
-- drop function if exists public.app_plano_inclui_tela(bigint, text);
-- drop function if exists public.app_rota_telas(text, text);
-- drop function if exists public.app_catalogo_telas();

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

-- ── Ajustes por empresa ─────────────────────────────────────
create table if not exists public.tab_loja_liberacoes (
  id             bigint primary key generated always as identity,
  loja_id        bigint not null references public.tab_lojas(id) on delete cascade,
  alvo_tipo      text not null check (alvo_tipo in ('modulo', 'tela')),
  alvo           text not null,
  modo           text not null check (modo in ('incluido', 'removido', 'demo', 'contratado')),
  demo_fim       date,
  valor_mensal   numeric(10,2),
  observacoes    text,
  atualizado_por text,
  atualizado_em  timestamptz not null default now(),
  unique (loja_id, alvo_tipo, alvo),
  check (modo <> 'demo' or demo_fim is not null)
);

-- ── Histórico (só acrescenta) ───────────────────────────────
create table if not exists public.tab_loja_liberacoes_historico (
  id            bigint primary key generated always as identity,
  loja_id       bigint not null references public.tab_lojas(id) on delete cascade,
  alvo_tipo     text not null,
  alvo          text not null,
  acao          text not null,
  modo_anterior text,
  modo_novo     text,
  demo_fim      date,
  valor_mensal  numeric(10,2),
  observacoes   text,
  usuario       text,
  em            timestamptz not null default now()
);
create index if not exists idx_tab_loja_liberacoes_hist_loja
  on public.tab_loja_liberacoes_historico (loja_id, em desc);

alter table public.tab_loja_liberacoes           enable row level security;
alter table public.tab_loja_liberacoes_historico enable row level security;

-- Ninguém grava direto: só a função abaixo.
revoke all on table public.tab_loja_liberacoes, public.tab_loja_liberacoes_historico from anon, authenticated;
grant select on table public.tab_loja_liberacoes, public.tab_loja_liberacoes_historico to authenticated;

drop policy if exists tab_loja_liberacoes_ler on public.tab_loja_liberacoes;
create policy tab_loja_liberacoes_ler on public.tab_loja_liberacoes for select to authenticated
  using ((select public.app_is_super()) or loja_id = (select public.app_loja_id()));

drop policy if exists tab_loja_liberacoes_hist_ler on public.tab_loja_liberacoes_historico;
create policy tab_loja_liberacoes_hist_ler on public.tab_loja_liberacoes_historico for select to authenticated
  using ((select public.app_is_super()));

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tab_loja_liberacoes') then
    alter publication supabase_realtime add table public.tab_loja_liberacoes;
  end if;
end $$;

-- ── Catálogo: qual tela pertence a qual módulo ──────────────
create or replace function public.app_catalogo_telas()
returns table (tela text, modulo text)
language sql immutable
set search_path = public
as $$
  values
    ('dashboard', 'visao'), ('relatorios', 'visao'), ('copiloto', 'visao'),
    ('whatsapp', 'whatsapp'), ('whatsapp-crm', 'whatsapp'), ('whatsapp-config', 'whatsapp'),
    ('mesas', 'salao'), ('comandas-gestao', 'salao'), ('comandas', 'salao'), ('tablet', 'salao'), ('chamados', 'salao'),
    ('kitchen', 'cozinha'), ('panel', 'cozinha'), ('setores', 'cozinha'), ('setor-impressoras', 'cozinha'), ('impressoes', 'cozinha'),
    ('cashier', 'vendas'), ('caixa', 'vendas'), ('pagamento', 'vendas'), ('fiscal-caixa', 'vendas'),
    ('products', 'cardapio'), ('categorias', 'cardapio'), ('destaque', 'cardapio'),
    ('cardapioext', 'delivery'), ('entregadores', 'delivery'),
    ('crm', 'clientes'), ('fidelidade', 'clientes'), ('promocoes', 'clientes'), ('cupons', 'clientes'),
    ('financeiro', 'financeiro'), ('lancamentos', 'financeiro'), ('contas-receber', 'financeiro'), ('contas-pagar', 'financeiro'), ('convenio', 'financeiro'),
    ('painel-fiscal', 'fiscal'), ('notas-fiscais', 'fiscal'), ('vendas-sem-nota', 'fiscal'), ('cancelamento-nfce', 'fiscal'), ('cancelamento-nfe', 'fiscal'),
    ('xmls-fiscais', 'fiscal'), ('dados-fiscais-empresa', 'fiscal'), ('emissao-fiscal', 'fiscal'), ('config-fiscal', 'fiscal'), ('tributos-ibpt', 'fiscal'),
    ('testes-fiscais', 'fiscal'), ('fiscal', 'fiscal'), ('como-funciona-fiscal', 'fiscal'),
    ('users', 'administracao'), ('cargos', 'administracao'), ('access', 'administracao'), ('link', 'administracao'),
    ('auditoria', 'administracao'), ('versoes', 'administracao')
$$;

-- ── O plano da empresa inclui a tela? (mesma regra de src/lib/plans.js) ──
create or replace function public.app_plano_inclui_tela(p_loja_id bigint, p_tela text)
returns boolean
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_plano bigint;
  v_slug  text;
  v_alvo  text := case
                    when p_tela in ('whatsapp-config', 'whatsapp-crm', 'whatsapp-captacao') then 'whatsapp'
                    when p_tela = 'entregadores' then 'cardapioext'
                    else p_tela
                  end;
begin
  select a.plano_id, p.slug into v_plano, v_slug
    from public.tab_assinaturas a
    left join public.tab_planos p on p.id = a.plano_id
   where a.loja_id = p_loja_id;
  if v_plano is null or v_slug is null or v_slug = 'personalizado' then return true; end if;
  if not exists (select 1 from public.tab_plano_modulos where plano_id = v_plano and pode_acessar) then return true; end if;
  return exists (
    select 1 from public.tab_plano_modulos pm
      join public.tab_modulos m on m.id = pm.modulo_id
     where pm.plano_id = v_plano and pm.pode_acessar and m.slug = v_alvo
  );
end $$;

-- ── Regra final: tela → módulo → plano ──────────────────────
-- Demonstração vencida é ignorada (volta a valer o que está abaixo dela).
create or replace function public.app_tela_liberada(p_loja_id bigint, p_tela text)
returns boolean
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_modo text;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_tela in ('config', 'plano', 'minhaempresa', 'operacaomobile', 'cardapioqr', 'acessosop') then return true; end if;
  select modo into v_modo from public.tab_loja_liberacoes
   where loja_id = p_loja_id and alvo_tipo = 'tela' and alvo = p_tela
     and (modo <> 'demo' or demo_fim >= v_hoje);
  if v_modo is not null then return v_modo <> 'removido'; end if;
  select l.modo into v_modo from public.tab_loja_liberacoes l
    join public.app_catalogo_telas() c on c.modulo = l.alvo and c.tela = p_tela
   where l.loja_id = p_loja_id and l.alvo_tipo = 'modulo'
     and (l.modo <> 'demo' or l.demo_fim >= v_hoje);
  if v_modo is not null then return v_modo <> 'removido'; end if;
  return public.app_plano_inclui_tela(p_loja_id, p_tela);
end $$;

-- Bloqueio que o SERVIDOR aplica: só o que foi ajustado para esta empresa.
create or replace function public.app_tela_bloqueada(p_loja_id bigint, p_tela text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
           select 1 from public.tab_loja_liberacoes l
            where l.loja_id = p_loja_id
              and ((l.alvo_tipo = 'tela' and l.alvo = p_tela)
                or (l.alvo_tipo = 'modulo' and l.alvo in (select modulo from public.app_catalogo_telas() where tela = p_tela)))
         )
     and not public.app_tela_liberada(p_loja_id, p_tela)
$$;

-- ── Gravação (só administrador geral) + histórico ───────────
create or replace function public.app_loja_liberacao_salvar(
  p_loja_id bigint, p_alvo_tipo text, p_alvo text, p_acao text,
  p_valor_mensal numeric default null, p_observacoes text default null
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_modo     text;
  v_anterior text;
  v_fim      date;
  v_usuario  text := public.app_caller_email();
  v_obs      text := nullif(trim(coalesce(p_observacoes, '')), '');
begin
  if not coalesce(public.app_is_super(), false) then
    raise exception 'Somente o administrador geral altera os módulos da empresa.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tab_lojas where id = p_loja_id) then
    raise exception 'Empresa não encontrada.';
  end if;
  if p_alvo_tipo = 'modulo' then
    if not exists (select 1 from public.app_catalogo_telas() where modulo = p_alvo) then
      raise exception 'Módulo desconhecido: %', p_alvo;
    end if;
  elsif p_alvo_tipo = 'tela' then
    if not exists (select 1 from public.app_catalogo_telas() where tela = p_alvo) then
      raise exception 'Tela desconhecida: %', p_alvo;
    end if;
  else
    raise exception 'Tipo inválido.';
  end if;

  v_modo := case p_acao
              when 'incluir' then 'incluido'
              when 'remover' then 'removido'
              when 'demo' then 'demo'
              when 'contratar' then 'contratado'
              when 'restaurar' then null
              else 'invalido'
            end;
  if v_modo = 'invalido' then raise exception 'Ação inválida: %', p_acao; end if;
  if p_valor_mensal < 0 then raise exception 'O valor mensal não pode ser negativo.'; end if;

  if p_acao = 'demo' then
    if (p_alvo_tipo = 'tela' and public.app_plano_inclui_tela(p_loja_id, p_alvo))
       or (p_alvo_tipo = 'modulo' and not exists (
             select 1 from public.app_catalogo_telas() c
              where c.modulo = p_alvo and not public.app_plano_inclui_tela(p_loja_id, c.tela))) then
      raise exception 'A demonstração é só para o que está fora do plano da empresa.';
    end if;
    v_fim := (now() at time zone 'America/Sao_Paulo')::date + 30;
  end if;

  select modo into v_anterior from public.tab_loja_liberacoes
   where loja_id = p_loja_id and alvo_tipo = p_alvo_tipo and alvo = p_alvo
   for update;

  if v_modo is null then
    if v_anterior is null then return jsonb_build_object('ok', true, 'alterado', false); end if;
    delete from public.tab_loja_liberacoes
     where loja_id = p_loja_id and alvo_tipo = p_alvo_tipo and alvo = p_alvo;
  else
    insert into public.tab_loja_liberacoes
      (loja_id, alvo_tipo, alvo, modo, demo_fim, valor_mensal, observacoes, atualizado_por, atualizado_em)
    values
      (p_loja_id, p_alvo_tipo, p_alvo, v_modo, v_fim,
       case when v_modo = 'contratado' then p_valor_mensal end, v_obs, v_usuario, now())
    on conflict (loja_id, alvo_tipo, alvo) do update set
      modo = excluded.modo, demo_fim = excluded.demo_fim, valor_mensal = excluded.valor_mensal,
      observacoes = excluded.observacoes, atualizado_por = excluded.atualizado_por, atualizado_em = excluded.atualizado_em;
  end if;

  insert into public.tab_loja_liberacoes_historico
    (loja_id, alvo_tipo, alvo, acao, modo_anterior, modo_novo, demo_fim, valor_mensal, observacoes, usuario)
  values
    (p_loja_id, p_alvo_tipo, p_alvo, p_acao, v_anterior, v_modo, v_fim,
     case when v_modo = 'contratado' then p_valor_mensal end, v_obs, v_usuario);

  return jsonb_build_object('ok', true, 'alterado', true, 'demo_fim', v_fim);
end $$;

-- ── Chamadas da API → telas que as usam ─────────────────────
-- A chamada só é recusada quando TODAS as telas da lista estão bloqueadas.
-- so_escrita = leituras (GET) passam, porque a operação também consulta.
create or replace function public.app_rota_telas(p_rota text, p_metodo text)
returns text[]
language sql immutable
set search_path = public
as $$
  select r.telas from (values
    ('rpc/app_criar_promocao', false, array['promocoes']),
    ('rpc/app_atualizar_promocao', false, array['promocoes']),
    ('rpc/app_excluir_promocao', false, array['promocoes']),
    ('rpc/app_criar_cupom', false, array['cupons']),
    ('rpc/app_atualizar_cupom', false, array['cupons']),
    ('rpc/app_excluir_cupom', false, array['cupons']),
    ('tab_fidelidade_regras', true, array['fidelidade']),
    ('tab_fidelidade_recompensas', true, array['fidelidade']),
    ('rpc/app_pontos_relatorio', false, array['fidelidade']),
    ('rpc/app_pontos_expirar', false, array['fidelidade']),
    ('rpc/app_pontos_lancar', false, array['fidelidade']),
    ('rpc/app_criar_mesa', false, array['mesas']),
    ('rpc/app_atualizar_mesa', false, array['mesas']),
    ('rpc/app_excluir_mesa', false, array['mesas']),
    ('tab_chamados', true, array['chamados']),
    ('tab_comandas', true, array['comandas-gestao', 'comandas', 'cashier']),
    ('tab_setores_cozinha', true, array['setores']),
    ('tab_impressoras', true, array['setor-impressoras', 'impressoes']),
    ('rpc/app_criar_produto', false, array['products']),
    ('rpc/app_atualizar_produto', false, array['products']),
    ('rpc/app_excluir_produto', false, array['products']),
    ('rpc/app_estoque_ajustar', false, array['products']),
    ('rpc/app_criar_categoria', false, array['categorias', 'products']),
    ('rpc/app_atualizar_categoria', false, array['categorias', 'products']),
    ('rpc/app_excluir_categoria', false, array['categorias', 'products']),
    ('tab_formas_pagamento', true, array['pagamento']),
    ('rpc/app_venda_caixa_registrar', false, array['cashier', 'vendas-sem-nota']),
    ('rpc/app_entregador_salvar', false, array['entregadores']),
    ('rpc/app_entregador_vincular_usuario', false, array['entregadores']),
    ('rpc/app_entregas_mapa', false, array['entregadores']),
    ('rpc/app_relatorio_entregas', false, array['entregadores', 'relatorios']),
    ('tab_lancamentos', false, array['financeiro', 'lancamentos', 'contas-receber', 'contas-pagar', 'convenio']),
    ('tab_empresas_convenio', true, array['convenio']),
    ('rpc/app_convenio_gerar_fechamento', false, array['convenio', 'contas-receber']),
    ('rpc/app_convenio_dar_baixa', false, array['convenio', 'contas-receber']),
    ('rpc/app_convenio_registrar_boleto', false, array['convenio', 'contas-receber']),
    ('rpc/app_convenio_titulo_vincular_nota', false, array['convenio', 'contas-receber']),
    ('rpc/app_convenio_fechamentos_mesclar', false, array['convenio', 'contas-receber']),
    ('rpc/app_convenio_cliente_definir_pin', false, array['convenio', 'crm']),
    ('tab_whatsapp_conversa', false, array['whatsapp', 'whatsapp-crm']),
    ('tab_whatsapp_mensagem', false, array['whatsapp', 'whatsapp-crm']),
    ('tab_whatsapp_nota', false, array['whatsapp', 'whatsapp-crm']),
    ('tab_whatsapp_config', true, array['whatsapp-config']),
    ('rpc/app_crm_whatsapp_contatos', false, array['whatsapp-crm']),
    ('rpc/app_crm_passivo_conversas', false, array['whatsapp-crm']),
    ('rpc/app_fiscal_emitente_salvar', false, array['dados-fiscais-empresa', 'emissao-fiscal', 'config-fiscal']),
    ('rpc/app_fiscal_salvar_config_venda', false, array['emissao-fiscal', 'config-fiscal']),
    ('rpc/app_fiscal_salvar_entrega_nfce', false, array['emissao-fiscal', 'config-fiscal']),
    ('rpc/app_fiscal_salvar_ibscbs_sn', false, array['emissao-fiscal', 'config-fiscal', 'dados-fiscais-empresa']),
    ('rpc/app_fiscal_salvar_serie', false, array['emissao-fiscal', 'config-fiscal', 'dados-fiscais-empresa']),
    ('rpc/app_fiscal_reservar_documento', false, array['painel-fiscal', 'notas-fiscais', 'vendas-sem-nota', 'emissao-fiscal']),
    ('rpc/app_fiscal_ibpt_importar', false, array['tributos-ibpt']),
    ('rpc/app_fiscal_xml_lote', false, array['xmls-fiscais'])
  ) as r(rota, so_escrita, telas)
  where r.rota = p_rota
    and (not r.so_escrita or upper(coalesce(p_metodo, 'GET')) not in ('GET', 'HEAD'))
$$;

-- ── Porta de entrada da API ─────────────────────────────────
-- ATENÇÃO: roda antes de TODA chamada. Precisa continuar executável por anon,
-- authenticated e service_role (um "revoke ... from anon" em massa derruba a API).
-- Qualquer erro interno libera a chamada: nunca tira o sistema do ar.
create or replace function public.app_api_pre_request()
returns void
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_telas  text[];
  v_loja   bigint;
  v_barrar boolean := false;
begin
  begin
    if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', 'anon') <> 'authenticated' then
      return;
    end if;
    v_telas := public.app_rota_telas(
      regexp_replace(coalesce(current_setting('request.path', true), ''), '^/(rest/v1/)?', ''),
      current_setting('request.method', true));
    if v_telas is null then return; end if;
    if public.app_is_super() then return; end if;
    v_loja := public.app_loja_id();
    if v_loja is null or not exists (select 1 from public.tab_loja_liberacoes where loja_id = v_loja) then return; end if;
    select bool_and(public.app_tela_bloqueada(v_loja, t)) into v_barrar from unnest(v_telas) as t;
  exception when others then
    raise warning 'app_api_pre_request: %', sqlerrm;
    return;
  end;
  if v_barrar then
    raise exception 'Este módulo não está liberado para a sua empresa. Os registros continuam guardados.'
      using errcode = '42501';
  end if;
end $$;

-- ── Quem pode executar ──────────────────────────────────────
revoke all on function public.app_plano_inclui_tela(bigint, text) from public, anon, authenticated;
revoke all on function public.app_tela_liberada(bigint, text) from public, anon, authenticated;
revoke all on function public.app_tela_bloqueada(bigint, text) from public, anon, authenticated;
revoke all on function public.app_loja_liberacao_salvar(bigint, text, text, text, numeric, text) from public, anon;
grant execute on function public.app_loja_liberacao_salvar(bigint, text, text, text, numeric, text) to authenticated;

do $$
declare
  v_papel text;
  v_atual text;
begin
  grant execute on function public.app_api_pre_request() to public;
  foreach v_papel in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = v_papel) then
      execute format('grant execute on function public.app_api_pre_request() to %I', v_papel);
    end if;
  end loop;

  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    select split_part(c, '=', 2) into v_atual
      from pg_db_role_setting s
      join pg_roles r on r.oid = s.setrole
      cross join lateral unnest(s.setconfig) as c
     where r.rolname = 'authenticator' and c like 'pgrst.db_pre_request=%';
    if v_atual is not null and v_atual <> 'public.app_api_pre_request' then
      raise exception 'precheck 326: já existe outro pgrst.db_pre_request (%); nada foi alterado.', v_atual;
    end if;
    alter role authenticator set pgrst.db_pre_request = 'public.app_api_pre_request';
  end if;
end $$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
