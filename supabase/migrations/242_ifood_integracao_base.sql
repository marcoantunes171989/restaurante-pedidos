-- ════════════════════════════════════════════════════════════
--  242 — Integração iFood (base): tabelas novas, nenhuma alteração
--  em função/tabela existente. Não toca em pub_criar_pedido_v2,
--  app_checkout_begin/commit, app_pedido_marcar_pago nem no write
--  fence (PDB-I2D1/162). Puramente aditivo.
--
--  RENUMERADA (30/11/2026): era 174_ifood_integracao_base.sql, mas o
--  número 174 já pertence a 174_release_prod_status.sql (homologacao).
--  O conteúdo não mudou. Já aplicada no HML como 174 (as 3 tabelas
--  existem lá) — não rodar de novo no HML: o precheck de colisão recusa.
--
--  Contexto: pedidos do iFood chegam por um webhook (api/ifood-
--  webhook.js) que autentica como uma "conta robô" (tab_usuarios
--  com capability cashier, ver scripts/ifood/provisionar-robo.mjs)
--  e então chama as RPCs já existentes e auditadas do caixa
--  (pub_criar_pedido_v2 + app_checkout_begin/commit), nunca anon
--  nem service_role diretamente — respeita o mesmo modelo de
--  autorização do resto do projeto.
--
--  3 tabelas:
--   - loja_integracao_ifood: 1 linha por loja, merchant_id e o
--     vínculo com a conta robô. NENHUM segredo aqui — client_id/
--     secret/senha da conta robô ficam no Vault (mesmo padrão de
--     loja_fiscal_credencial, migration 175).
--   - produto_canal_externo: mapeia item do cardápio do canal
--     externo (iFood) para tab_produtos.id da loja.
--   - tab_pedido_canal_externo: liga o pedido interno ao pedido
--     externo (idempotência por canal+pedido_externo_id — o
--     webhook reenvia evento se não confirmar a tempo).
--
--  Acesso: só service_role (o webhook roda com a service key só
--  para ESTAS 3 tabelas de controle; a criação do pedido em si e
--  o pagamento passam pela conta robô autenticada, não pela
--  service key). RLS habilitado, sem policy — nega por padrão a
--  anon/authenticated.
--
--  Rollback: drop table if exists public.tab_pedido_canal_externo,
--  public.produto_canal_externo, public.loja_integracao_ifood;
-- ════════════════════════════════════════════════════════════

begin;

-- ── 0) Precheck — só segue se o terreno que a RPC do robô vai
--      usar (pub_criar_pedido_v2) já existir. Não cria colisão. ──
do $$
begin
  if to_regclass('public.tab_lojas') is null then
    raise exception 'precheck 242: public.tab_lojas não existe.';
  end if;
  if to_regclass('public.tab_usuarios') is null then
    raise exception 'precheck 242: public.tab_usuarios não existe.';
  end if;
  if to_regclass('public.tab_produtos') is null then
    raise exception 'precheck 242: public.tab_produtos não existe.';
  end if;
  if to_regclass('public.tab_pedidos') is null then
    raise exception 'precheck 242: public.tab_pedidos não existe.';
  end if;
  if to_regclass('public.loja_integracao_ifood') is not null
     or to_regclass('public.produto_canal_externo') is not null
     or to_regclass('public.tab_pedido_canal_externo') is not null then
    raise exception 'precheck 242: colisão — alguma das 3 tabelas já existe.';
  end if;
end $$;

-- ════════════════════════════════════════════════════════════
--  1) loja_integracao_ifood
-- ════════════════════════════════════════════════════════════
create table public.loja_integracao_ifood (
  id bigint generated always as identity primary key,
  loja_id bigint not null references public.tab_lojas(id),
  merchant_id text not null,
  robo_usuario_id bigint references public.tab_usuarios(id),
  ativo boolean not null default false,
  homologado boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint loja_integracao_ifood_loja_unica unique (loja_id),
  constraint loja_integracao_ifood_merchant_unico unique (merchant_id)
);

comment on table public.loja_integracao_ifood is
  'Vínculo loja × merchant do iFood + conta robô usada pelo webhook para autenticar nas RPCs de pedido/pagamento já existentes. Sem segredo aqui (client_id/secret/senha do robô ficam no Vault). Só service_role; sem policy (nega anon/authenticated).';

create index loja_integracao_ifood_robo_idx
  on public.loja_integracao_ifood (robo_usuario_id);

alter table public.loja_integracao_ifood enable row level security;

revoke all on table public.loja_integracao_ifood from public, anon, authenticated;
grant select, insert, update on table public.loja_integracao_ifood to service_role;
alter table public.loja_integracao_ifood owner to postgres;

-- ════════════════════════════════════════════════════════════
--  2) produto_canal_externo
-- ════════════════════════════════════════════════════════════
create table public.produto_canal_externo (
  id bigint generated always as identity primary key,
  loja_id bigint not null references public.tab_lojas(id),
  produto_id bigint not null references public.tab_produtos(id),
  canal text not null,
  codigo_externo text not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  constraint produto_canal_externo_canal_valido check (canal in ('ifood')),
  constraint produto_canal_externo_codigo_tamanho check (char_length(codigo_externo) between 1 and 120),
  constraint produto_canal_externo_unico unique (loja_id, canal, codigo_externo)
);

comment on table public.produto_canal_externo is
  'Mapeia o código do item no cardápio do canal externo (iFood) para tab_produtos.id da loja. Baixa de estoque hoje casa por NOME (app_baixar_estoque_produto/checkout_commit) — o webhook usa este mapeamento para resolver produto_id e então montar o item com o NOME atual do produto, nunca o nome enviado pelo iFood. Só service_role; sem policy.';

create index produto_canal_externo_produto_idx
  on public.produto_canal_externo (produto_id);

alter table public.produto_canal_externo enable row level security;

revoke all on table public.produto_canal_externo from public, anon, authenticated;
grant select, insert, update on table public.produto_canal_externo to service_role;
alter table public.produto_canal_externo owner to postgres;

-- ════════════════════════════════════════════════════════════
--  3) tab_pedido_canal_externo
-- ════════════════════════════════════════════════════════════
create table public.tab_pedido_canal_externo (
  id bigint generated always as identity primary key,
  pedido_id text not null references public.tab_pedidos(id),
  loja_id bigint not null references public.tab_lojas(id),
  canal text not null,
  pedido_externo_id text not null,
  comanda_sintetica text not null,
  payload jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now(),
  constraint tab_pedido_canal_externo_canal_valido check (canal in ('ifood')),
  constraint tab_pedido_canal_externo_idempotencia unique (canal, pedido_externo_id)
);

comment on table public.tab_pedido_canal_externo is
  'Liga pedido interno (tab_pedidos) ao pedido do canal externo. unique(canal, pedido_externo_id) garante idempotência: o webhook reenvia evento se não confirmar a tempo, e esta constraint evita criar o pedido duas vezes. payload guarda o evento bruto recebido, para auditoria/reprocessamento. Só service_role; sem policy.';

create index tab_pedido_canal_externo_pedido_idx
  on public.tab_pedido_canal_externo (pedido_id);

alter table public.tab_pedido_canal_externo enable row level security;

revoke all on table public.tab_pedido_canal_externo from public, anon, authenticated;
grant select, insert on table public.tab_pedido_canal_externo to service_role;
alter table public.tab_pedido_canal_externo owner to postgres;

commit;
