-- ════════════════════════════════════════════════════════════
--  401 — Conferência cega da tesouraria e correção da forma de pagamento
--
--  Escopo-release: prod
--
--  Antes: a conferência mostrava o valor do caixa antes de a tesouraria contar e gravava só
--  "conferido", sem o que foi contado. Venda finalizada com a forma errada (Pix no lugar do cartão)
--  não tinha conserto: era estornar e lançar de novo.
--
--  Agora:
--   * a tesouraria conta às cegas, por forma de pagamento. A contagem é gravada antes de o sistema
--     mostrar o esperado e o que o operador informou. Recontar grava outra contagem; nenhuma some;
--   * com o resultado na tela, a forma errada de uma venda pode ser corrigida, se a empresa permitir
--     (nasce desligado) e com motivo. O total da venda não muda. A correção acerta o pagamento, o
--     pedido, o histórico da venda e o caixa, e fica registrada: de, para, valor, motivo, quem e
--     quando. O registro não é alterado nem apagado;
--   * concluir com diferença exige justificativa. Reabrir uma conferência exige motivo;
--   * a empresa decide, em Parâmetros do caixa, se os valores de um caixa ainda não conferido podem ser
--     vistos no Histórico de Caixas (nasce em Não);
--   * a situação da tesouraria só muda por estas funções. Antes, quem opera o caixa podia marcar o
--     próprio caixa como conferido pela API.
--
--  Não corrige: convênio, pontos, iFood, venda estornada, venda com parte recebida em outro caixa
--  ou com troco descontado de pagamento parcial, e caixa já conferido. A nota fiscal já autorizada não muda; a tela avisa.
--  O fechamento do operador (contado, esperado e diferença do dia) não é reescrito.
--
--  Acesso: painel administrativo, a mesma regra do Financeiro (390). Decisão do Marco em 27/12/2026.
--  Requer 218, 225, 226, 278, 324, 360, 379 e 390; idempotente. Vale com ou sem as 393 a 396.
--  Ordem: esta migration e, em seguida, o app. App antigo com ela não registra a conferência.
--  Desfazer: bloco "Rollback" no fim (as tabelas e as colunas ficam, com o que já foi gravado).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_pp_financeiro_pode(bigint)') is null or to_regprocedure('public.app_pp_quem_chama()') is null
     or to_regprocedure('public.app_pp_parcelas_no_caixa(bigint,jsonb,numeric)') is null
     or to_regprocedure('public.app_pp_notas_dos_pedidos(bigint,text[])') is null
     or to_regclass('public.tab_venda') is null or to_regclass('public.tab_venda_estorno') is null
     or to_regclass('public.tab_conta_parciais') is null or to_regclass('public.tab_pdvs') is null or to_regclass('public.tab_operadores_caixa') is null
     or to_regprocedure('public.app_pp_caixa_fechado_imutavel()') is null or to_regprocedure('public.app_pp_caixa_pode_gravar(bigint)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_caixas' and column_name = 'proximo_fundo_troco') then
    raise exception 'precheck 401: aplique antes as migrations 218, 225, 226, 278, 324, 360, 379 e 390. Nada foi alterado.';
  end if;
end;
$pre$;

alter table public.tab_lojas add column if not exists permitir_corrigir_forma boolean not null default false;
comment on column public.tab_lojas.permitir_corrigir_forma is 'A gestão pode corrigir a forma de pagamento de venda finalizada (401).';
alter table public.tab_lojas add column if not exists mostrar_valores_a_conferir boolean not null default false;
comment on column public.tab_lojas.mostrar_valores_a_conferir is 'O Histórico de Caixas pode mostrar os valores antes da conferência da tesouraria (401).';
alter table public.tab_caixas add column if not exists tesouraria_justificativa text;
alter table public.tab_caixas add column if not exists tesouraria_resultado jsonb;  -- esperado e contado no momento da conclusão

create table if not exists public.tab_tesouraria_contagem (
  id           bigint generated always as identity primary key,
  loja_id      bigint not null references public.tab_lojas(id) on delete restrict,
  caixa_id     bigint not null references public.tab_caixas(id) on delete restrict,
  chave        uuid not null,
  numero       integer not null,
  contado      jsonb not null,   -- {"Dinheiro": 540, "PIX": 2380.4}
  esperado     jsonb not null,   -- o do sistema no momento da contagem
  usuario_id   bigint,
  usuario_nome text,
  criado_em    timestamptz not null default now(),
  constraint uq_tesouraria_contagem_chave unique (caixa_id, chave),
  constraint uq_tesouraria_contagem_numero unique (caixa_id, numero)
);

create table if not exists public.tab_pagamento_correcao (
  id             bigint generated always as identity primary key,
  loja_id        bigint not null references public.tab_lojas(id) on delete restrict,
  pagamento_id   bigint not null,
  venda_id       bigint,
  caixa_id       bigint,
  caixa_mov_id   bigint,
  posicao        integer not null,   -- parcela do pagamento
  forma_anterior text not null,
  forma_nova     text not null,
  valor          numeric(14,2) not null,
  motivo         text not null,
  notas          jsonb not null default '[]'::jsonb,  -- notas da venda no momento da correção
  antes          jsonb not null,     -- parcelas e troco como estavam
  usuario_id     bigint,
  usuario_nome   text,
  criado_em      timestamptz not null default now()
);
create index if not exists idx_pagamento_correcao_loja on public.tab_pagamento_correcao (loja_id, criado_em desc, id desc);
create index if not exists idx_pagamento_correcao_caixa on public.tab_pagamento_correcao (caixa_id);
create index if not exists idx_pagamento_correcao_pagamento on public.tab_pagamento_correcao (pagamento_id);
create index if not exists idx_pagamentos_loja_criado on public.tab_pagamentos (loja_id, criado_em);
create index if not exists idx_caixa_mov_loja_criado on public.tab_caixa_mov (loja_id, criado_em);

alter table public.tab_tesouraria_contagem enable row level security;
alter table public.tab_pagamento_correcao enable row level security;
revoke all on table public.tab_tesouraria_contagem, public.tab_pagamento_correcao from public, anon, authenticated;

create or replace function public.app_pp_registro_imutavel()
returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'registro_nao_se_altera';
end;
$$;
revoke all on function public.app_pp_registro_imutavel() from public, anon, authenticated;
drop trigger if exists trg_tesouraria_contagem_imutavel on public.tab_tesouraria_contagem;
create trigger trg_tesouraria_contagem_imutavel before update or delete on public.tab_tesouraria_contagem
  for each row execute function public.app_pp_registro_imutavel();
drop trigger if exists trg_pagamento_correcao_imutavel on public.tab_pagamento_correcao;
create trigger trg_pagamento_correcao_imutavel before update or delete on public.tab_pagamento_correcao
  for each row execute function public.app_pp_registro_imutavel();

-- O histórico da venda (225) continua imutável, menos a forma, e só durante a correção deste pagamento.
create or replace function public.app_pp_venda_imutavel()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'tab_venda' then
    if current_setting('pp.corrige_forma', true) = to_jsonb(old) ->> 'pagamento_id'
       and (to_jsonb(new) - 'formas' - 'troco') = (to_jsonb(old) - 'formas' - 'troco') then
      return new;
    end if;
  end if;
  raise exception 'registro_de_venda_nao_se_altera';
end;
$$;

-- Vale só para a chamada direta do app (current_user é o da API); as funções abaixo seguem livres.
create or replace function public.app_pp_tesouraria_so_pela_funcao()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'INSERT' then
    new.tesouraria_status := 'pendente'; new.tesouraria_conferido_por := null; new.tesouraria_conferido_em := null;
    new.tesouraria_justificativa := null; new.tesouraria_resultado := null; new.proximo_fundo_troco := null;
  elsif (new.tesouraria_status, new.tesouraria_conferido_por, new.tesouraria_conferido_em, new.tesouraria_justificativa, new.tesouraria_resultado, new.proximo_fundo_troco)
        is distinct from (old.tesouraria_status, old.tesouraria_conferido_por, old.tesouraria_conferido_em, old.tesouraria_justificativa, old.tesouraria_resultado, old.proximo_fundo_troco) then
    raise exception 'tesouraria_so_pela_funcao';
  end if;
  return new;
end;
$$;
revoke all on function public.app_pp_tesouraria_so_pela_funcao() from public, anon, authenticated;
drop trigger if exists tg_caixa_a_tesouraria on public.tab_caixas;
create trigger tg_caixa_a_tesouraria before insert or update on public.tab_caixas
  for each row execute function public.app_pp_tesouraria_so_pela_funcao();

-- ── Leituras internas ──

-- Nome da linha do dinheiro: o do cadastro, para a contagem e o sistema usarem o mesmo.
create or replace function public.app_pp_forma_da_gaveta(p_loja_id bigint)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select btrim(f.nome) from public.tab_formas_pagamento f
                    where (f.loja_id = p_loja_id or f.loja_id is null) and (f.tipo = 'dinheiro' or f.nome ~* 'dinheiro') and btrim(f.nome) <> ''
                    order by f.ativo is false, f.tipo = 'dinheiro' desc, lower(btrim(f.nome)) = 'dinheiro' desc, f.loja_id is null, f.id limit 1), 'Dinheiro');
$$;
revoke all on function public.app_pp_forma_da_gaveta(bigint) from public, anon, authenticated;

-- Junta toda forma de dinheiro na linha da gaveta: só há uma gaveta para contar.
create or replace function public.app_pp_junta_dinheiro(p_loja_id bigint, p_valores jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(t.forma, t.valor), '{}'::jsonb)
    from (select case when btrim(e.key) ~* 'dinheiro' then g.nome else btrim(e.key) end as forma, round(sum(public.app_pp_numero(e.value)), 2) as valor
            from jsonb_each(case when jsonb_typeof(p_valores) = 'object' then p_valores else '{}'::jsonb end) e
            cross join (select public.app_pp_forma_da_gaveta(p_loja_id) as nome) g group by 1) t;
$$;
revoke all on function public.app_pp_junta_dinheiro(bigint, jsonb) from public, anon, authenticated;

-- Quanto o sistema espera de cada forma: a mesma conta da tela do caixa (src/lib/caixaResumo.js). A abertura, os
-- suprimentos e as sangrias entram no dinheiro. Forma que só devolveu neste caixa (estorno de venda de outro dia)
-- espera zero: não há comprovante negativo para contar.
create or replace function public.app_pp_caixa_por_forma(p_caixa_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  with c as (
    select x.id, x.loja_id, coalesce(x.valor_abertura, 0) as abertura, public.app_pp_forma_da_gaveta(x.loja_id) as gaveta from public.tab_caixas x where x.id = p_caixa_id
  ), tudo as (
    select coalesce(nullif(btrim(split_part(regexp_replace(coalesce(m.descricao, ''), '^(Venda|Estorno)\s*', '', 'i'), ' · ', 1)), ''), '—') as forma,
           case when m.tipo = 'estorno' then -m.valor else m.valor end as valor
      from public.tab_caixa_mov m where m.caixa_id = p_caixa_id and m.tipo in ('venda', 'estorno')
    union all select c.gaveta, c.abertura from c
    union all select c.gaveta, case m.tipo when 'suprimento' then m.valor else -m.valor end
      from c join public.tab_caixa_mov m on m.caixa_id = c.id and m.tipo in ('suprimento', 'sangria')
  )
  select coalesce(jsonb_object_agg(t.forma, t.valor), '{}'::jsonb)
    from (select case when x.forma ~* 'dinheiro' then c.gaveta else x.forma end as forma,
                 case when bool_or(x.forma ~* 'dinheiro' or x.forma = c.gaveta) then round(sum(x.valor), 2) else greatest(0, round(sum(x.valor), 2)) end as valor
            from tudo x cross join c group by 1) t;
$$;
revoke all on function public.app_pp_caixa_por_forma(bigint) from public, anon, authenticated;

-- As parcelas de um pagamento ligadas ao lançamento do caixa. O fechamento grava os dois na mesma transação
-- (mesmo criado_em) e na mesma ordem. "motivo" diz por que a parcela não pode ser corrigida.
create or replace function public.app_pp_parcelas_do_pagamento(p_pagamento_id bigint)
returns table (posicao integer, forma text, valor numeric, caixa_id bigint, caixa_mov_id bigint, motivo text)
language sql stable security definer set search_path = public as $$
  with g as (
    select x.* from public.tab_pagamentos x where x.id = p_pagamento_id and jsonb_typeof(x.detalhes) = 'array'
  ), movs as (
    select m.id, m.caixa_id, m.valor, m.descricao,
           btrim(split_part(regexp_replace(coalesce(m.descricao, ''), '^Venda\s*', '', 'i'), ' · ', 1)) as forma,
           row_number() over (order by m.id) as n
      from g join public.tab_caixa_mov m on m.loja_id = g.loja_id and m.criado_em = g.criado_em and m.tipo = 'venda' and m.valor > 0
  ), parc as (
    select c.posicao::integer as posicao, btrim(c.forma) as forma, c.valor, row_number() over (order by c.posicao) as n
      from g cross join lateral public.app_pp_parcelas_no_caixa(g.loja_id, g.detalhes, g.troco) c where c.valor > 0
  ), bate as (
    select (select count(*) from movs) = (select count(*) from parc)
           and not exists (select 1 from parc p join movs m using (n) where m.forma <> p.forma) as ok
  )
  select p.posicao, p.forma, coalesce(m.valor, p.valor), m.caixa_id, m.id,
         case
           when exists (select 1 from g join public.tab_venda_estorno e on e.pagamento_id = g.id) then 'venda_estornada'
           when not b.ok or m.id is null then 'venda_sem_ligacao_com_o_caixa'
           when m.descricao like '% · iFood%' then 'forma_do_ifood'
           when p.forma ~* 'pontos' then 'forma_pontos'
           when exists (select 1 from g join public.tab_formas_pagamento f on (f.loja_id = g.loja_id or f.loja_id is null)
                         where btrim(f.nome) = p.forma and f.tipo = 'convenio') then 'forma_convenio'
           -- Há título a receber, mas nenhuma parcela aparece hoje como convênio (forma renomeada, excluída ou de outro
           -- tipo): sem saber qual foi, nenhuma muda.
           when exists (select 1 from g join public.tab_lancamentos l on l.pagamento_id = g.id and l.empresa_convenio_id is not null and l.status <> 'cancelado')
                and not exists (select 1 from g join public.tab_formas_pagamento f on (f.loja_id = g.loja_id or f.loja_id is null) and f.tipo = 'convenio'
                                 where btrim(f.nome) in (select x.forma from parc x)) then 'forma_convenio'
           when exists (select 1 from g join public.tab_caixa_mov x on x.loja_id = g.loja_id and x.criado_em = g.criado_em
                         where x.tipo = 'venda' and x.valor < 0) then 'recebida_em_outro_caixa'
           -- O troco do fechamento foi descontado do que outra pessoa pagou antes (324): mudar a forma levaria o valor dela.
           when exists (select 1 from (select k.valor, row_number() over (order by k.id) as n from g join public.tab_conta_parciais k on k.loja_id = g.loja_id and k.pagamento_id = g.id
                                        where k.estornado_em is null) k left join parc x on x.posicao = k.n where x.valor is distinct from k.valor) then 'troco_em_pagamento_parcial'
         end
    from parc p cross join bate b left join movs m on m.n = p.n and b.ok
   order by p.posicao;
$$;
revoke all on function public.app_pp_parcelas_do_pagamento(bigint) from public, anon, authenticated;

create or replace function public.app_pp_correcao_json(k public.tab_pagamento_correcao)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', k.id, 'pagamentoId', k.pagamento_id, 'vendaId', k.venda_id, 'caixaId', k.caixa_id, 'de', k.forma_anterior, 'para', k.forma_nova,
    'valor', k.valor, 'motivo', k.motivo, 'por', k.usuario_nome, 'quando', k.criado_em,
    'comNota', exists (select 1 from jsonb_array_elements(k.notas) n where n ->> 'status' in ('reservado', 'assinado', 'enviado', 'autorizado', 'contingencia', 'erro')),
    'referencia', (select to_jsonb(g) ->> 'referencia' from public.tab_pagamentos g where g.id = k.pagamento_id),
    'mesa', (select g.mesa from public.tab_pagamentos g where g.id = k.pagamento_id));
$$;
revoke all on function public.app_pp_correcao_json(public.tab_pagamento_correcao) from public, anon, authenticated;

-- Trava o caixa e confere o acesso. Caixa de outra empresa responde igual a caixa inexistente.
create or replace function public.app_pp_tesouraria_caixa(p_caixa_id bigint)
returns public.tab_caixas language plpgsql security definer set search_path = public as $$
declare c public.tab_caixas%rowtype;
begin
  select * into c from public.tab_caixas x where x.id = p_caixa_id;
  if not found or c.loja_id is null or not coalesce(public.app_pp_financeiro_pode(c.loja_id), false) then raise exception 'tesouraria_caixa_nao_encontrado'; end if;
  select * into c from public.tab_caixas x where x.id = p_caixa_id for update;
  return c;
end;
$$;
revoke all on function public.app_pp_tesouraria_caixa(bigint) from public, anon, authenticated;

-- Tudo do caixa, com os valores. Só depois da contagem.
create or replace function public.app_pp_tesouraria_json(p_caixa_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c          public.tab_caixas%rowtype;
  u          public.tab_tesouraria_contagem%rowtype;
  v_esperado jsonb;
  v_informado jsonb;
  v_contado  jsonb;
begin
  select * into c from public.tab_caixas x where x.id = p_caixa_id;
  select * into u from public.tab_tesouraria_contagem x where x.caixa_id = c.id order by x.numero desc limit 1;
  v_esperado := public.app_pp_caixa_por_forma(c.id);
  v_contado := public.app_pp_junta_dinheiro(c.loja_id, u.contado);
  v_informado := public.app_pp_junta_dinheiro(c.loja_id, case when jsonb_typeof(c.valores_informados) = 'object' then c.valores_informados else jsonb_build_object('Dinheiro', c.valor_fechamento) end);
  return jsonb_build_object(
    'caixaId', c.id, 'codigo', c.codigo_conferencia, 'situacao', c.tesouraria_status, 'contagens', coalesce(u.numero, 0),
    'proximoFundo', c.proximo_fundo_troco, 'justificativa', c.tesouraria_justificativa, 'conferidoEm', c.tesouraria_conferido_em,
    'conferidoPor', (select x.nome from public.tab_usuarios x where x.id = c.tesouraria_conferido_por),
    'permiteCorrigir', (select l.permitir_corrigir_forma from public.tab_lojas l where l.id = c.loja_id),
    'formas', coalesce((
      select jsonb_agg(jsonb_build_object('forma', f.forma, 'esperado', coalesce((v_esperado ->> f.forma)::numeric, 0),
               'informado', (v_informado ->> f.forma)::numeric, 'contado', case when u.id is not null then coalesce((v_contado ->> f.forma)::numeric, 0) end)
             order by f.forma !~* 'dinheiro', f.forma)
        from (select jsonb_object_keys(v_esperado) as forma union select jsonb_object_keys(v_contado) union select jsonb_object_keys(v_informado)) f
       where coalesce((v_esperado ->> f.forma)::numeric, 0) <> 0 or coalesce((v_contado ->> f.forma)::numeric, 0) <> 0 or coalesce((v_informado ->> f.forma)::numeric, 0) <> 0), '[]'::jsonb),
    'historicoDeContagens', coalesce((select jsonb_agg(jsonb_build_object('numero', x.numero, 'por', x.usuario_nome, 'quando', x.criado_em, 'contado', x.contado) order by x.numero)
                                        from public.tab_tesouraria_contagem x where x.caixa_id = c.id), '[]'::jsonb),
    'vendas', coalesce((
      select jsonb_agg(jsonb_build_object('pagamentoId', g.id, 'referencia', to_jsonb(g) ->> 'referencia', 'quando', g.criado_em, 'mesa', g.mesa, 'total', g.total,
               'comNota', exists (select 1 from jsonb_array_elements(public.app_pp_notas_dos_pedidos(c.loja_id,
                    array(select jsonb_array_elements_text(case when jsonb_typeof(g.composicao -> 'pedidos') = 'array' then g.composicao -> 'pedidos' else '[]'::jsonb end)))) n where n ->> 'status' in ('reservado', 'assinado', 'enviado', 'autorizado', 'contingencia', 'erro')),
               'parcelas', (select jsonb_agg(jsonb_build_object('posicao', p.posicao, 'forma', p.forma, 'valor', p.valor, 'motivo', p.motivo) order by p.posicao)
                              from public.app_pp_parcelas_do_pagamento(g.id) p)) order by g.criado_em desc, g.id desc)
        from public.tab_pagamentos g
       where g.loja_id = c.loja_id
         and g.criado_em in (select m.criado_em from public.tab_caixa_mov m where m.caixa_id = c.id and m.tipo = 'venda' and m.valor > 0)), '[]'::jsonb),
    'estornos', (select coalesce(sum(m.valor), 0) from public.tab_caixa_mov m where m.caixa_id = c.id and m.tipo = 'estorno'),
    'semLigacao', (select count(distinct m.criado_em) from public.tab_caixa_mov m where m.caixa_id = c.id and m.tipo = 'venda' and m.valor > 0
                      and not exists (select 1 from public.tab_pagamentos g where g.loja_id = c.loja_id and g.criado_em = m.criado_em)),
    'correcoes', coalesce((select jsonb_agg(public.app_pp_correcao_json(k) order by k.id desc) from public.tab_pagamento_correcao k where k.caixa_id = c.id), '[]'::jsonb));
end;
$$;
revoke all on function public.app_pp_tesouraria_json(bigint) from public, anon, authenticated;

create or replace function public.app_pp_tesouraria_auditar(c public.tab_caixas, p_acao text, p_dados jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  -- Toda gravação da tesouraria passa por aqui: na manutenção do banco, nada é gravado.
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;
  insert into public.tab_auditoria (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
  values (c.loja_id, v_u.id, v_u.nome, v_u.email, p_acao, 'caixa', c.id, p_dados, 'alto', 'servidor');
end;
$$;
revoke all on function public.app_pp_tesouraria_auditar(public.tab_caixas, text, jsonb) from public, anon, authenticated;

-- ── Funções da tela ──

-- Caixas a conferir, sem nenhum valor: a tela não tem como mostrar o que a pessoa vai contar.
create or replace function public.app_tesouraria_caixas(p_loja_id bigint, p_conferidos boolean default false, p_limite integer default 60)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'permiteCorrigir', (select l.permitir_corrigir_forma from public.tab_lojas l where l.id = p_loja_id),
    'pendentes', (select count(*) from public.tab_caixas c where c.loja_id = p_loja_id and c.status = 'fechado' and c.tesouraria_status is distinct from 'conferido'),
    'caixas', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo_conferencia, 'abertoEm', c.aberto_em, 'fechadoEm', c.fechado_em,
               'pdv', (select d.nome from public.tab_pdvs d where d.id = c.pdv_id),
               'operador', coalesce((select o.nome from public.tab_operadores_caixa o where o.id = coalesce(c.operador_fechamento_id, c.operador_abertura_id)),
                                    (select u.nome from public.tab_usuarios u where u.id = c.fechado_por)),
               'contagens', (select count(*) from public.tab_tesouraria_contagem t where t.caixa_id = c.id),
               'conferidoEm', c.tesouraria_conferido_em, 'conferidoPor', (select u.nome from public.tab_usuarios u where u.id = c.tesouraria_conferido_por),
               'resultado', case when c.tesouraria_status = 'conferido' then c.tesouraria_resultado end,
               'formas', case when c.tesouraria_status is distinct from 'conferido' then (
                 select jsonb_agg(f.nome order by f.nome <> public.app_pp_forma_da_gaveta(p_loja_id), f.nome)
                   from (select btrim(x.nome) as nome from public.tab_formas_pagamento x where (x.loja_id = p_loja_id or x.loja_id is null) and x.ativo is not false and x.nome !~* 'pontos|dinheiro'
                         union select k from jsonb_object_keys(public.app_pp_caixa_por_forma(c.id)) k) f where f.nome <> '') end)
             order by c.fechado_em desc nulls last, c.id desc)
        from (select * from public.tab_caixas x
               where x.loja_id = p_loja_id and x.status = 'fechado' and (x.tesouraria_status = 'conferido') = coalesce(p_conferidos, false)
               order by x.fechado_em desc nulls last, x.id desc limit least(greatest(coalesce(p_limite, 60), 1), 200)) c), '[]'::jsonb));
end;
$$;
revoke all on function public.app_tesouraria_caixas(bigint, boolean, integer) from public, anon;
grant execute on function public.app_tesouraria_caixas(bigint, boolean, integer) to authenticated;

-- Grava a contagem e só então devolve o resultado.
create or replace function public.app_tesouraria_contar(p_caixa_id bigint, p_chave uuid, p_contado jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c   public.tab_caixas%rowtype := public.app_pp_tesouraria_caixa(p_caixa_id);
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_n integer;
begin
  if c.status is distinct from 'fechado' then raise exception 'tesouraria_caixa_aberto'; end if;
  if p_chave is null or p_contado is null or jsonb_typeof(p_contado) <> 'object' or length(p_contado::text) > 10000 then raise exception 'tesouraria_contagem_invalida'; end if;
  if exists (select 1 from public.tab_tesouraria_contagem t where t.caixa_id = c.id and t.chave = p_chave) then
    -- A resposta se perdeu e a pessoa mudou um valor: a primeira contagem já está gravada.
    if not exists (select 1 from public.tab_tesouraria_contagem t where t.caixa_id = c.id and t.chave = p_chave and t.contado = p_contado) then raise exception 'tesouraria_contagem_ja_gravada'; end if;
    return public.app_pp_tesouraria_json(c.id);
  end if;
  if c.tesouraria_status = 'conferido' then raise exception 'tesouraria_ja_conferida'; end if;
  if p_contado = '{}'::jsonb or exists (
       select 1 from jsonb_each(p_contado) e
        where btrim(e.key) = '' or case when jsonb_typeof(e.value) <> 'number' then true
              else (e.value #>> '{}')::numeric < 0 or (e.value #>> '{}')::numeric > 99999999.99 or (e.value #>> '{}')::numeric <> round((e.value #>> '{}')::numeric, 2) end) then
    raise exception 'tesouraria_contagem_invalida';
  end if;
  select coalesce(max(t.numero), 0) + 1 into v_n from public.tab_tesouraria_contagem t where t.caixa_id = c.id;
  insert into public.tab_tesouraria_contagem (loja_id, caixa_id, chave, numero, contado, esperado, usuario_id, usuario_nome)
  values (c.loja_id, c.id, p_chave, v_n, p_contado, public.app_pp_caixa_por_forma(c.id), v_u.id, v_u.nome);
  perform public.app_pp_tesouraria_auditar(c, 'tesouraria_contar', jsonb_build_object('contagem', v_n, 'contado', p_contado));
  return public.app_pp_tesouraria_json(c.id);
end;
$$;
revoke all on function public.app_tesouraria_contar(bigint, uuid, jsonb) from public, anon;
grant execute on function public.app_tesouraria_contar(bigint, uuid, jsonb) to authenticated;

create or replace function public.app_tesouraria_resultado(p_caixa_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.tab_caixas%rowtype := public.app_pp_tesouraria_caixa(p_caixa_id);
begin
  if c.tesouraria_status is distinct from 'conferido' and not exists (select 1 from public.tab_tesouraria_contagem t where t.caixa_id = c.id) then
    raise exception 'tesouraria_conte_antes';
  end if;
  return public.app_pp_tesouraria_json(c.id);
end;
$$;
revoke all on function public.app_tesouraria_resultado(bigint) from public, anon;
grant execute on function public.app_tesouraria_resultado(bigint) to authenticated;

create or replace function public.app_tesouraria_concluir(p_caixa_id bigint, p_contagem integer, p_proximo_fundo numeric, p_justificativa text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c          public.tab_caixas%rowtype := public.app_pp_tesouraria_caixa(p_caixa_id);
  v_u        public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_contado  jsonb;
  v_numero   integer;
  v_esperado jsonb;
  v_just     text := nullif(left(btrim(coalesce(p_justificativa, '')), 300), '');
  v_res      jsonb;
begin
  if c.status is distinct from 'fechado' then raise exception 'tesouraria_caixa_aberto'; end if;
  if c.tesouraria_status = 'conferido' then raise exception 'tesouraria_ja_conferida'; end if;
  select public.app_pp_junta_dinheiro(c.loja_id, t.contado), t.numero into v_contado, v_numero from public.tab_tesouraria_contagem t where t.caixa_id = c.id order by t.numero desc limit 1;
  if v_contado is null then raise exception 'tesouraria_conte_antes'; end if;
  if v_numero is distinct from p_contagem then raise exception 'tesouraria_contagem_mudou'; end if;  -- outra pessoa contou depois
  if p_proximo_fundo is not null and (p_proximo_fundo < 0 or p_proximo_fundo > 99999999.99 or p_proximo_fundo <> round(p_proximo_fundo, 2)) then raise exception 'tesouraria_fundo_invalido'; end if;
  v_esperado := public.app_pp_caixa_por_forma(c.id);
  if exists (select 1 from (select jsonb_object_keys(v_esperado) as forma union select jsonb_object_keys(v_contado)) f
              where coalesce((v_esperado ->> f.forma)::numeric, 0) <> coalesce((v_contado ->> f.forma)::numeric, 0))
     and length(regexp_replace(coalesce(v_just, ''), '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then
    raise exception 'tesouraria_justifique_a_diferenca';
  end if;
  v_res := jsonb_build_object('esperado', v_esperado, 'contado', v_contado,
    'diferenca', (select coalesce(sum(e.value::numeric), 0) from jsonb_each_text(v_contado) e) - (select coalesce(sum(e.value::numeric), 0) from jsonb_each_text(v_esperado) e),
    -- Sobra em uma forma e falta em outra somam zero: a tela mostra que mesmo assim não bateu.
    'bateu', not exists (select 1 from (select jsonb_object_keys(v_esperado) as forma union select jsonb_object_keys(v_contado)) f
                          where coalesce((v_esperado ->> f.forma)::numeric, 0) <> coalesce((v_contado ->> f.forma)::numeric, 0)));
  update public.tab_caixas set tesouraria_status = 'conferido', tesouraria_conferido_por = v_u.id, tesouraria_conferido_em = now(),
         proximo_fundo_troco = p_proximo_fundo, tesouraria_justificativa = v_just, tesouraria_resultado = v_res where id = c.id;
  perform public.app_pp_tesouraria_auditar(c, 'conferir_tesouraria', v_res || jsonb_build_object('proximoFundoTroco', p_proximo_fundo, 'justificativa', v_just));
  return public.app_pp_tesouraria_json(c.id);
end;
$$;
revoke all on function public.app_tesouraria_concluir(bigint, integer, numeric, text) from public, anon;
grant execute on function public.app_tesouraria_concluir(bigint, integer, numeric, text) to authenticated;

create or replace function public.app_tesouraria_reabrir(p_caixa_id bigint, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.tab_caixas%rowtype := public.app_pp_tesouraria_caixa(p_caixa_id);
begin
  if c.tesouraria_status is distinct from 'conferido' then raise exception 'tesouraria_nao_conferida'; end if;
  if length(regexp_replace(coalesce(p_motivo, ''), '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then raise exception 'tesouraria_motivo_obrigatorio'; end if;
  update public.tab_caixas set tesouraria_status = 'pendente', tesouraria_conferido_por = null, tesouraria_conferido_em = null,
         tesouraria_justificativa = null, tesouraria_resultado = null where id = c.id;
  perform public.app_pp_tesouraria_auditar(c, 'reabrir_tesouraria', jsonb_build_object('motivo', left(btrim(p_motivo), 300), 'resultadoAnterior', c.tesouraria_resultado,
    'justificativaAnterior', c.tesouraria_justificativa, 'conferidoPor', c.tesouraria_conferido_por, 'conferidoEm', c.tesouraria_conferido_em));
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.app_tesouraria_reabrir(bigint, text) from public, anon;
grant execute on function public.app_tesouraria_reabrir(bigint, text) to authenticated;

-- Regras da empresa, para quem opera ou confere o caixa. Não traz valor de caixa.
create or replace function public.app_tesouraria_regras(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_confere boolean := p_loja_id is not null and coalesce(public.app_pp_financeiro_pode(p_loja_id), false);
begin
  if p_loja_id is null or not (v_confere or coalesce(public.app_pp_caixa_pode_gravar(p_loja_id), false)) then raise exception 'forbidden'; end if;
  return (select jsonb_build_object('confere', v_confere, 'corrigirForma', l.permitir_corrigir_forma, 'mostrarValores', l.mostrar_valores_a_conferir) from public.tab_lojas l where l.id = p_loja_id);
end;
$$;
revoke all on function public.app_tesouraria_regras(bigint) from public, anon;
grant execute on function public.app_tesouraria_regras(bigint) to authenticated;

create or replace function public.app_tesouraria_definir_regra(p_loja_id bigint, p_regra text, p_ligada boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u     public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  l       public.tab_lojas%rowtype;
  v_antes boolean;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  if p_ligada is null or p_regra is null or p_regra not in ('corrigirForma', 'mostrarValores') then raise exception 'tesouraria_regra_invalida'; end if;
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;
  select * into l from public.tab_lojas x where x.id = p_loja_id for update;
  v_antes := case p_regra when 'corrigirForma' then l.permitir_corrigir_forma else l.mostrar_valores_a_conferir end;
  if v_antes is distinct from p_ligada then
    update public.tab_lojas set
      permitir_corrigir_forma    = case when p_regra = 'corrigirForma' then p_ligada else permitir_corrigir_forma end,
      mostrar_valores_a_conferir = case when p_regra = 'mostrarValores' then p_ligada else mostrar_valores_a_conferir end
     where id = p_loja_id;
    insert into public.tab_auditoria (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
    values (p_loja_id, v_u.id, v_u.nome, v_u.email, 'regra_da_tesouraria', 'loja', p_loja_id, jsonb_build_object('regra', p_regra, 'antes', v_antes, 'depois', p_ligada), 'alto', 'servidor');
  end if;
  return public.app_tesouraria_regras(p_loja_id);
end;
$$;
revoke all on function public.app_tesouraria_definir_regra(bigint, text, boolean) from public, anon;
grant execute on function public.app_tesouraria_definir_regra(bigint, text, boolean) to authenticated;

-- Corrige a forma de uma parcela. O valor e o total não mudam. p_forma_atual é a que a pessoa viu na tela.
create or replace function public.app_pagamento_corrigir_forma(p_pagamento_id bigint, p_posicao integer, p_forma_atual text, p_forma_id bigint, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u      public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  g        public.tab_pagamentos%rowtype;
  v        public.tab_venda%rowtype;
  c        public.tab_caixas%rowtype;
  p        record;
  v_nova   text;
  v_motivo text := left(btrim(coalesce(p_motivo, '')), 300);
  v_ids    text[];
  v_det    jsonb;
  v_antes  jsonb;
  v_notas  jsonb;
  v_texto  text;
  v_id     bigint;
begin
  select * into g from public.tab_pagamentos x where x.id = p_pagamento_id;
  if not found or g.loja_id is null or not coalesce(public.app_pp_financeiro_pode(g.loja_id), false) then raise exception 'correcao_venda_nao_encontrada'; end if;
  if not coalesce((select l.permitir_corrigir_forma from public.tab_lojas l where l.id = g.loja_id), false) then raise exception 'correcao_desligada'; end if;
  if length(regexp_replace(v_motivo, '[\s\u00a0\u2000-\u200f\u2028\u2029\u202f\u2060\u3000\ufeff]', '', 'g')) < 5 then raise exception 'correcao_motivo_obrigatorio'; end if;
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;

  -- Mesma ordem de travas do estorno (226): venda, pedidos, caixa.
  select * into v from public.tab_venda x where x.pagamento_id = g.id and x.loja_id = g.loja_id for update;
  select coalesce(array_agg(x), '{}') into v_ids from jsonb_array_elements_text(case when jsonb_typeof(g.composicao -> 'pedidos') = 'array' then g.composicao -> 'pedidos' else '[]'::jsonb end) x;
  perform 1 from public.tab_pedidos o where o.id = any(v_ids) and o.loja_id = g.loja_id order by o.id for update;
  select * into c from public.tab_caixas x
   where x.id = (select d.caixa_id from public.app_pp_parcelas_do_pagamento(g.id) d where d.posicao = p_posicao) for update;
  select * into g from public.tab_pagamentos x where x.id = g.id for update;

  select * into p from public.app_pp_parcelas_do_pagamento(g.id) d where d.posicao = p_posicao;
  if not found then raise exception 'correcao_venda_nao_encontrada'; end if;
  if p.motivo is not null then raise exception '%', 'correcao_' || p.motivo; end if;
  if p.forma is distinct from btrim(p_forma_atual) then raise exception 'correcao_venda_ja_mudou'; end if;
  if c.id is null or c.loja_id is distinct from g.loja_id then raise exception 'correcao_venda_sem_ligacao_com_o_caixa'; end if;
  if c.status = 'fechado' and c.tesouraria_status = 'conferido' then raise exception 'correcao_caixa_ja_conferido'; end if;
  select btrim(f.nome) into v_nova from public.tab_formas_pagamento f
   where f.id = p_forma_id and (f.loja_id = g.loja_id or f.loja_id is null) and f.ativo is not false and f.tipo is distinct from 'convenio' and f.nome !~* 'pontos';
  if v_nova is null or v_nova = '' then raise exception 'correcao_forma_invalida'; end if;
  if v_nova = p.forma then raise exception 'correcao_mesma_forma'; end if;

  -- 1) Pagamento. Cada parcela fica com o que entrou no caixa, e o troco some: assim ele não muda de forma na próxima
  -- correção nem no estorno. Como estava antes fica no registro da correção.
  v_antes := jsonb_build_object('parcelas', g.detalhes, 'troco', g.troco);
  select jsonb_agg(e.valor || jsonb_build_object('valor', coalesce(q.valor, 0)) || case when e.n = p_posicao then jsonb_build_object('forma', v_nova) else '{}'::jsonb end order by e.n)
    into v_det
    from jsonb_array_elements(g.detalhes) with ordinality e(valor, n) left join public.app_pp_parcelas_do_pagamento(g.id) q on q.posicao = e.n;
  if (select sum(public.app_pp_numero(e -> 'valor')) from jsonb_array_elements(v_det) e) is distinct from g.total then raise exception 'correcao_venda_sem_ligacao_com_o_caixa'; end if;
  update public.tab_pagamentos set detalhes = v_det, troco = 0 where id = g.id returning * into g;
  -- 2) Pagamento parcial da conta (324): são as primeiras parcelas, na ordem do id.
  update public.tab_conta_parciais k set forma = v_nova
   where k.id = (select x.id from (select y.id, row_number() over (order by y.id) as n from public.tab_conta_parciais y
                                    where y.loja_id = g.loja_id and y.pagamento_id = g.id and y.estornado_em is null) x where x.n = p_posicao);
  -- 3) Pedidos.
  select string_agg(t.forma, ' + ' order by t.valor desc, t.forma) into v_texto
    from (select btrim(e ->> 'forma') as forma, sum(public.app_pp_numero(e -> 'valor')) as valor from jsonb_array_elements(v_det) e where public.app_pp_numero(e -> 'valor') > 0 group by 1) t;
  update public.tab_pedidos set pagamento_forma = v_texto where id = any(v_ids) and loja_id = g.loja_id and status_pagamento = 'pago';
  -- 4) Histórico da venda.
  if v.id is not null then
    perform set_config('pp.corrige_forma', g.id::text, true);
    update public.tab_venda set formas = v_det, troco = g.troco where id = v.id;
    perform set_config('pp.corrige_forma', '', true);
  end if;
  -- 5) Caixa: o mesmo lançamento, na forma certa.
  update public.tab_caixa_mov m
     set descricao = 'Venda ' || v_nova || case when position(' · ' in m.descricao) > 0 then substr(m.descricao, position(' · ' in m.descricao)) else '' end, forma_pagamento_id = null
   where m.id = p.caixa_mov_id;

  v_notas := public.app_pp_notas_dos_pedidos(g.loja_id, v_ids);
  insert into public.tab_pagamento_correcao (loja_id, pagamento_id, venda_id, caixa_id, caixa_mov_id, posicao, forma_anterior, forma_nova, valor, motivo, notas, antes, usuario_id, usuario_nome)
  values (g.loja_id, g.id, v.id, c.id, p.caixa_mov_id, p_posicao, p.forma, v_nova, p.valor, v_motivo, v_notas, v_antes, v_u.id, v_u.nome)
  returning id into v_id;
  insert into public.tab_auditoria (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
  values (g.loja_id, v_u.id, v_u.nome, v_u.email, 'corrigir_forma_pagamento', 'pagamento', g.id,
          jsonb_build_object('correcaoId', v_id, 'de', p.forma, 'para', v_nova, 'valor', p.valor, 'motivo', v_motivo, 'caixaId', c.id, 'vendaId', v.id), 'alto', 'servidor');
  return (select public.app_pp_correcao_json(k) from public.tab_pagamento_correcao k where k.id = v_id);
end;
$$;
revoke all on function public.app_pagamento_corrigir_forma(bigint, integer, text, bigint, text) from public, anon;
grant execute on function public.app_pagamento_corrigir_forma(bigint, integer, text, bigint, text) to authenticated;

-- Histórico das correções da loja, mais novas primeiro. p_antes_de (id) busca as anteriores.
create or replace function public.app_pagamento_correcoes(p_loja_id bigint, p_de timestamptz default null, p_ate timestamptz default null, p_antes_de bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(public.app_pp_correcao_json(k) order by k.id desc)
    from (select x.id from public.tab_pagamento_correcao x
           where x.loja_id = p_loja_id and (p_de is null or x.criado_em >= p_de) and (p_ate is null or x.criado_em <= p_ate) and (p_antes_de is null or x.id < p_antes_de)
           order by x.id desc limit 100) s join public.tab_pagamento_correcao k on k.id = s.id), '[]'::jsonb);
end;
$$;
revoke all on function public.app_pagamento_correcoes(bigint, timestamptz, timestamptz, bigint) from public, anon;
grant execute on function public.app_pagamento_correcoes(bigint, timestamptz, timestamptz, bigint) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: 9 | true | false | false
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
      and (proname like 'app\_tesouraria\_%' or proname in ('app_pagamento_corrigir_forma', 'app_pagamento_correcoes')))        as funcoes,
  exists (select 1 from pg_trigger where tgname = 'tg_caixa_a_tesouraria')                                                       as trava,
  has_table_privilege('authenticated', 'public.tab_pagamento_correcao', 'select')                                                as logado_le_direto,
  has_function_privilege('anon', 'public.app_pagamento_corrigir_forma(bigint, integer, text, bigint, text)', 'execute')           as visitante_corrige;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop trigger if exists tg_caixa_a_tesouraria on public.tab_caixas;
-- drop function if exists public.app_pp_tesouraria_so_pela_funcao();
-- drop function if exists public.app_pagamento_correcoes(bigint, timestamptz, timestamptz, bigint);
-- drop function if exists public.app_pagamento_corrigir_forma(bigint, integer, text, bigint, text);
-- drop function if exists public.app_tesouraria_definir_regra(bigint, text, boolean);
-- drop function if exists public.app_tesouraria_regras(bigint);
-- drop function if exists public.app_tesouraria_reabrir(bigint, text);
-- drop function if exists public.app_tesouraria_concluir(bigint, integer, numeric, text);
-- drop function if exists public.app_tesouraria_resultado(bigint);
-- drop function if exists public.app_tesouraria_contar(bigint, uuid, jsonb);
-- drop function if exists public.app_tesouraria_caixas(bigint, boolean, integer);
-- drop function if exists public.app_pp_tesouraria_auditar(public.tab_caixas, text, jsonb);
-- drop function if exists public.app_pp_tesouraria_json(bigint);
-- drop function if exists public.app_pp_tesouraria_caixa(bigint);
-- drop function if exists public.app_pp_correcao_json(public.tab_pagamento_correcao);
-- drop function if exists public.app_pp_parcelas_do_pagamento(bigint);
-- drop function if exists public.app_pp_caixa_por_forma(bigint);
-- drop function if exists public.app_pp_junta_dinheiro(bigint, jsonb);
-- drop function if exists public.app_pp_forma_da_gaveta(bigint);
-- create or replace function public.app_pp_venda_imutavel()
-- returns trigger language plpgsql set search_path = public as $$
-- begin
--   raise exception 'registro_de_venda_nao_se_altera';
-- end;
-- $$;
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
