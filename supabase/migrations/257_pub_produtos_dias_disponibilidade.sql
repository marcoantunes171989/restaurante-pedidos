-- ════════════════════════════════════════════════════════════
-- 257 — Expõe dias_disponibilidade em pub_produtos_publico (IA WhatsApp)
--
-- Motivo: a IA do WhatsApp (supabase/functions/whatsapp-evolution/ia.js)
-- hoje só sabe "produto existe" ou "produto não existe" — um prato com
-- dias_disponibilidade (migration 255) fica indisponível HOJE e some do
-- cardápio que vai pro prompt, então se o cliente perguntar por ele a IA
-- responde como se não existisse, em vez de dizer "não vende hoje, volta
-- terça e quinta". Para a IA saber disso ela precisa do array CRU de dias
-- (não só o `disponivel` já efetivo que esta RPC já devolve desde a 255).
--
-- Aditivo: só acrescenta uma coluna no RETURNS TABLE (SELECT a mais);
-- nenhum consumidor existente (CardapioPublico.jsx, ia.js antes desta
-- mudança) lê por posição — todos pegam a coluna pelo nome, então a coluna
-- nova não quebra nada que já chama esta função.
-- ════════════════════════════════════════════════════════════

-- Muda o shape de RETURNS TABLE (coluna nova) — Postgres exige DROP antes do
-- CREATE nesse caso ("cannot change return type of existing function").
drop function if exists public.pub_produtos_publico(bigint);

create function public.pub_produtos_publico(p_loja_id bigint)
returns table(
  id             bigint,
  loja_id        bigint,
  nome           text,
  categoria      text,
  categoria_id   bigint,
  ordem_exibicao integer,
  preco          numeric,
  tempo_preparo  text,
  descricao      text,
  destaque       text,
  url_imagem     text,
  ingredientes   text[],
  adicionais     jsonb,
  disponivel     boolean,
  is_featured    boolean,
  featured_label text,
  featured_order integer,
  visivel_qr     boolean,
  visivel_externo boolean,
  setor_id       bigint,
  dias_disponibilidade jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz text;
begin
  if p_loja_id is null then
    raise exception 'Loja inválida.';
  end if;
  if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id and l.ativo = true) then
    raise exception 'Estabelecimento indisponível no momento.';
  end if;

  select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '')
    into v_tz
    from public.tab_lojas l
   where l.id = p_loja_id;
  if v_tz is null then v_tz := 'America/Sao_Paulo'; end if;

  return query
    select p.id, p.loja_id, p.nome, p.categoria, p.categoria_id,
           p.ordem_exibicao, p.preco, p.tempo_preparo, p.descricao,
           p.destaque, p.url_imagem,
           coalesce(p.ingredientes, '{}'::text[]),
           coalesce(p.adicionais, '[]'::jsonb),
           public.produto_disponivel_hoje(p.disponivel, p.dias_disponibilidade, v_tz),
           p.is_featured, p.featured_label, p.featured_order,
           p.visivel_qr, p.visivel_externo, p.setor_id,
           coalesce(p.dias_disponibilidade, 'null'::jsonb)
      from public.tab_produtos p
     where p.loja_id = p_loja_id
       and p.ativo = true
     order by p.id;
end;
$$;

revoke all on function public.pub_produtos_publico(bigint) from public;
revoke all on function public.pub_produtos_publico(bigint) from anon, authenticated;
grant execute on function public.pub_produtos_publico(bigint) to anon, authenticated;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop function if exists public.pub_produtos_publico(bigint);
-- create function public.pub_produtos_publico(p_loja_id bigint)
-- returns table(
--   id             bigint,
--   loja_id        bigint,
--   nome           text,
--   categoria      text,
--   categoria_id   bigint,
--   ordem_exibicao integer,
--   preco          numeric,
--   tempo_preparo  text,
--   descricao      text,
--   destaque       text,
--   url_imagem     text,
--   ingredientes   text[],
--   adicionais     jsonb,
--   disponivel     boolean,
--   is_featured    boolean,
--   featured_label text,
--   featured_order integer,
--   visivel_qr     boolean,
--   visivel_externo boolean,
--   setor_id       bigint
-- )
-- language plpgsql
-- stable
-- security definer
-- set search_path = public
-- as $$
-- declare
--   v_tz text;
-- begin
--   if p_loja_id is null then
--     raise exception 'Loja inválida.';
--   end if;
--   if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id and l.ativo = true) then
--     raise exception 'Estabelecimento indisponível no momento.';
--   end if;
--
--   select nullif(trim(coalesce(l.funcionamento->>'timezone', '')), '')
--     into v_tz
--     from public.tab_lojas l
--    where l.id = p_loja_id;
--   if v_tz is null then v_tz := 'America/Sao_Paulo'; end if;
--
--   return query
--     select p.id, p.loja_id, p.nome, p.categoria, p.categoria_id,
--            p.ordem_exibicao, p.preco, p.tempo_preparo, p.descricao,
--            p.destaque, p.url_imagem,
--            coalesce(p.ingredientes, '{}'::text[]),
--            coalesce(p.adicionais, '[]'::jsonb),
--            public.produto_disponivel_hoje(p.disponivel, p.dias_disponibilidade, v_tz),
--            p.is_featured, p.featured_label, p.featured_order,
--            p.visivel_qr, p.visivel_externo, p.setor_id
--       from public.tab_produtos p
--      where p.loja_id = p_loja_id
--        and p.ativo = true
--      order by p.id;
-- end;
-- $$;
-- revoke all on function public.pub_produtos_publico(bigint) from public;
-- revoke all on function public.pub_produtos_publico(bigint) from anon, authenticated;
-- grant execute on function public.pub_produtos_publico(bigint) to anon, authenticated;
-- ════════════════════════════════════════════════════════════
