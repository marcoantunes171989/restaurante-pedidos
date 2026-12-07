-- ════════════════════════════════════════════════════════════════════════
--  302_item_por_peso_so_com_balanca.sql — produto vendido por peso só entra pesado na balança
--
--  Problema (achado testando em homologação, 07/12/2026): a trava "produto por peso só pela
--  balança" existia só na tela do caixa. Um iPhone com a versão antiga do sistema aberta lançou
--  "Refeição por kg" como 1 unidade (= 1 kg cobrado sem pesar). Qualquer tela antiga, outra tela
--  ou chamada direta podia fazer o mesmo.
--
--  Regra (vale para quem está logado e para o cardápio sem login; servidor e SQL Editor não):
--   • Item NOVO de produto com "Vendido por peso" ligado (tab_produtos.operacao.vendaPorPeso)
--     precisa vir da balança: unidade = 'kg', a leitura da balança gravada (pesagem) e
--     quantidade entre 0,001 e 50 kg, com no máximo 3 casas (gramas).
--   • Item que já estava IGUAL no pedido continua valendo (pedidos de antes desta trava).
--   • Produto que não é vendido por peso: nada muda.
--  Não altera dados nem pedidos antigos. Idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Rollback:
-- drop trigger if exists trg_pp_pedido_item_peso on public.tab_pedidos;
-- drop function if exists public.app_pp_conferir_item_por_peso();

begin;

create or replace function public.app_pp_conferir_item_por_peso()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_papel text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  v_item  jsonb;
  v_pid   numeric;
  v_qtd   numeric;
begin
  -- Só telas do sistema (logado) e cardápio sem login. Servidor e SQL Editor seguem livres.
  if v_papel not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'UPDATE' and new.itens is not distinct from old.itens then return new; end if;
  if jsonb_typeof(new.itens) is distinct from 'array' then return new; end if; -- a 217 já recusa

  for v_item in select * from jsonb_array_elements(new.itens) loop
    v_pid := public.app_pp_numero(v_item -> 'productId');
    if v_pid is null or v_pid <> trunc(v_pid) then continue; end if;

    -- Só produto da própria empresa marcado como vendido por peso.
    if not exists (
      select 1 from public.tab_produtos p
       where p.id = v_pid::bigint and p.loja_id = new.loja_id
         and coalesce(p.operacao ->> 'vendaPorPeso', '') = 'true'
    ) then continue; end if;

    -- Já estava exatamente assim no pedido: segue (não mexe no que foi gravado antes).
    if tg_op = 'UPDATE' and jsonb_typeof(old.itens) = 'array'
       and exists (select 1 from jsonb_array_elements(old.itens) e where e = v_item) then
      continue;
    end if;

    v_qtd := public.app_pp_numero(v_item -> 'quantity');
    if coalesce(v_item ->> 'unidade', '') <> 'kg'
       or jsonb_typeof(v_item -> 'pesagem') is distinct from 'object'
       or v_qtd is null or v_qtd < 0.001 or v_qtd > 50 or v_qtd <> round(v_qtd, 3) then
      raise exception 'item_peso_sem_balanca' using detail = coalesce(v_item ->> 'name', 'item');
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function public.app_pp_conferir_item_por_peso() from public, anon, authenticated;

drop trigger if exists trg_pp_pedido_item_peso on public.tab_pedidos;
create trigger trg_pp_pedido_item_peso
  before insert or update of itens on public.tab_pedidos
  for each row execute function public.app_pp_conferir_item_por_peso();

commit;

-- Conferência (não altera nada). Esperado: 1.
select count(*) as trava_item_por_peso_ativa from pg_trigger
 where tgname = 'trg_pp_pedido_item_peso' and tgrelid = 'public.tab_pedidos'::regclass and tgenabled <> 'D';
