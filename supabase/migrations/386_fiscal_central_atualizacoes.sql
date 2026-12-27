-- ════════════════════════════════════════════════════════════
--  386 — Central de atualizações fiscais (etapa 7A)
--  Escopo-release: prod
--
--  Guarda as publicações oficiais lidas pelo servidor (notas técnicas e atos).
--  Nada chega às lojas sem revisão: o administrador geral lê o texto oficial,
--  escreve o resumo e aprova. NÃO altera regra, imposto nem produto.
--  Aditiva e idempotente. Não altera dados existentes. A função do catálogo de
--  telas é a da 345 com a tela 'atualizacoes-fiscais' a mais (o rollback a mantém: sem a tela, a linha é inerte).
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   drop function if exists public.app_fiscal_publicacoes(bigint);
--   drop function if exists public.app_fiscal_publicacao_revisar(bigint, jsonb);
--   drop function if exists public.app_fiscal_publicacao_ciente(bigint, bigint);
--   drop function if exists public.app_fiscal_publicacoes_gravar(text, jsonb, text);
--   drop table if exists public.tab_fiscal_publicacao_ciencia, public.tab_fiscal_publicacao, public.tab_fiscal_publicacao_leitura;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create table if not exists public.tab_fiscal_publicacao (
  id           bigint generated always as identity primary key,
  chave        text not null unique,
  fonte        text not null,
  titulo       text not null,
  ementa       text,
  link         text not null check (link ~ '^https://'),
  publicado_em date,
  status       text not null default 'a_revisar' check (status in ('a_revisar', 'aprovada', 'ignorada', 'arquivada')),
  resumo       text,
  vigencia     date,
  regimes      text[] not null default '{}' check (regimes <@ array['1', '2', '3', '4']),
  modelos      text[] not null default '{}' check (modelos <@ array['nfce', 'nfe']),
  ufs          text[] not null default '{}' check (array_to_string(ufs, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'),
  revisado_por text,
  revisado_em  timestamptz,
  criado_em    timestamptz not null default now()
);
create index if not exists idx_tab_fiscal_publicacao_status on public.tab_fiscal_publicacao (status, publicado_em desc);

-- Uma linha por fonte: a tela mostra quando a leitura deu certo pela última vez.
create table if not exists public.tab_fiscal_publicacao_leitura (
  fonte      text primary key,
  lida_em    timestamptz not null default now(),
  sucesso_em timestamptz,
  erro       text,
  quantidade integer not null default 0
);

create table if not exists public.tab_fiscal_publicacao_ciencia (
  publicacao_id bigint not null references public.tab_fiscal_publicacao(id) on delete cascade,
  loja_id       bigint not null references public.tab_lojas(id) on delete cascade,
  usuario_email text,
  em            timestamptz not null default now(),
  primary key (publicacao_id, loja_id)
);

alter table public.tab_fiscal_publicacao         enable row level security;
alter table public.tab_fiscal_publicacao_leitura enable row level security;
alter table public.tab_fiscal_publicacao_ciencia enable row level security;
revoke all on table public.tab_fiscal_publicacao, public.tab_fiscal_publicacao_leitura, public.tab_fiscal_publicacao_ciencia from public, anon, authenticated;
grant select on table public.tab_fiscal_publicacao, public.tab_fiscal_publicacao_leitura, public.tab_fiscal_publicacao_ciencia to service_role;

-- ── Gravação da leitura (só o servidor) ─────────────────────
-- p_erro preenchido: registra a falha e NÃO mexe nas publicações. Na primeira leitura de uma fonte, o que tem mais de
-- 30 dias entra como 'arquivada', para o histórico antigo não virar fila de revisão. Publicação conhecida nunca é alterada.
create or replace function public.app_fiscal_publicacoes_gravar(p_fonte text, p_itens jsonb, p_erro text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_primeira boolean;
  v_novas    integer := 0;
  v_qtd      integer := case when jsonb_typeof(p_itens) = 'array' then jsonb_array_length(p_itens) else 0 end;
begin
  if coalesce(trim(p_fonte), '') = '' then return jsonb_build_object('ok', false, 'code', 'FONTE_INVALIDA'); end if;
  if p_erro is not null or v_qtd = 0 then
    insert into public.tab_fiscal_publicacao_leitura (fonte, lida_em, erro) values (p_fonte, now(), left(coalesce(p_erro, 'Nenhuma publicação reconhecida na página.'), 200))
    on conflict (fonte) do update set lida_em = now(), erro = excluded.erro;
    return jsonb_build_object('ok', true, 'novas', 0);
  end if;
  v_primeira := not exists (select 1 from public.tab_fiscal_publicacao_leitura l where l.fonte = p_fonte and l.sucesso_em is not null);
  insert into public.tab_fiscal_publicacao (chave, fonte, titulo, ementa, link, publicado_em, status)
  select distinct on (i ->> 'chave') i ->> 'chave', p_fonte, left(i ->> 'titulo', 300), nullif(left(coalesce(i ->> 'ementa', ''), 2000), ''), i ->> 'link',
         nullif(i ->> 'publicadoEm', '')::date,
         case when v_primeira and coalesce(nullif(i ->> 'publicadoEm', '')::date, date '2000-01-01') < current_date - 30 then 'arquivada' else 'a_revisar' end
    from jsonb_array_elements(p_itens) i
   where coalesce(i ->> 'chave', '') <> '' and coalesce(i ->> 'titulo', '') <> ''
   order by i ->> 'chave'
  on conflict (chave) do nothing;
  get diagnostics v_novas = row_count;
  insert into public.tab_fiscal_publicacao_leitura (fonte, lida_em, sucesso_em, erro, quantidade) values (p_fonte, now(), now(), null, v_qtd)
  on conflict (fonte) do update set lida_em = now(), sucesso_em = now(), erro = null, quantidade = excluded.quantidade;
  return jsonb_build_object('ok', true, 'novas', v_novas);
end;
$$;

-- ── Leitura pela tela ───────────────────────────────────────
-- Administrador geral vê tudo; gestor da loja vê só o que foi aprovado.
create or replace function public.app_fiscal_publicacoes(p_loja_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_super boolean := coalesce(public.app_is_super(), false);
begin
  if not v_super and (p_loja_id is null or not coalesce(public.app_pode_gerir_loja(p_loja_id), false)) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  return jsonb_build_object('ok', true, 'admin', v_super,
    'loja', (select jsonb_build_object('crt', e.crt, 'uf', e.uf, 'nfce', e.nfce_habilitada is true, 'nfe', e.nfe_habilitada is true)
               from public.loja_fiscal_emitente e where e.loja_id = p_loja_id limit 1),
    'publicacoes', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'fonte', p.fonte, 'titulo', p.titulo, 'ementa', p.ementa, 'link', p.link,
        'publicadoEm', p.publicado_em, 'status', p.status, 'resumo', p.resumo, 'vigencia', p.vigencia, 'regimes', to_jsonb(p.regimes), 'modelos', to_jsonb(p.modelos),
        'ufs', to_jsonb(p.ufs), 'ciente', c.publicacao_id is not null) || case when v_super then jsonb_build_object('revisadoPor', p.revisado_por, 'revisadoEm', p.revisado_em) else '{}'::jsonb end
        order by p.publicado_em desc nulls last, p.id desc)
      from public.tab_fiscal_publicacao p
      left join public.tab_fiscal_publicacao_ciencia c on c.publicacao_id = p.id and c.loja_id = p_loja_id
     where v_super or p.status = 'aprovada'), '[]'::jsonb),
    'leituras', coalesce((select jsonb_agg(jsonb_build_object('fonte', l.fonte, 'lidaEm', l.lida_em, 'sucessoEm', l.sucesso_em, 'comErro', l.erro is not null,
        'erro', case when v_super then l.erro end) order by l.fonte) from public.tab_fiscal_publicacao_leitura l), '[]'::jsonb));
end;
$$;

-- ── Revisão (só administrador geral) ────────────────────────
create or replace function public.app_fiscal_publicacao_revisar(p_id bigint, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_status  text := p_dados ->> 'status';
  v_resumo  text := nullif(trim(coalesce(p_dados ->> 'resumo', '')), '');
  v_regimes text[] := array(select jsonb_array_elements_text(case when jsonb_typeof(p_dados -> 'regimes') = 'array' then p_dados -> 'regimes' else '[]'::jsonb end));
  v_modelos text[] := array(select jsonb_array_elements_text(case when jsonb_typeof(p_dados -> 'modelos') = 'array' then p_dados -> 'modelos' else '[]'::jsonb end));
  v_ufs     text[] := array(select jsonb_array_elements_text(case when jsonb_typeof(p_dados -> 'ufs') = 'array' then p_dados -> 'ufs' else '[]'::jsonb end));
begin
  if not coalesce(public.app_is_super(), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  if v_status is null or v_status not in ('a_revisar', 'aprovada', 'ignorada', 'arquivada') then return jsonb_build_object('ok', false, 'code', 'ENTRADA_INVALIDA'); end if;
  if coalesce(p_dados ->> 'vigencia', '') !~ '^(\d{4}-\d{2}-\d{2})?$' or not (v_regimes <@ array['1', '2', '3', '4']) or not (v_modelos <@ array['nfce', 'nfe'])
     or array_to_string(v_ufs, ',') !~ '^([A-Z]{2}(,[A-Z]{2})*)?$' then
    return jsonb_build_object('ok', false, 'code', 'ENTRADA_INVALIDA');
  end if;
  if v_status = 'aprovada' and (length(coalesce(v_resumo, '')) < 10 or cardinality(v_regimes) = 0 or cardinality(v_modelos) = 0) then
    return jsonb_build_object('ok', false, 'code', 'REVISAO_INCOMPLETA');
  end if;
  update public.tab_fiscal_publicacao
     set status = v_status, resumo = left(v_resumo, 2000), vigencia = nullif(p_dados ->> 'vigencia', '')::date, regimes = v_regimes, modelos = v_modelos, ufs = v_ufs,
         revisado_por = public.app_caller_email(), revisado_em = now()
   where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'code', 'NAO_ENCONTRADO'); end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ── Ciência da loja ("Já li") ───────────────────────────────
create or replace function public.app_fiscal_publicacao_ciente(p_loja_id bigint, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.app_pode_gerir_loja(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  if not exists (select 1 from public.tab_fiscal_publicacao p where p.id = p_id and p.status = 'aprovada') then return jsonb_build_object('ok', false, 'code', 'NAO_ENCONTRADO'); end if;
  insert into public.tab_fiscal_publicacao_ciencia (publicacao_id, loja_id, usuario_email) values (p_id, p_loja_id, public.app_caller_email())
  on conflict (publicacao_id, loja_id) do nothing;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.app_fiscal_publicacoes_gravar(text, jsonb, text) from public, anon, authenticated;
revoke all on function public.app_fiscal_publicacoes(bigint) from public, anon;
revoke all on function public.app_fiscal_publicacao_revisar(bigint, jsonb) from public, anon;
revoke all on function public.app_fiscal_publicacao_ciente(bigint, bigint) from public, anon;
grant execute on function public.app_fiscal_publicacoes_gravar(text, jsonb, text) to service_role;
grant execute on function public.app_fiscal_publicacoes(bigint) to authenticated;
grant execute on function public.app_fiscal_publicacao_revisar(bigint, jsonb) to authenticated;
grant execute on function public.app_fiscal_publicacao_ciente(bigint, bigint) to authenticated;

-- ── Catálogo de telas ───────────────────────────────────────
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
    ('cardapioext', 'delivery'), ('entregadores', 'delivery'), ('ifood', 'delivery'),
    ('crm', 'clientes'), ('fidelidade', 'clientes'), ('promocoes', 'clientes'), ('cupons', 'clientes'),
    ('financeiro', 'financeiro'), ('lancamentos', 'financeiro'), ('contas-receber', 'financeiro'), ('contas-pagar', 'financeiro'), ('convenio', 'financeiro'),
    ('painel-fiscal', 'fiscal'), ('monitor-sefaz', 'fiscal'), ('atualizacoes-fiscais', 'fiscal'), ('notas-fiscais', 'fiscal'), ('vendas-sem-nota', 'fiscal'), ('cancelamento-nfce', 'fiscal'), ('cancelamento-nfe', 'fiscal'),
    ('xmls-fiscais', 'fiscal'), ('dados-fiscais-empresa', 'fiscal'), ('emissao-fiscal', 'fiscal'), ('config-fiscal', 'fiscal'), ('tributos-ibpt', 'fiscal'),
    ('testes-fiscais', 'fiscal'), ('fiscal', 'fiscal'), ('como-funciona-fiscal', 'fiscal'),
    ('users', 'administracao'), ('cargos', 'administracao'), ('access', 'administracao'), ('link', 'administracao'),
    ('auditoria', 'administracao'), ('versoes', 'administracao')
$$;

notify pgrst, 'reload schema';
