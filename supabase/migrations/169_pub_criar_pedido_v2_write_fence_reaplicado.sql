-- ════════════════════════════════════════════════════════════
--  169 — pub_criar_pedido_v2: write fence da 162 reaplicado sobre o
--        corpo PROD-exact da 166 (+ probe WFC-2 atualizado).
--
--  Escopo-release: hml
--
--  Já era "PROPOSTA, NÃO EXECUTADA" (ver abaixo) e depende da 162,
--  que é HML-only — por isso esta migration também fica só em HML
--  por enquanto.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Motivo: a 166 recria public.pub_criar_pedido_v2 com o corpo
--  PROD-exact (contrato RECON-05A) e roda DEPOIS da 162; em aplicação
--  sequencial isso removeria o guard do write fence (PDB-I2D1) da RPC
--  pública de pedido. 162 e 166 são histórico imutável — esta migration
--  incremental reaplica EXATAMENTE as 2 linhas do guard da 162 sobre o
--  corpo da 166, sem nenhuma outra mudança (verificado nos testes:
--  removidas as 2 linhas, o corpo é byte a byte o da 166).
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    8290a354de2cdee89d3b6a0c5641c10b  corpo PROD-exact da 166
--    b1dc6bfd940c2355286fc0950c318c45  corpo guardado da 162 (ambiente com 162 sem 166)
--    7006fcddd1208c6a367269406296ccc7  corpo desta migration (reaplicação idempotente)
--
--  Corpo final: md5(prosrc) = 7006fcddd1208c6a367269406296ccc7
--  Manifesto WFC-2 após esta migration (computeManifestHash()):
--    066562a5e26b0e6855b734e0a9beb958bb96ecbed3319477b3c3f9dac7e492df
--  (antes: b1118fbdea08d0f4b81c8a319852a1d91f01b3eb9b748a06033f324326286829 — literal da 164)
--
--  Ordem: requer 160/162 (app_assert_business_write_allowed) e 164
--  (probe). Owner/ACL reafirmados idênticos à 166. Não altera tabelas,
--  triggers, RLS, policies nem outras funções.
--
--  Rollback: substitui pub_criar_pedido_v2 (RPC crítica, já em uso).
--  NUNCA DROP. Corpo anterior = o da migration 166 (md5 prosrc
--  8290a354de2cdee89d3b6a0c5641c10b, sem o guard). Pela extensão e
--  criticidade, sem rollback automático gerado aqui — reverter
--  manualmente recriando a partir de 166 (removendo o guard do write
--  fence) e conferindo o md5 antes de reaplicar.
-- ════════════════════════════════════════════════════════════

begin;

-- 0) Pré-condições + pré-imagem (fail-closed)
do $pre$
declare
  v_oid oid;
  v_md5 text;
begin
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is null then
    raise exception 'migration 169: precheck — app_assert_business_write_allowed(uuid, text) ausente (aplique 160/162 antes)';
  end if;
  if to_regprocedure('public.app_db_release_write_coverage_probe()') is null then
    raise exception 'migration 169: precheck — app_db_release_write_coverage_probe() ausente (aplique 162/164 antes)';
  end if;

  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'pub_criar_pedido_v2'
       and p.oid is distinct from to_regprocedure('public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)')
  ) then
    raise exception 'migration 169: sobrecarga inesperada de pub_criar_pedido_v2 — fail-closed';
  end if;

  v_oid := to_regprocedure('public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)');
  if v_oid is null then
    raise exception 'migration 169: pub_criar_pedido_v2/12 ausente — aplique a 166 antes';
  end if;

  select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 not in ('8290a354de2cdee89d3b6a0c5641c10b', 'b1dc6bfd940c2355286fc0950c318c45', '7006fcddd1208c6a367269406296ccc7') then
    raise exception 'migration 169: pré-imagem desconhecida de pub_criar_pedido_v2 (md5 %) — fail-closed', v_md5;
  end if;
end;
$pre$;

-- 1) pub_criar_pedido_v2 = corpo 166 + guard da 162
CREATE OR REPLACE FUNCTION public.pub_criar_pedido_v2(p_loja_id bigint, p_canal text, p_itens jsonb, p_mesa_numero integer DEFAULT NULL::integer, p_mesa_id bigint DEFAULT NULL::bigint, p_comanda text DEFAULT NULL::text, p_cliente text DEFAULT NULL::text, p_telefone text DEFAULT NULL::text, p_tipo_entrega text DEFAULT NULL::text, p_forma_pagamento_id text DEFAULT NULL::text, p_troco_para numeric DEFAULT NULL::numeric, p_observacao_pedido text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$

declare

  v_loja          public.tab_lojas%rowtype;

  v_cfg           jsonb;

  v_func          jsonb;

  v_tz            text;

  v_agora         timestamptz := clock_timestamp();

  v_agora_loja    timestamp;

  v_canal         text;

  v_comanda       text;

  v_mesa_txt      text;

  v_mesa_num      integer;

  v_cliente       text;

  v_telefone      text;

  v_tipo          text;

  v_itens_out     jsonb := '[]'::jsonb;

  v_total         numeric := 0;

  v_forma_id      text;

  v_forma_label   text;

  v_momento       text;

  v_troco         numeric;

  v_exige_pag     boolean;

  v_id            text;

  v_try           integer;

  v_i             integer;

  v_item          jsonb;

  v_pid           bigint;

  v_qty           numeric;

  v_prod          public.tab_produtos%rowtype;

  v_base          numeric;

  v_unit          numeric;

  v_promo_unit    numeric;

  v_opts          jsonb;

  v_opt_delta     numeric;

  v_extras        jsonb;

  v_extra_delta   numeric;

  v_removed       jsonb;

  v_selected_ing  jsonb;

  v_obs_item      text;

  v_combo_id      bigint;

  v_sel_opts      jsonb;

  v_order_obs     text;

begin
  -- PDB-I2D1 write fence guard (migration 169: guard da 162 reaplicado sobre o corpo PROD-exact da 166)
  perform public.app_assert_business_write_allowed(null, null);

  -- ── Loja ──────────────────────────────────────────────────

  if p_loja_id is null then

    raise exception 'PPV2: Estabelecimento indisponível no momento.';

  end if;



  select * into v_loja from public.tab_lojas where id = p_loja_id;

  if not found or v_loja.ativo is not true or coalesce(v_loja.licenca_bloqueada, false) then

    raise exception 'PPV2: Estabelecimento indisponível no momento.';

  end if;



  v_canal := nullif(trim(coalesce(p_canal, '')), '');

  if v_canal is null or v_canal not in ('interno', 'externo') then

    raise exception 'PPV2: Pedido indisponível no momento.';

  end if;



  if v_canal = 'interno' and coalesce(v_loja.modo_uso, '') not in ('interno', 'ambos') then

    raise exception 'PPV2: Atendimento interno está desativado para esta empresa.';

  end if;

  if v_canal = 'externo' and coalesce(v_loja.modo_uso, '') not in ('externo', 'ambos') then

    raise exception 'PPV2: Cardápio externo desativado pelo Modo de Uso da empresa.';

  end if;



  v_cfg  := coalesce(v_loja.config_externo, '{}'::jsonb);

  v_func := coalesce(v_loja.funcionamento, '{}'::jsonb);



  if v_canal = 'externo' and coalesce((v_cfg->>'aceitaPedidoExterno')::boolean, true) is not true then

    raise exception 'PPV2: Esta empresa não está aceitando pedidos pelo cardápio no momento.';

  end if;



  -- ── Timezone da loja (autoridade; nunca o do browser) ─────

  v_tz := nullif(trim(coalesce(v_func->>'timezone', '')), '');

  if v_tz is null then

    v_tz := 'America/Sao_Paulo';

  end if;

  begin

    v_agora_loja := v_agora at time zone v_tz;

  exception when others then

    v_tz := 'America/Sao_Paulo';

    v_agora_loja := v_agora at time zone v_tz;

  end;



  -- ── Horário (funcionamento 110; legado só se a grade do canal

  --    externo estiver vazia). Não chama pub_loja_aberta. ────

  declare

    v_unificado boolean := coalesce((v_func->>'unificado')::boolean, false);

    v_bloquear  boolean := coalesce((v_func->>'bloquearForaHorario')::boolean, true);

    v_grade     jsonb;

    v_dias      text[] := array['dom','seg','ter','qua','qui','sex','sab'];

    v_rotulo    text[] := array['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];

    v_dow       integer;

    v_dia       text;

    v_ontem     text;

    v_min       integer;

    v_aberto    boolean := false;

    v_tem       boolean := false;

    v_d         text;

    v_arr       jsonb;

    v_iv        jsonb;

    v_k         integer;

    v_abre      integer;

    v_fecha     integer;

    v_faixa     text;

    v_partes    text[];

    v_leg       jsonb;

    v_salto     integer;

    v_idx       integer;

    v_prox_txt  text := null;

    v_prox_min  integer;

    v_cand      integer;

  begin

    if v_unificado then

      v_grade := coalesce(v_func->'interno', '{}'::jsonb);

    elsif v_canal = 'externo' then

      v_grade := coalesce(v_func->'externo', '{}'::jsonb);

    else

      v_grade := coalesce(v_func->'interno', '{}'::jsonb);

    end if;



    -- Grade vazia no canal externo: fallback do legado HH:MM–HH:MM.

    v_tem := false;

    foreach v_d in array v_dias loop

      v_arr := v_grade -> v_d;

      if jsonb_typeof(v_arr) = 'array' and jsonb_array_length(v_arr) > 0 then

        v_tem := true;

        exit;

      end if;

    end loop;



    if (not v_tem) and v_canal = 'externo' and not v_unificado then

      v_leg := v_cfg -> 'horarios';

      if jsonb_typeof(v_leg) = 'object' then

        v_grade := '{}'::jsonb;

        foreach v_d in array v_dias loop

          v_faixa := trim(coalesce(v_leg->>v_d, ''));

          if v_faixa ~ '[0-9]' then

            v_partes := regexp_split_to_array(v_faixa, '[–-]');

            if array_length(v_partes, 1) >= 2

               and trim(v_partes[1]) ~ '^\d{1,2}:\d{2}'

               and trim(v_partes[2]) ~ '^\d{1,2}:\d{2}' then

              v_grade := v_grade || jsonb_build_object(

                v_d, jsonb_build_array(jsonb_build_object(

                  'abre', trim(v_partes[1]),

                  'fecha', trim(split_part(trim(v_partes[2]), ' ', 1))

                ))

              );

            end if;

          end if;

        end loop;

      end if;

    end if;



    v_tem := false;

    foreach v_d in array v_dias loop

      v_arr := v_grade -> v_d;

      if jsonb_typeof(v_arr) = 'array' and jsonb_array_length(v_arr) > 0 then

        v_tem := true;

        exit;

      end if;

    end loop;



    v_dow := extract(dow from v_agora_loja)::integer;

    v_dia := v_dias[v_dow + 1];

    v_ontem := v_dias[((v_dow + 6) % 7) + 1];

    v_min := extract(hour from v_agora_loja)::integer * 60

          + extract(minute from v_agora_loja)::integer;



    v_arr := coalesce(v_grade -> v_dia, '[]'::jsonb);

    if jsonb_typeof(v_arr) = 'array' then

      for v_k in 0 .. jsonb_array_length(v_arr) - 1 loop

        v_iv := v_arr -> v_k;

        begin

          v_abre  := (split_part(v_iv->>'abre',  ':', 1))::int * 60

                   + (split_part(coalesce(v_iv->>'abre',  '0:0'), ':', 2))::int;

          v_fecha := (split_part(v_iv->>'fecha', ':', 1))::int * 60

                   + (split_part(coalesce(v_iv->>'fecha', '0:0'), ':', 2))::int;

        exception when others then

          continue;

        end;

        if v_fecha > v_abre then

          if v_min >= v_abre and v_min < v_fecha then v_aberto := true; exit; end if;

        elsif v_fecha < v_abre then

          if v_min >= v_abre or v_min < v_fecha then v_aberto := true; exit; end if;

        end if;

      end loop;

    end if;



    if not v_aberto then

      v_arr := coalesce(v_grade -> v_ontem, '[]'::jsonb);

      if jsonb_typeof(v_arr) = 'array' then

        for v_k in 0 .. jsonb_array_length(v_arr) - 1 loop

          v_iv := v_arr -> v_k;

          begin

            v_abre  := (split_part(v_iv->>'abre',  ':', 1))::int * 60

                     + (split_part(coalesce(v_iv->>'abre',  '0:0'), ':', 2))::int;

            v_fecha := (split_part(v_iv->>'fecha', ':', 1))::int * 60

                     + (split_part(coalesce(v_iv->>'fecha', '0:0'), ':', 2))::int;

          exception when others then

            continue;

          end;

          if v_fecha < v_abre and v_min < v_fecha then

            v_aberto := true;

            exit;

          end if;

        end loop;

      end if;

    end if;



    if v_aberto then

      null;

    elsif not v_tem then

      null; -- sem grade: disponível (SEM_HORARIO)

    elsif v_bloquear then

      for v_salto in 0 .. 7 loop

        v_idx := (v_dow + v_salto) % 7;

        v_d := v_dias[v_idx + 1];

        v_arr := coalesce(v_grade -> v_d, '[]'::jsonb);

        v_prox_min := null;

        if jsonb_typeof(v_arr) = 'array' then

          for v_k in 0 .. jsonb_array_length(v_arr) - 1 loop

            v_iv := v_arr -> v_k;

            begin

              v_cand := (split_part(v_iv->>'abre', ':', 1))::int * 60

                      + (split_part(coalesce(v_iv->>'abre', '0:0'), ':', 2))::int;

            exception when others then

              continue;

            end;

            if v_salto > 0 or v_cand > v_min then

              if v_prox_min is null or v_cand < v_prox_min then

                v_prox_min := v_cand;

              end if;

            end if;

          end loop;

        end if;

        if v_prox_min is not null then

          v_prox_txt := case

            when v_salto = 0 then 'hoje'

            else v_rotulo[v_idx + 1]

          end

          || ' às '

          || lpad((v_prox_min / 60)::text, 2, '0')

          || ':'

          || lpad((v_prox_min % 60)::text, 2, '0');

          exit;

        end if;

      end loop;

      raise exception 'PPV2: Fechado para novos pedidos no momento.%',

        case when v_prox_txt is not null

             then ' Próxima abertura: ' || v_prox_txt || '.'

             else ''

        end;

    end if;

  end;



  -- ── Canal interno: mesa + comanda ─────────────────────────

  if v_canal = 'interno' then

    if p_mesa_id is null and (p_mesa_numero is null or p_mesa_numero <= 0) then

      raise exception 'PPV2: Informe o número da mesa.';

    end if;



    if p_mesa_id is not null then

      select m.numero into v_mesa_num

        from public.tab_mesas m

       where m.id = p_mesa_id

         and m.loja_id = p_loja_id

         and m.ativo is true

         and coalesce(m.permite_qr, true) is true;

      if v_mesa_num is null then

        raise exception 'PPV2: Mesa não encontrada ou inativa. Verifique o QR Code.';

      end if;

    else

      select m.numero into v_mesa_num

        from public.tab_mesas m

       where m.numero = p_mesa_numero

         and m.loja_id = p_loja_id

         and m.ativo is true

         and coalesce(m.permite_qr, true) is true;

      if v_mesa_num is null then

        raise exception 'PPV2: Mesa não encontrada ou inativa. Verifique o QR Code.';

      end if;

    end if;



    v_mesa_txt := 'Mesa ' || lpad(v_mesa_num::text, 2, '0');



    v_comanda := upper(trim(coalesce(p_comanda, '')));

    if v_comanda = '' or v_comanda !~ '^[A-Z]{1,5}-\d{4,8}$' then

      raise exception 'PPV2: Escaneie o QR Code da mesa (comanda) para pedir.';

    end if;

    if split_part(v_comanda, '-', 1) is distinct from upper(trim(coalesce(v_loja.prefixo, ''))) then

      raise exception 'PPV2: Comanda de outra empresa (%).', split_part(v_comanda, '-', 1);

    end if;



    v_cliente := coalesce(nullif(trim(coalesce(p_cliente, '')), ''), 'Cliente');

    v_telefone := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');

    if length(v_telefone) < 10 then

      v_telefone := null;

    end if;

    v_tipo := null;

  else

    -- ── Canal externo ───────────────────────────────────────

    v_tipo := nullif(trim(coalesce(p_tipo_entrega, '')), '');

    if v_tipo is null

       or v_tipo not in ('local', 'retirada', 'entrega')

       or (v_tipo = 'local'    and coalesce((v_cfg->>'consumoLocal')::boolean, true) is not true)

       or (v_tipo = 'retirada' and coalesce((v_cfg->>'retirada')::boolean, true) is not true)

       or (v_tipo = 'entrega'  and coalesce((v_cfg->>'entrega')::boolean, false) is not true)

    then

      if coalesce((v_cfg->>'consumoLocal')::boolean, true) is not true

         and coalesce((v_cfg->>'retirada')::boolean, true) is not true

         and coalesce((v_cfg->>'entrega')::boolean, false) is not true then

        raise exception 'PPV2: Nenhuma forma de pedido (consumo, retirada ou entrega) está disponível no momento.';

      end if;

      raise exception 'PPV2: Escolha como deseja receber o pedido.';

    end if;



    v_mesa_txt := case v_tipo

      when 'local'    then 'Externo · Consumo no local'

      when 'retirada' then 'Externo · Retirada'

      when 'entrega'  then 'Externo · Entrega'

      else 'Externo'

    end;



    v_cliente := nullif(trim(coalesce(p_cliente, '')), '');

    if v_cliente is null then

      raise exception 'PPV2: Informe o seu nome.';

    end if;

    v_telefone := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');

    if length(v_telefone) < 10 then

      raise exception 'PPV2: Informe um telefone válido (com DDD).';

    end if;



    v_comanda := upper(trim(coalesce(p_comanda, '')));

    if v_comanda = '' or v_comanda !~ '^[A-Z]{1,5}-\d{4,8}$' then

      raise exception 'PPV2: Escaneie o QR Code da mesa (comanda) para pedir.';

    end if;

  end if;



  -- ── Observação do pedido ──────────────────────────────────

  v_order_obs := nullif(trim(coalesce(p_observacao_pedido, '')), '');

  if v_order_obs is not null then

    v_order_obs := left(v_order_obs, 500);

  end if;



  -- ── Itens ─────────────────────────────────────────────────

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then

    raise exception 'PPV2: Item inválido.';

  end if;



  for v_i in 0 .. jsonb_array_length(p_itens) - 1 loop

    v_item := p_itens -> v_i;

    if jsonb_typeof(v_item) <> 'object' then

      raise exception 'PPV2: Item inválido.';

    end if;



    begin

      if jsonb_typeof(v_item->'productId') = 'number' then

        v_pid := (v_item->>'productId')::bigint;

      elsif jsonb_typeof(v_item->'productId') = 'string' and (v_item->>'productId') ~ '^\d+$' then

        v_pid := (v_item->>'productId')::bigint;

      else

        v_pid := null;

      end if;

    exception when others then

      v_pid := null;

    end;

    if v_pid is null then

      raise exception 'PPV2: Item inválido.';

    end if;



    begin

      v_qty := (v_item->>'quantity')::numeric;

    exception when others then

      v_qty := null;

    end;

    if v_qty is null or v_qty < 1 or v_qty <> trunc(v_qty) then

      raise exception 'PPV2: Item inválido.';

    end if;



    select * into v_prod

      from public.tab_produtos

     where id = v_pid and loja_id = p_loja_id;

    if not found then

      raise exception 'PPV2: Item inválido.';

    end if;

    if v_prod.ativo is not true or coalesce(v_prod.disponivel, true) is not true then

      raise exception 'PPV2: Item indisponível.';

    end if;

    if v_canal = 'interno' and coalesce(v_prod.visivel_qr, true) is not true then

      raise exception 'PPV2: Item indisponível.';

    end if;

    if v_canal = 'externo' and coalesce(v_prod.visivel_externo, true) is not true then

      raise exception 'PPV2: Item indisponível.';

    end if;



    v_base := coalesce(v_prod.preco, 0);



    -- Promoção normal (não combo): menor preço vigente no TZ da loja.

    v_promo_unit := v_base;

    declare

      v_pr          record;

      v_ids         jsonb;

      v_tem_alvo    boolean;

      v_alvo_prod   boolean;

      v_alvo_cat    boolean;

      v_cand        numeric;

      v_data        date := v_agora_loja::date;

      v_dow_p       integer := extract(dow from v_agora_loja)::integer;

      v_hm          text := to_char(v_agora_loja, 'HH24:MI');

      v_hi          text;

      v_hf          text;

    begin

      for v_pr in

        select *

          from public.tab_promocoes pr

         where pr.loja_id = p_loja_id

           and pr.ativo is true

           and coalesce(pr.tipo, '') is distinct from 'combo'

      loop

        if v_pr.data_inicio is not null and v_data < v_pr.data_inicio then continue; end if;

        if v_pr.data_fim    is not null and v_data > v_pr.data_fim    then continue; end if;

        if jsonb_typeof(v_pr.dias_semana) = 'array'

           and jsonb_array_length(v_pr.dias_semana) > 0

           and not (v_pr.dias_semana @> to_jsonb(v_dow_p)) then

          continue;

        end if;

        v_hi := to_char(v_pr.hora_inicio, 'HH24:MI');

        v_hf := to_char(v_pr.hora_fim,    'HH24:MI');

        if v_hi is not null and v_hm < v_hi then continue; end if;

        if v_hf is not null and v_hm > v_hf then continue; end if;



        if jsonb_typeof(v_pr.produto_ids) = 'array' and jsonb_array_length(v_pr.produto_ids) > 0 then

          v_ids := v_pr.produto_ids;

        elsif v_pr.produto_id is not null then

          v_ids := jsonb_build_array(v_pr.produto_id);

        else

          v_ids := '[]'::jsonb;

        end if;

        v_tem_alvo := jsonb_array_length(v_ids) > 0 or v_pr.categoria_id is not null;

        v_alvo_prod := v_ids @> to_jsonb(v_pid) or v_ids @> to_jsonb(v_pid::text);

        v_alvo_cat := false;

        if v_pr.categoria_id is not null then

          if v_prod.categoria_id is not null then

            v_alvo_cat := v_prod.categoria_id = v_pr.categoria_id;

          else

            v_alvo_cat := exists (

              select 1 from public.tab_categorias c

               where c.id = v_pr.categoria_id

                 and c.loja_id = p_loja_id

                 and c.nome is not distinct from v_prod.categoria

            );

          end if;

        end if;

        if v_tem_alvo and not (v_alvo_prod or v_alvo_cat) then

          continue;

        end if;



        v_cand := null;

        if v_pr.desconto_percent is not null and v_pr.desconto_percent > 0 then

          v_cand := v_base * (1 - v_pr.desconto_percent / 100);

        elsif v_pr.desconto_valor is not null and v_pr.desconto_valor > 0 then

          v_cand := greatest(0, v_base - v_pr.desconto_valor);

        else

          continue;

        end if;

        v_cand := round(v_cand, 2);

        if v_cand < v_base and v_cand < v_promo_unit then

          v_promo_unit := v_cand;

        end if;

      end loop;

    end;



    v_unit := v_promo_unit;



    -- Opções (optionIds). Preço = tab_opcoes.preco_delta.

    v_opts := coalesce(v_item->'optionIds', '[]'::jsonb);

    if jsonb_typeof(v_opts) is distinct from 'array' then

      raise exception 'PPV2: Opção inválida.';

    end if;



    v_sel_opts := '[]'::jsonb;

    v_opt_delta := 0;

    declare

      v_j     integer;

      v_oid   bigint;

      v_op    record;

      v_g     record;

      v_cnt   integer;

      v_seen  jsonb := '{}'::jsonb;

    begin

      for v_j in 0 .. jsonb_array_length(v_opts) - 1 loop

        begin

          if jsonb_typeof(v_opts->v_j) = 'number' then

            v_oid := (v_opts->>v_j)::bigint;

          elsif jsonb_typeof(v_opts->v_j) = 'string' and (v_opts->>v_j) ~ '^\d+$' then

            v_oid := (v_opts->>v_j)::bigint;

          else

            v_oid := null;

          end if;

        exception when others then

          v_oid := null;

        end;

        if v_oid is null then

          raise exception 'PPV2: Opção inválida.';

        end if;

        if coalesce(v_seen->>v_oid::text, '') = '1' then

          continue;

        end if;

        v_seen := v_seen || jsonb_build_object(v_oid::text, 1);



        select o.id, o.nome, o.preco_delta, o.grupo_id, o.ativo as o_ativo, o.loja_id as o_loja,

               g.id as g_id, g.nome as g_nome, g.ativo as g_ativo, g.produto_id,

               g.loja_id as g_loja, g.min_select, g.max_select, g.obrigatorio

          into v_op

          from public.tab_opcoes o

          join public.tab_grupos_opcoes g on g.id = o.grupo_id

         where o.id = v_oid;



        if not found

           or v_op.o_ativo is not true

           or v_op.g_ativo is not true

           or v_op.o_loja is distinct from p_loja_id

           or v_op.g_loja is distinct from p_loja_id

           or v_op.produto_id is distinct from v_pid then

          raise exception 'PPV2: Opção inválida.';

        end if;



        v_opt_delta := v_opt_delta + coalesce(v_op.preco_delta, 0);

        v_sel_opts := v_sel_opts || jsonb_build_array(jsonb_build_object(

          'grupo', v_op.g_nome,

          'nome', v_op.nome,

          'preco', coalesce(v_op.preco_delta, 0),

          'optionId', v_op.id,

          'grupoId', v_op.g_id

        ));

      end loop;



      for v_g in

        select *

          from public.tab_grupos_opcoes g

         where g.produto_id = v_pid

           and g.loja_id = p_loja_id

           and g.ativo is not false

      loop

        select count(*)::integer into v_cnt

          from jsonb_array_elements(v_sel_opts) e

         where (e->>'grupoId')::bigint = v_g.id;

        if v_cnt > coalesce(v_g.max_select, 1) then

          raise exception 'PPV2: Opção inválida.';

        end if;

        if v_g.obrigatorio

           and v_cnt < greatest(coalesce(v_g.min_select, 0), 1) then

          raise exception 'PPV2: Opção inválida.';

        end if;

        if not v_g.obrigatorio

           and coalesce(v_g.min_select, 0) > 0

           and v_cnt > 0

           and v_cnt < v_g.min_select then

          raise exception 'PPV2: Opção inválida.';

        end if;

      end loop;

    end;



    v_unit := v_unit + v_opt_delta;



    -- Extras por NOME em tab_produtos.adicionais.

    v_extras := coalesce(v_item->'extraIngredients', '[]'::jsonb);

    if jsonb_typeof(v_extras) is distinct from 'array' then

      raise exception 'PPV2: Item inválido.';

    end if;

    v_extra_delta := 0;

    declare

      v_j        integer;

      v_nome_ex  text;

      v_preco_ex numeric;

      v_acc      jsonb := '[]'::jsonb;

    begin

      for v_j in 0 .. jsonb_array_length(v_extras) - 1 loop

        if jsonb_typeof(v_extras->v_j) is distinct from 'string' then

          raise exception 'PPV2: Item inválido.';

        end if;

        v_nome_ex := trim(v_extras->>v_j);

        if v_nome_ex = '' then

          continue;

        end if;

        if exists (

          select 1 from jsonb_array_elements_text(v_acc) t where t = v_nome_ex

        ) then

          continue;

        end if;

        v_preco_ex := null;

        select (a->>'preco')::numeric into v_preco_ex

          from jsonb_array_elements(coalesce(v_prod.adicionais, '[]'::jsonb)) a

         where a->>'nome' = v_nome_ex

         limit 1;

        if not found then

          raise exception 'PPV2: Item inválido.';

        end if;

        v_extra_delta := v_extra_delta + coalesce(v_preco_ex, 0);

        v_acc := v_acc || to_jsonb(v_nome_ex);

      end loop;

      v_extras := v_acc;

    end;

    v_unit := round(v_unit + v_extra_delta, 2);



    -- Ingredientes removidos: só nomes do cadastro, sem preço.

    v_removed := coalesce(v_item->'removedIngredients', '[]'::jsonb);

    if jsonb_typeof(v_removed) is distinct from 'array' then

      v_removed := '[]'::jsonb;

    end if;

    declare

      v_j       integer;

      v_nm      text;

      v_acc_r   jsonb := '[]'::jsonb;

      v_ings    text[] := coalesce(v_prod.ingredientes, '{}'::text[]);

      v_acc_s   jsonb := '[]'::jsonb;

      v_ing     text;

    begin

      for v_j in 0 .. jsonb_array_length(v_removed) - 1 loop

        if jsonb_typeof(v_removed->v_j) is distinct from 'string' then

          continue;

        end if;

        v_nm := trim(v_removed->>v_j);

        if v_nm = '' then continue; end if;

        if coalesce(array_length(v_ings, 1), 0) > 0 then

          if not (v_nm = any (v_ings)) then continue; end if;

        end if;

        if not exists (select 1 from jsonb_array_elements_text(v_acc_r) t where t = v_nm) then

          v_acc_r := v_acc_r || to_jsonb(v_nm);

        end if;

      end loop;

      v_removed := v_acc_r;

      if coalesce(array_length(v_ings, 1), 0) > 0 then

        foreach v_ing in array v_ings loop

          if not exists (

            select 1 from jsonb_array_elements_text(v_removed) t where t = v_ing

          ) then

            v_acc_s := v_acc_s || to_jsonb(v_ing);

          end if;

        end loop;

        v_selected_ing := v_acc_s;

      else

        v_selected_ing := '[]'::jsonb;

      end if;

    end;



    v_obs_item := trim(coalesce(v_item->>'observation', ''));



    v_combo_id := null;

    if v_item ? 'comboPromoId' and jsonb_typeof(v_item->'comboPromoId') <> 'null' then

      begin

        if jsonb_typeof(v_item->'comboPromoId') = 'number' then

          v_combo_id := (v_item->>'comboPromoId')::bigint;

        elsif jsonb_typeof(v_item->'comboPromoId') = 'string'

           and (v_item->>'comboPromoId') ~ '^\d+$' then

          v_combo_id := (v_item->>'comboPromoId')::bigint;

        end if;

      exception when others then

        v_combo_id := null;

      end;

    end if;



    v_itens_out := v_itens_out || jsonb_build_array(

      jsonb_strip_nulls(jsonb_build_object(

        'productId', v_pid,

        'name', v_prod.nome,

        'quantity', v_qty::integer,

        'price', v_unit,

        'selectedOptions', v_sel_opts,

        'extraIngredients', v_extras,

        'removedIngredients', v_removed,

        'observation', v_obs_item,

        'selectedIngredients', v_selected_ing,

        'comboPromoId', v_combo_id

      ))

    );

  end loop;



  -- Observação do pedido no primeiro item (sem coluna nova).

  if v_order_obs is not null then

    v_itens_out := jsonb_set(

      v_itens_out,

      '{0,orderObservation}',

      to_jsonb(v_order_obs),

      true

    );

  end if;



  -- ── Combos: agrupa por comboPromoId, exige receita completa,

  --    distribui o preço fechado; último item fecha o centavo. ─

  declare

    v_cids     bigint[];

    v_cid      bigint;

    v_pr       public.tab_promocoes%rowtype;

    v_recipe   jsonb;

    v_payload  jsonb;

    v_rid      bigint;

    v_k        integer;

    v_key      text;

    v_n        integer;

    v_n2       integer;

    v_soma     numeric;

    v_alvo     numeric;

    v_fator    numeric;

    v_acum     numeric;

    v_last     integer;

    v_obj      jsonb;

    v_q        numeric;

    v_p        numeric;

    v_new      numeric;

    v_data     date := v_agora_loja::date;

    v_dow_p    integer := extract(dow from v_agora_loja)::integer;

    v_hm       text := to_char(v_agora_loja, 'HH24:MI');

    v_hi       text;

    v_hf       text;

    v_ids      jsonb;

  begin

    select coalesce(array_agg(distinct (e->>'comboPromoId')::bigint)

                    filter (where e->>'comboPromoId' is not null), '{}'::bigint[])

      into v_cids

      from jsonb_array_elements(v_itens_out) e;



    foreach v_cid in array v_cids loop

      select * into v_pr

        from public.tab_promocoes

       where id = v_cid and loja_id = p_loja_id;

      if not found

         or coalesce(v_pr.tipo, '') <> 'combo'

         or v_pr.ativo is not true

         or coalesce(v_pr.desconto_valor, 0) <= 0 then

        raise exception 'PPV2: Combo inválido.';

      end if;

      if v_pr.data_inicio is not null and v_data < v_pr.data_inicio then

        raise exception 'PPV2: Combo inválido.';

      end if;

      if v_pr.data_fim is not null and v_data > v_pr.data_fim then

        raise exception 'PPV2: Combo inválido.';

      end if;

      if jsonb_typeof(v_pr.dias_semana) = 'array'

         and jsonb_array_length(v_pr.dias_semana) > 0

         and not (v_pr.dias_semana @> to_jsonb(v_dow_p)) then

        raise exception 'PPV2: Combo inválido.';

      end if;

      v_hi := to_char(v_pr.hora_inicio, 'HH24:MI');

      v_hf := to_char(v_pr.hora_fim,    'HH24:MI');

      if v_hi is not null and v_hm < v_hi then

        raise exception 'PPV2: Combo inválido.';

      end if;

      if v_hf is not null and v_hm > v_hf then

        raise exception 'PPV2: Combo inválido.';

      end if;



      if jsonb_typeof(v_pr.produto_ids) = 'array' and jsonb_array_length(v_pr.produto_ids) > 0 then

        v_ids := v_pr.produto_ids;

      elsif v_pr.produto_id is not null then

        v_ids := jsonb_build_array(v_pr.produto_id);

      else

        raise exception 'PPV2: Combo inválido.';

      end if;



      v_recipe := '{}'::jsonb;

      for v_k in 0 .. jsonb_array_length(v_ids) - 1 loop

        begin

          if jsonb_typeof(v_ids->v_k) = 'number' then

            v_rid := (v_ids->>v_k)::bigint;

          elsif jsonb_typeof(v_ids->v_k) = 'string' and (v_ids->>v_k) ~ '^\d+$' then

            v_rid := (v_ids->>v_k)::bigint;

          else

            v_rid := null;

          end if;

        exception when others then

          v_rid := null;

        end;

        if v_rid is null then

          raise exception 'PPV2: Combo inválido.';

        end if;

        v_recipe := jsonb_set(

          v_recipe,

          array[v_rid::text],

          to_jsonb(coalesce((v_recipe->>v_rid::text)::integer, 0) + 1)

        );

      end loop;



      v_payload := '{}'::jsonb;

      v_soma := 0;

      v_last := null;

      for v_k in 0 .. jsonb_array_length(v_itens_out) - 1 loop

        v_obj := v_itens_out -> v_k;

        if (v_obj->>'comboPromoId')::bigint is not distinct from v_cid then

          v_rid := (v_obj->>'productId')::bigint;

          v_q := coalesce((v_obj->>'quantity')::numeric, 1);

          v_payload := jsonb_set(

            v_payload,

            array[v_rid::text],

            to_jsonb(coalesce((v_payload->>v_rid::text)::numeric, 0) + v_q)

          );

          v_soma := v_soma + coalesce((v_obj->>'price')::numeric, 0) * v_q;

          v_last := v_k;

        end if;

      end loop;



      if v_soma is null or v_soma <= 0 or v_last is null then

        raise exception 'PPV2: Combo inválido.';

      end if;



      -- Conjunto do payload deve ser exatamente a receita, múltiplo inteiro.

      v_n := null;

      for v_key in select jsonb_object_keys(v_payload) loop

        if v_recipe->>v_key is null then

          raise exception 'PPV2: Combo inválido.';

        end if;

      end loop;

      for v_key in select jsonb_object_keys(v_recipe) loop

        if coalesce((v_payload->>v_key)::numeric, 0) <= 0 then

          raise exception 'PPV2: Combo inválido.';

        end if;

        if (v_payload->>v_key)::numeric % (v_recipe->>v_key)::numeric <> 0 then

          raise exception 'PPV2: Combo inválido.';

        end if;

        v_n2 := ((v_payload->>v_key)::numeric / (v_recipe->>v_key)::numeric)::integer;

        if v_n is null then

          v_n := v_n2;

        elsif v_n is distinct from v_n2 then

          raise exception 'PPV2: Combo inválido.';

        end if;

      end loop;

      if v_n is null or v_n < 1 then

        raise exception 'PPV2: Combo inválido.';

      end if;



      v_alvo := round(v_n * v_pr.desconto_valor, 2);

      v_fator := v_alvo / v_soma;

      v_acum := 0;

      for v_k in 0 .. jsonb_array_length(v_itens_out) - 1 loop

        v_obj := v_itens_out -> v_k;

        if (v_obj->>'comboPromoId')::bigint is distinct from v_cid then

          continue;

        end if;

        v_q := coalesce((v_obj->>'quantity')::numeric, 1);

        v_p := coalesce((v_obj->>'price')::numeric, 0);

        if v_k = v_last then

          v_new := round((v_alvo - v_acum) / v_q, 2);

          if v_new < 0 then v_new := 0; end if;

        else

          v_new := round(v_p * v_fator, 2);

          v_acum := v_acum + v_new * v_q;

        end if;

        v_itens_out := jsonb_set(v_itens_out, array[v_k::text, 'price'], to_jsonb(v_new));

      end loop;

    end loop;

  end;



  -- Remove comboPromoId do JSON persistido (não é shape do admin/cozinha).

  declare

    v_k   integer;

    v_obj jsonb;

    v_acc jsonb := '[]'::jsonb;

  begin

    for v_k in 0 .. jsonb_array_length(v_itens_out) - 1 loop

      v_obj := (v_itens_out -> v_k) - 'comboPromoId';

      v_acc := v_acc || jsonb_build_array(v_obj);

    end loop;

    v_itens_out := v_acc;

  end;



  -- Total server-side: SUM(price * quantity).

  select coalesce(sum((e->>'price')::numeric * (e->>'quantity')::numeric), 0)

    into v_total

    from jsonb_array_elements(v_itens_out) e;

  v_total := round(v_total, 2);



  -- Pedido mínimo (externo).

  if v_canal = 'externo' then

    declare

      v_min     numeric := 0;

      v_raw     text;

      v_s       text;

      v_moeda   text;

      v_falta   text;

    begin

      if jsonb_typeof(v_cfg->'pedidoMinimo') = 'number' then

        v_min := coalesce((v_cfg->>'pedidoMinimo')::numeric, 0);

      else

        v_raw := coalesce(v_cfg->>'pedidoMinimo', '');

        v_s := regexp_replace(v_raw, '[^0-9,.]', '', 'g');

        if v_s <> '' then

          if position(',' in v_s) > 0 then

            v_s := replace(replace(v_s, '.', ''), ',', '.');

          end if;

          begin

            v_min := v_s::numeric;

          exception when others then

            v_min := 0;

          end;

        end if;

      end if;

      if v_min > 0 and v_total < v_min then

        v_moeda := 'R$ ' || replace(trim(to_char(round(v_min, 2), '999999990.00')), '.', ',');

        v_falta := 'R$ ' || replace(trim(to_char(round(v_min - v_total, 2), '999999990.00')), '.', ',');

        raise exception 'PPV2: Pedido mínimo de %. Faltam %.', v_moeda, v_falta;

      end if;

    end;

  end if;



  -- ── Pagamento ─────────────────────────────────────────────

  v_exige_pag := (v_canal = 'externo' and v_tipo is distinct from 'local')

    and (

      coalesce((v_cfg->>'pagPix')::boolean, true)

      or coalesce((v_cfg->>'pagCartao')::boolean, true)

      or coalesce((v_cfg->>'pagDinheiro')::boolean, true)

    );



  v_forma_id := nullif(trim(coalesce(p_forma_pagamento_id, '')), '');

  v_forma_label := null;

  v_momento := null;

  v_troco := null;



  if v_exige_pag then

    if not (

      coalesce((v_cfg->>'pagPix')::boolean, true)

      or coalesce((v_cfg->>'pagCartao')::boolean, true)

      or coalesce((v_cfg->>'pagDinheiro')::boolean, true)

    ) then

      raise exception 'PPV2: Nenhuma forma de pagamento está disponível no momento.';

    end if;

    if v_forma_id is null then

      raise exception 'PPV2: Escolha a forma de pagamento.';

    end if;

    if v_forma_id not in ('pix', 'cartao', 'dinheiro') then

      raise exception 'PPV2: Escolha a forma de pagamento.';

    end if;

    if v_forma_id = 'pix'      and coalesce((v_cfg->>'pagPix')::boolean, true) is not true then

      raise exception 'PPV2: Escolha a forma de pagamento.';

    end if;

    if v_forma_id = 'cartao'   and coalesce((v_cfg->>'pagCartao')::boolean, true) is not true then

      raise exception 'PPV2: Escolha a forma de pagamento.';

    end if;

    if v_forma_id = 'dinheiro' and coalesce((v_cfg->>'pagDinheiro')::boolean, true) is not true then

      raise exception 'PPV2: Escolha a forma de pagamento.';

    end if;



    v_forma_label := case v_forma_id

      when 'pix'      then 'PIX'

      when 'cartao'   then 'Cartão'

      when 'dinheiro' then 'Dinheiro'

    end;

    v_momento := case

      when v_canal = 'interno' then 'No caixa'

      when v_tipo = 'entrega'  then 'Na entrega'

      when v_tipo = 'retirada' then 'Na retirada'

      when v_tipo = 'local'    then 'Após o consumo, no fechamento da conta'

      when coalesce((v_cfg->>'pagOnline')::boolean, false) then 'Online'

      else 'No atendimento'

    end;



    if v_forma_id = 'dinheiro' and p_troco_para is not null then

      if p_troco_para <= 0 then

        raise exception 'PPV2: Informe o valor que vai usar para pagar.';

      end if;

      if p_troco_para < v_total then

        raise exception 'PPV2: O valor deve ser de pelo menos % (total do pedido).',

          ('R$ ' || replace(trim(to_char(round(v_total, 2), '999999990.00')), '.', ','));

      end if;

      v_troco := p_troco_para;

    end if;

  end if;



  -- ── INSERT atômico (status server-side; id PED- legado) ───

  for v_try in 1 .. 5 loop

    v_id := 'PED-'

      || lpad((floor(extract(epoch from clock_timestamp()) * 1000)::bigint % 10000000)::text, 7, '0')

      || lpad((floor(random() * 90) + 10)::text, 2, '0');

    begin

      insert into public.tab_pedidos (

        id, mesa, comanda, cliente, cliente_telefone, status, status_pagamento,

        itens, loja_id, pagamento_forma, pagamento_momento, pagamento_troco_para

      ) values (

        v_id, v_mesa_txt, v_comanda, v_cliente, v_telefone,

        'recebido', 'aberto',

        v_itens_out, p_loja_id,

        v_forma_label, v_momento,

        case when v_troco > 0 then v_troco else null end

      );

      return v_id;

    exception when unique_violation then

      if v_try = 5 then

        raise exception 'PPV2: Erro ao enviar o pedido. Tente novamente.';

      end if;

    end;

  end loop;



  raise exception 'PPV2: Erro ao enviar o pedido. Tente novamente.';

end;

$function$
;

alter function public.pub_criar_pedido_v2(
  bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text
) owner to postgres;

revoke all on function public.pub_criar_pedido_v2(
  bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text
) from public;

grant execute on function public.pub_criar_pedido_v2(
  bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text
) to anon, authenticated, service_role, postgres;

-- 2) Probe WFC-2 — mesmo corpo da 164; SOMENTE o literal do manifesto muda
create or replace function public.app_db_release_write_coverage_probe()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_manifest constant jsonb := $manifest${"version":"WFC-2","entries":[{"id":"CORE:app_assert_business_write_allowed/2","kind":"CORE","name":"app_assert_business_write_allowed","signature":"uuid, text","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"f284b560cd4185e127f169b22c193a2b","origin":"160"},{"id":"CORE:app_assert_business_write_allowed_registry_callee_internal/0","kind":"CORE","name":"app_assert_business_write_allowed_registry_callee_internal","signature":"","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"72bed2abe59d6b31ac78763a96d9625f","origin":"162"},{"id":"CORE:app_maintenance_business_write_registry_trigger/0","kind":"CORE","name":"app_maintenance_business_write_registry_trigger","signature":"","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"7c30391e7791bf9f3a407e0d891b9eac","origin":"162"},{"id":"CORE:app_maintenance_business_write_trigger/0","kind":"CORE","name":"app_maintenance_business_write_trigger","signature":"","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"3a043468bb7a368f2136bcbf9fe112dd","origin":"144"},{"id":"CORE:app_maintenance_cutover_barrier_internal/1","kind":"CORE","name":"app_maintenance_cutover_barrier_internal","signature":"boolean","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"047ebd6b8c5f7c2d611078c79259bef7","origin":"155"},{"id":"CORE:app_maintenance_operation_begin_internal/1","kind":"CORE","name":"app_maintenance_operation_begin_internal","signature":"text","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"355a3ea0a38096fa6ae9f00291c189a6","origin":"155"},{"id":"RPC:app_admin_criar_usuario/3","kind":"RPC","name":"app_admin_criar_usuario","signature":"text, text, jsonb","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"a270bf43df9ea5660a98de8abba9e3f2","origin":"162"},{"id":"RPC:app_admin_salvar_usuario/4","kind":"RPC","name":"app_admin_salvar_usuario","signature":"text, text, bigint, jsonb","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"83c1e0bb81a8a9df219c839dc67f02d6","origin":"162"},{"id":"RPC:app_alternar_loja_usuarios/2","kind":"RPC","name":"app_alternar_loja_usuarios","signature":"bigint, boolean","guard":"PLAIN","family":"TENANT_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"effed869a569e7d76ea0fec1e66385b1","origin":"163"},{"id":"RPC:app_atualizar_categoria/2","kind":"RPC","name":"app_atualizar_categoria","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG143_ADMIN_ALLOWLIST","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"4564c1f783c8de3dce412d429d67fd42","origin":"143"},{"id":"RPC:app_atualizar_cupom/13","kind":"RPC","name":"app_atualizar_cupom","signature":"bigint, text, text, text, numeric, numeric, integer, timestamptz, timestamptz, boolean, text, time, time","guard":"PRE_EXISTING","family":"MIG145_CUPONS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"2c923c07d35459ae8a41fbd1011026b0","origin":"145"},{"id":"RPC:app_atualizar_loja/2","kind":"RPC","name":"app_atualizar_loja","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG147_ADMIN_FINAL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"cc9b746b0330781b4e1be41d423f05c1","origin":"147"},{"id":"RPC:app_atualizar_mesa/9","kind":"RPC","name":"app_atualizar_mesa","signature":"bigint, integer, text, integer, text, text, boolean, boolean, boolean","guard":"PRE_EXISTING","family":"MIG143_ADMIN_ALLOWLIST","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"bc349c3460a1c9991b1c9d2c7108f265","origin":"143"},{"id":"RPC:app_atualizar_produto/2","kind":"RPC","name":"app_atualizar_produto","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG146_PRODUTOS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"6935eab87ace6af2f0631cb67c9556d2","origin":"146"},{"id":"RPC:app_atualizar_produtos_fiscal_lote/3","kind":"RPC","name":"app_atualizar_produtos_fiscal_lote","signature":"bigint, bigint[], jsonb","guard":"PRE_EXISTING","family":"FISCAL_RULE_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"3c038ef5f93900dbe888c0fe77402c7e","origin":"146"},{"id":"RPC:app_baixar_estoque_produto/2","kind":"RPC","name":"app_baixar_estoque_produto","signature":"bigint, jsonb","guard":"PLAIN","family":"STOCK","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"8b653ed6b281a8b9f4bf50581ff16433","origin":"162"},{"id":"RPC:app_checkout_begin/2","kind":"RPC","name":"app_checkout_begin","signature":"bigint, text[]","guard":"REGISTRY_OPERATION","family":"OP_CHECKOUT","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"v_operation_id := public.app_maintenance_operation_begin_internal('checkout');","md5":"c396e77fe3fb05b882be9cda91811401","origin":"155"},{"id":"RPC:app_checkout_commit/2","kind":"RPC","name":"app_checkout_commit","signature":"uuid, jsonb","guard":"REGISTRY_OPERATION","family":"OP_CHECKOUT","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(p_operation_id, 'checkout');","md5":"8353a2c135f9d2076bf8a8f5731a7439","origin":"152"},{"id":"RPC:app_criar_categoria/5","kind":"RPC","name":"app_criar_categoria","signature":"bigint, text, bigint, bigint, integer","guard":"CALLEE","family":"CATALOG_ONBOARDING_CALLEE","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed_registry_callee_internal();","md5":"c88b836d176caaa3c8186e8bd1497a84","origin":"162"},{"id":"RPC:app_criar_cupom/13","kind":"RPC","name":"app_criar_cupom","signature":"bigint, text, text, text, numeric, numeric, integer, timestamptz, timestamptz, boolean, text, time, time","guard":"PRE_EXISTING","family":"MIG145_CUPONS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"fd6fff60a3816cff99cb9a72fa779c70","origin":"145"},{"id":"RPC:app_criar_loja/7","kind":"RPC","name":"app_criar_loja","signature":"text, text, text, text, text, text, text","guard":"CALLEE","family":"TENANT_ONBOARDING_CALLEE","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed_registry_callee_internal();","md5":"1aed5b7ef40319099b76a53bcfdc917e","origin":"162"},{"id":"RPC:app_criar_mesa/8","kind":"RPC","name":"app_criar_mesa","signature":"bigint, integer, text, integer, text, text, boolean, boolean","guard":"PRE_EXISTING","family":"MIG143_ADMIN_ALLOWLIST","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"99f83d3cd5935b90e9fb7b1bbe21c3bd","origin":"143"},{"id":"RPC:app_criar_pedido/9","kind":"RPC","name":"app_criar_pedido","signature":"text, text, jsonb, text, text, text, text, numeric, bigint","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"f812a399bf0d5e34501776fb1c3f7076","origin":"162"},{"id":"RPC:app_criar_produto/2","kind":"RPC","name":"app_criar_produto","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG146_PRODUTOS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"103f40ade55e27a25ce0d2b5c549101f","origin":"146"},{"id":"RPC:app_criar_usuario/1","kind":"RPC","name":"app_criar_usuario","signature":"jsonb","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"7c4ec4a4e8968fe773fb9a0ae2d34cdd","origin":"162"},{"id":"RPC:app_definir_senha_hash/2","kind":"RPC","name":"app_definir_senha_hash","signature":"bigint, text","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"4b1072a507391470b9761ad131cbfbe5","origin":"162"},{"id":"RPC:app_dispositivo_registrar/8","kind":"RPC","name":"app_dispositivo_registrar","signature":"text, text, text, text, boolean, text, bigint, uuid","guard":"PRE_EXISTING","family":"MIG148_DEVICE_HEARTBEAT","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"ce42c19bb024796cc6af1ab7cbe4113d","origin":"148"},{"id":"RPC:app_evento_acesso_excluir/1","kind":"RPC","name":"app_evento_acesso_excluir","signature":"uuid","guard":"PRE_EXISTING","family":"MIG147_ADMIN_FINAL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"5e9b50382301318fbc46021aa1686ce4","origin":"147"},{"id":"RPC:app_excluir_categoria/1","kind":"RPC","name":"app_excluir_categoria","signature":"bigint","guard":"PRE_EXISTING","family":"MIG143_ADMIN_ALLOWLIST","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"df52aada3d36ced72bbe5931485978ba","origin":"143"},{"id":"RPC:app_excluir_cupom/1","kind":"RPC","name":"app_excluir_cupom","signature":"bigint","guard":"PRE_EXISTING","family":"MIG145_CUPONS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"c5031f2f45466f0bf4f538f661fcd496","origin":"145"},{"id":"RPC:app_excluir_produto/1","kind":"RPC","name":"app_excluir_produto","signature":"bigint","guard":"PRE_EXISTING","family":"MIG146_PRODUTOS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"b049cedd29a91b3ce4f057cc7e2dddb9","origin":"146"},{"id":"RPC:app_onboarding_criar_categoria/6","kind":"RPC","name":"app_onboarding_criar_categoria","signature":"uuid, bigint, text, bigint, bigint, integer","guard":"REGISTRY_OPERATION","family":"OP_ONBOARDING","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(p_operation_id, 'onboarding');","md5":"beb02949662d79032df0b1c7549e64b0","origin":"151"},{"id":"RPC:app_onboarding_criar_loja/7","kind":"RPC","name":"app_onboarding_criar_loja","signature":"text, text, text, text, text, text, text","guard":"REGISTRY_OPERATION","family":"OP_ONBOARDING","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"v_operation_id := public.app_maintenance_operation_begin_internal('onboarding');","md5":"4f87f47a7bb03c01bd53c751505f5688","origin":"151"},{"id":"RPC:app_onboarding_salvar_emitente/3","kind":"RPC","name":"app_onboarding_salvar_emitente","signature":"uuid, bigint, jsonb","guard":"REGISTRY_OPERATION","family":"OP_ONBOARDING","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(p_operation_id, 'onboarding');","md5":"93c2c2e7956d1fa9599aab280d1b2cec","origin":"151"},{"id":"RPC:app_onboarding_seed_formas_pagamento/2","kind":"RPC","name":"app_onboarding_seed_formas_pagamento","signature":"uuid, bigint","guard":"REGISTRY_OPERATION","family":"OP_ONBOARDING","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(p_operation_id, 'onboarding');","md5":"9dc5c8b7c21112be1a188f187e2fc2e5","origin":"151"},{"id":"RPC:app_pedido_atualizar_cliente/3","kind":"RPC","name":"app_pedido_atualizar_cliente","signature":"text, text, text","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"90ec8ecb342fb931f53981c495b4e2f8","origin":"162"},{"id":"RPC:app_pedido_atualizar_itens/2","kind":"RPC","name":"app_pedido_atualizar_itens","signature":"text, jsonb","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"ff7f3bcfdcf38b73c3cc6efa4e817e72","origin":"162"},{"id":"RPC:app_pedido_atualizar_status/3","kind":"RPC","name":"app_pedido_atualizar_status","signature":"text, text, text","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"29bdf9ebe845cb0c4e1596383a87549d","origin":"162"},{"id":"RPC:app_pedido_marcar_pago/3","kind":"RPC","name":"app_pedido_marcar_pago","signature":"text, text, text","guard":"CALLEE","family":"INTERNAL_ORDER_CHECKOUT_CALLEE","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed_registry_callee_internal();","md5":"c112efa643dfe11a364fe5660987879e","origin":"162"},{"id":"RPC:app_pedido_marcar_setor_pronto/3","kind":"RPC","name":"app_pedido_marcar_setor_pronto","signature":"text, text, text[]","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"ab9e85367c00dcc17dd3ee4ac25f6b98","origin":"162"},{"id":"RPC:app_pedido_solicitar_conta_mesa/2","kind":"RPC","name":"app_pedido_solicitar_conta_mesa","signature":"text, bigint","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"ec268594b4fa62642e1c0a9914b4e140","origin":"162"},{"id":"RPC:app_pedido_transferir_mesa/2","kind":"RPC","name":"app_pedido_transferir_mesa","signature":"text, text","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"86ff3ab2f216ce1e4991b6d6260ac0c7","origin":"162"},{"id":"RPC:app_registrar_pagamento_v2/11","kind":"RPC","name":"app_registrar_pagamento_v2","signature":"uuid, jsonb, numeric, bigint, text, text, bigint, bigint, numeric, jsonb, boolean","guard":"PLAIN","family":"PAYMENT","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"d4d9efe230d0277b4b47b6abc0b6ffe8","origin":"162"},{"id":"RPC:app_reservar_numero_nfce/1","kind":"RPC","name":"app_reservar_numero_nfce","signature":"bigint","guard":"PLAIN","family":"NFCE_EMISSION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"35a665ee68bfaa2f2ec65d36cb97790e","origin":"162"},{"id":"RPC:app_salvar_funcionamento_loja/2","kind":"RPC","name":"app_salvar_funcionamento_loja","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG147_ADMIN_FINAL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"f6713d798f38109ee94413b4500c0208","origin":"147"},{"id":"RPC:app_salvar_usuario/2","kind":"RPC","name":"app_salvar_usuario","signature":"bigint, jsonb","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"078701cc6c89d30c7a4b6a945dc5d43f","origin":"162"},{"id":"RPC:cupom_consumir/7","kind":"RPC","name":"cupom_consumir","signature":"bigint, bigint, numeric, numeric, text, text[], text","guard":"PLAIN","family":"COUPON","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"364ccbbfb7a212e3f8886e8cb5412807","origin":"162"},{"id":"RPC:cupom_consumir/8","kind":"RPC","name":"cupom_consumir","signature":"bigint, bigint, numeric, numeric, text, text[], text, text","guard":"CALLEE","family":"COUPON_CHECKOUT_CALLEE","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed_registry_callee_internal();","md5":"fde8c29834c98ae942b6a527e64cccec","origin":"162"},{"id":"RPC:pub_criar_pedido/11","kind":"RPC","name":"pub_criar_pedido","signature":"bigint, text, text, text, text, jsonb, text, text, integer, bigint, numeric","guard":"PLAIN","family":"PUBLIC_ORDER_LEGACY_071","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"10380c3068fe6794469840bf01fd1008","origin":"162"},{"id":"RPC:pub_criar_pedido_v2/12","kind":"RPC","name":"pub_criar_pedido_v2","signature":"bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text","guard":"PLAIN","family":"PUBLIC_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"7006fcddd1208c6a367269406296ccc7","origin":"169"},{"id":"RPC:pub_solicitar_conta/2","kind":"RPC","name":"pub_solicitar_conta","signature":"bigint, text","guard":"PLAIN","family":"PUBLIC_ORDER_BILL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"9902d71e9d7cb17eeb74d2f5fb2d1def","origin":"162"},{"id":"RPC:pub_solicitar_conta/3","kind":"RPC","name":"pub_solicitar_conta","signature":"bigint, text, boolean","guard":"PLAIN","family":"PUBLIC_ORDER_BILL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"222adbfa71b6b375e444c88183f75e0a","origin":"162"},{"id":"TABLE:fiscal_catalogo_cest","kind":"TABLE","table":"fiscal_catalogo_cest","trigger":"aaa_maintenance_guard_fiscal_catalogo_cest","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_cfop","kind":"TABLE","table":"fiscal_catalogo_cfop","trigger":"aaa_maintenance_guard_fiscal_catalogo_cfop","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_csosn","kind":"TABLE","table":"fiscal_catalogo_csosn","trigger":"aaa_maintenance_guard_fiscal_catalogo_csosn","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_cst_cofins","kind":"TABLE","table":"fiscal_catalogo_cst_cofins","trigger":"aaa_maintenance_guard_fiscal_catalogo_cst_cofins","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_cst_icms","kind":"TABLE","table":"fiscal_catalogo_cst_icms","trigger":"aaa_maintenance_guard_fiscal_catalogo_cst_icms","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_cst_pis","kind":"TABLE","table":"fiscal_catalogo_cst_pis","trigger":"aaa_maintenance_guard_fiscal_catalogo_cst_pis","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_ncm","kind":"TABLE","table":"fiscal_catalogo_ncm","trigger":"aaa_maintenance_guard_fiscal_catalogo_ncm","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_regra","kind":"TABLE","table":"fiscal_regra","trigger":"aaa_maintenance_guard_fiscal_regra","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_regra_versao","kind":"TABLE","table":"fiscal_regra_versao","trigger":"aaa_maintenance_guard_fiscal_regra_versao","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_template","kind":"TABLE","table":"fiscal_template","trigger":"aaa_maintenance_guard_fiscal_template","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_template_regra","kind":"TABLE","table":"fiscal_template_regra","trigger":"aaa_maintenance_guard_fiscal_template_regra","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:loja_fiscal_emitente","kind":"TABLE","table":"loja_fiscal_emitente","trigger":"aaa_maintenance_guard_loja_fiscal_emitente","triggerFunction":"app_maintenance_business_write_registry_trigger","family":"TABLE_TRIGGER_162_REGISTRY_AWARE","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","origin":"162"},{"id":"TABLE:loja_fiscal_nfce","kind":"TABLE","table":"loja_fiscal_nfce","trigger":"aaa_maintenance_guard_loja_fiscal_nfce","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:loja_fiscal_regra","kind":"TABLE","table":"loja_fiscal_regra","trigger":"aaa_maintenance_guard_loja_fiscal_regra","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:pagamento_alocacoes","kind":"TABLE","table":"pagamento_alocacoes","trigger":"aaa_maintenance_guard_pagamento_alocacoes","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:pagamento_eventos","kind":"TABLE","table":"pagamento_eventos","trigger":"aaa_maintenance_guard_pagamento_eventos","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:pagamento_transacoes","kind":"TABLE","table":"pagamento_transacoes","trigger":"aaa_maintenance_guard_pagamento_transacoes","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_cargos","kind":"TABLE","table":"tab_cargos","trigger":"aaa_maintenance_guard_tab_cargos","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_chamados","kind":"TABLE","table":"tab_chamados","trigger":"aaa_maintenance_guard_tab_chamados","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_clientes","kind":"TABLE","table":"tab_clientes","trigger":"aaa_maintenance_guard_tab_clientes","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_dispositivos","kind":"TABLE","table":"tab_dispositivos","trigger":"aaa_maintenance_guard_tab_dispositivos","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_dispositivos_bloqueados","kind":"TABLE","table":"tab_dispositivos_bloqueados","trigger":"aaa_maintenance_guard_tab_dispositivos_bloqueados","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_grupos_opcoes","kind":"TABLE","table":"tab_grupos_opcoes","trigger":"aaa_maintenance_guard_tab_grupos_opcoes","triggerFunction":"app_maintenance_business_write_trigger","family":"MIG144_TABLE_TRIGGERS","classification":"FENCE_GUARD_REQUIRED","origin":"144"},{"id":"TABLE:tab_leads","kind":"TABLE","table":"tab_leads","trigger":"aaa_maintenance_guard_tab_leads","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_opcoes","kind":"TABLE","table":"tab_opcoes","trigger":"aaa_maintenance_guard_tab_opcoes","triggerFunction":"app_maintenance_business_write_trigger","family":"MIG144_TABLE_TRIGGERS","classification":"FENCE_GUARD_REQUIRED","origin":"144"},{"id":"TABLE:tab_pesquisa_satisfacao","kind":"TABLE","table":"tab_pesquisa_satisfacao","trigger":"aaa_maintenance_guard_tab_pesquisa_satisfacao","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_promocoes","kind":"TABLE","table":"tab_promocoes","trigger":"aaa_maintenance_guard_tab_promocoes","triggerFunction":"app_maintenance_business_write_trigger","family":"MIG144_TABLE_TRIGGERS","classification":"FENCE_GUARD_REQUIRED","origin":"144"}],"registry":[{"type":"CHECKOUT","members":["RPC:app_checkout_begin/2","RPC:app_checkout_commit/2","CORE:app_maintenance_operation_begin_internal/1"]},{"type":"ONBOARDING","members":["RPC:app_onboarding_criar_loja/7","RPC:app_onboarding_criar_categoria/6","RPC:app_onboarding_seed_formas_pagamento/2","RPC:app_onboarding_salvar_emitente/3","CORE:app_maintenance_operation_begin_internal/1"]}],"excludedTables":["tab_user_sessions","tab_access_events","tab_access_page_stays"],"excludedWriters":[{"name":"seed_demo_empresa","reason":"SEED_DEMO_SECURITY_INVOKER_SEM_PRIVILEGIO_DIRETO"},{"name":"seed_demo_produto","reason":"SEED_DEMO_SECURITY_INVOKER_SEM_PRIVILEGIO_DIRETO"}]}$manifest$::jsonb;
  v_entry jsonb;
  v_reg jsonb;
  v_id text;
  v_kind text;
  v_name text;
  v_member text;
  v_oid oid;
  v_src text;
  v_norm text;
  v_prefix text;
  v_secdef boolean;
  v_config text[];
  v_owner text;
  v_guard_stmt text;
  v_overloads integer;
  v_expected_overloads integer;
  v_reason text;
  v_missing jsonb := '[]'::jsonb;
  v_unverified jsonb := '[]'::jsonb;
  v_bypass jsonb := '[]'::jsonb;
  v_reg_required jsonb := '[]'::jsonb;
  v_reg_verified jsonb := '[]'::jsonb;
  v_reg_ok boolean;
  v_verified_ids text[] := array[]::text[];
  v_manifest_oids oid[] := array[]::oid[];
  v_required_count integer := 0;
  v_verified_count integer := 0;
  v_tables text[];
  v_written text[];
  v_guarded_tables text[];
  v_dml_re text;
  v_dml_first_re constant text := '\m(?:insert\s+into|delete\s+from)\s+(?!(?:public\.)?(?:app_maintenance_|app_checkout_operation_))[a-z0-9_.]+|\mupdate\s+(?!(?:public\.)?(?:app_maintenance_|app_checkout_operation_))[a-z0-9_.]+\s+set\M';
  v_p record;
  v_t record;
  v_trig record;
  v_role text;
  v_guarded boolean;
  v_can_write boolean;
  v_can_truncate boolean;
  v_exposed boolean;
  v_role_oid oid;
  v_hash text;
  v_persistence jsonb;
  v_inventory_complete boolean := true;
  v_new_events text[] := array[
    'DB_EXECUTION_CLAIMED', 'DB_LOCK_ACQUIRED', 'DB_LOCK_RELEASED', 'DB_WRITE_FENCE_VERIFIED',
    'DB_MIGRATION_FAILED', 'DB_MIGRATION_AMBIGUOUS', 'DB_SMOKE_PASSED', 'DB_SMOKE_FAILED',
    'DB_EXECUTOR_HEARTBEAT_STALE', 'DB_EXECUTION_RECONCILED', 'DB_MAINTENANCE_PHASE_CHANGED'
  ];
begin
  -- ── manifesto: hash determinístico (ordem C, independente de collation) ──
  select encode(
           sha256(convert_to(
             (v_manifest ->> 'version') || E'\n' || coalesce(string_agg(x.line, E'\n' order by x.id collate "C"), ''),
             'UTF8'
           )),
           'hex'
         )
    into v_hash
  from (
    select
      e ->> 'id' as id,
      concat_ws(
        '|',
        e ->> 'id',
        e ->> 'kind',
        coalesce(e ->> 'name', e ->> 'table'),
        coalesce(e ->> 'signature', ''),
        coalesce(e ->> 'trigger', ''),
        coalesce(e ->> 'md5', '')
      ) as line
    from jsonb_array_elements(v_manifest -> 'entries') as e
  ) as x;

  -- ── entradas requeridas ──
  for v_entry in select value from jsonb_array_elements(v_manifest -> 'entries')
  loop
    v_required_count := v_required_count + 1;
    v_id := v_entry ->> 'id';
    v_kind := v_entry ->> 'kind';
    v_reason := null;

    if v_kind in ('RPC', 'CORE') then
      v_name := v_entry ->> 'name';
      v_oid := to_regprocedure('public.' || v_name || '(' || (v_entry ->> 'signature') || ')');
      if v_oid is null then
        v_missing := v_missing || jsonb_build_array(v_id);
        continue;
      end if;
      v_manifest_oids := v_manifest_oids || v_oid;

      select p.prosrc, p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner)
        into v_src, v_secdef, v_config, v_owner
      from pg_proc as p
      where p.oid = v_oid;

      select count(*) into v_overloads
      from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = v_name;

      select count(*) into v_expected_overloads
      from jsonb_array_elements(v_manifest -> 'entries') as x
      where x ->> 'name' = v_name and x ->> 'kind' in ('RPC', 'CORE');

      v_norm := regexp_replace(
        regexp_replace(
          regexp_replace(lower(replace(v_src, E'\r', '')), '/\*.*?\*/', ' ', 'g'),
          '--[^\n]*', ' ', 'g'
        ),
        '\s+', ' ', 'g'
      );

      if not coalesce(v_secdef, false) then
        v_reason := 'NOT_SECURITY_DEFINER';
      elsif v_owner is distinct from 'postgres' then
        v_reason := 'OWNER_DRIFT';
      elsif v_config is null or not exists (select 1 from unnest(v_config) as c where c like 'search_path=%') then
        v_reason := 'SEARCH_PATH_MISSING';
      elsif v_overloads is distinct from v_expected_overloads then
        v_reason := 'OVERLOAD_DRIFT';
      elsif md5(replace(v_src, E'\r', '')) is distinct from (v_entry ->> 'md5') then
        v_reason := 'BODY_DRIFT';
      elsif v_kind = 'RPC' then
        v_guard_stmt := lower(v_entry ->> 'guardStatement');
        if v_guard_stmt is null or v_guard_stmt = '' or position(v_guard_stmt in v_norm) = 0 then
          v_reason := 'GUARD_ABSENT';
        else
          v_prefix := split_part(v_norm, v_guard_stmt, 1);
          if v_prefix ~ v_dml_first_re then
            v_reason := 'GUARD_AFTER_MUTATION';
          end if;
        end if;
      end if;

    elsif v_kind = 'TABLE' then
      v_name := v_entry ->> 'table';
      v_oid := to_regclass('public.' || v_name);
      if v_oid is null then
        v_missing := v_missing || jsonb_build_array(v_id);
        continue;
      end if;
      select t.tgenabled, t.tgtype, t.tgfoid
        into v_trig
      from pg_trigger as t
      where t.tgrelid = v_oid
        and t.tgname = (v_entry ->> 'trigger')
        and not t.tgisinternal;
      if not found then
        v_reason := 'TRIGGER_ABSENT';
      elsif v_trig.tgenabled not in ('O', 'A')
         or (v_trig.tgtype & 1) <> 0
         or (v_trig.tgtype & 2) <> 2
         or (v_trig.tgtype & 4) <> 4
         or (v_trig.tgtype & 8) <> 8
         or (v_trig.tgtype & 16) <> 16 then
        v_reason := 'TRIGGER_NOT_BEFORE_STATEMENT_IUD';
      elsif v_trig.tgfoid is distinct from (to_regprocedure('public.' || (v_entry ->> 'triggerFunction') || '()'))::oid then
        v_reason := 'TRIGGER_FUNCTION_DRIFT';
      end if;
    else
      v_reason := 'KIND_UNKNOWN';
    end if;

    if v_reason is null then
      v_verified_count := v_verified_count + 1;
      v_verified_ids := v_verified_ids || v_id;
    else
      v_unverified := v_unverified || jsonb_build_array(v_id || ':' || v_reason);
    end if;
  end loop;

  -- ── cobertura do Operation Registry ──
  select p.prosrc into v_src
  from pg_proc as p
  where p.oid = to_regprocedure('public.app_maintenance_operation_begin_internal(text)');

  for v_reg in select value from jsonb_array_elements(v_manifest -> 'registry')
  loop
    v_reg_required := v_reg_required || jsonb_build_array(v_reg ->> 'type');
    v_reg_ok := v_src is not null
      and position(('''' || (v_reg ->> 'type') || '''') in v_src) > 0;
    for v_member in select value from jsonb_array_elements_text(v_reg -> 'members')
    loop
      if not (v_member = any (v_verified_ids)) then
        v_reg_ok := false;
      end if;
    end loop;
    if v_reg_ok then
      v_reg_verified := v_reg_verified || jsonb_build_array(v_reg ->> 'type');
    end if;
  end loop;

  -- ── inventário derivado do CATÁLOGO: tabelas de negócio ──
  select array_agg(c.relname::text order by c.relname::text)
    into v_tables
  from pg_class as c
  join pg_namespace as n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and c.relname !~ '^(app_db_release_|app_backup_runs|app_schema_validation_results|app_maintenance_|app_release_|app_active_sessions|app_checkout_operation_)'
    and c.relname not in (
      select value from jsonb_array_elements_text(v_manifest -> 'excludedTables')
    );

  if v_tables is null or coalesce(array_length(v_tables, 1), 0) = 0 then
    v_inventory_complete := false;
    v_unverified := v_unverified || jsonb_build_array('INVENTORY:NO_BUSINESS_TABLES_FOUND');
  else
    v_dml_re := '\m(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?)\s+(?:only\s+)?(?:public\.)?"?('
      || array_to_string(v_tables, '|') || ')"?\M';

    -- tabelas com trigger de write fence habilitado (statement-level, BEFORE I/U/D)
    select coalesce(array_agg(distinct c.relname::text), array[]::text[])
      into v_guarded_tables
    from pg_trigger as t
    join pg_class as c on c.oid = t.tgrelid
    join pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and not t.tgisinternal
      and t.tgenabled in ('O', 'A')
      and (t.tgtype & 1) = 0
      and (t.tgtype & 2) = 2
      and (t.tgtype & 4) = 4
      and (t.tgtype & 8) = 8
      and (t.tgtype & 16) = 16
      and t.tgfoid in (
        (to_regprocedure('public.app_maintenance_business_write_trigger()'))::oid,
        (to_regprocedure('public.app_maintenance_business_write_registry_trigger()'))::oid
      );

    -- funções executáveis por anon/authenticated que escrevem em tabela de negócio
    for v_p in
      select p.oid as oid, p.proname::text as proname,
             pg_get_function_identity_arguments(p.oid) as args, p.prosrc as prosrc
      from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prokind = 'f'
        and p.prorettype <> 'pg_catalog.trigger'::regtype
        and (
          has_function_privilege('anon', p.oid, 'EXECUTE')
          or has_function_privilege('authenticated', p.oid, 'EXECUTE')
        )
    loop
      v_norm := lower(regexp_replace(replace(v_p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'));
      if (v_norm ~ v_dml_re)
         or (v_norm ~ '\mexecute\M' and v_norm ~ '\m(insert|update|delete)\M') then
        select array_agg(distinct x[1]) into v_written
        from regexp_matches(v_norm, v_dml_re, 'g') as t(x);

        if not (v_p.oid = any (v_manifest_oids))
           and not (v_written is not null and v_written <@ v_guarded_tables)
           and not exists (
             select 1
             from jsonb_array_elements(v_manifest -> 'excludedWriters') as x
             where x ->> 'name' = v_p.proname
           ) then
          v_inventory_complete := false;
          v_unverified := v_unverified || jsonb_build_array(
            'UNCLASSIFIED_WRITER:' || v_p.proname || '(' || v_p.args || ')'
          );
        end if;
      end if;
    end loop;

    -- ── exposição de escrita DIRETA em tabela por anon/authenticated ──
    for v_t in
      select c.oid as oid, c.relname::text as relname, c.relrowsecurity as rls
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind in ('r', 'p')
        and c.relname::text = any (v_tables)
      order by c.relname::text
    loop
      v_guarded := exists (
        select 1
        from pg_trigger as t
        where t.tgrelid = v_t.oid
          and not t.tgisinternal
          and t.tgenabled in ('O', 'A')
          and (t.tgtype & 1) = 0
          and (t.tgtype & 2) = 2
          and (t.tgtype & 4) = 4
          and (t.tgtype & 8) = 8
          and (t.tgtype & 16) = 16
          and t.tgfoid in (
            (to_regprocedure('public.app_maintenance_business_write_trigger()'))::oid,
            (to_regprocedure('public.app_maintenance_business_write_registry_trigger()'))::oid
          )
      );

      foreach v_role in array array['anon', 'authenticated']
      loop
        v_can_truncate := has_table_privilege(v_role, v_t.oid, 'TRUNCATE');
        v_can_write := has_table_privilege(v_role, v_t.oid, 'INSERT')
          or has_table_privilege(v_role, v_t.oid, 'UPDATE')
          or has_table_privilege(v_role, v_t.oid, 'DELETE')
          or has_any_column_privilege(v_role, v_t.oid, 'INSERT')
          or has_any_column_privilege(v_role, v_t.oid, 'UPDATE');

        if v_can_truncate then
          v_bypass := v_bypass || jsonb_build_array(
            jsonb_build_object('table', v_t.relname, 'role', v_role, 'mode', 'TRUNCATE_PRIVILEGE')
          );
        elsif v_can_write and not v_guarded then
          select r.oid into v_role_oid from pg_roles as r where r.rolname = v_role;
          v_exposed := (not v_t.rls)
            or exists (
              select 1
              from pg_policy as pol
              where pol.polrelid = v_t.oid
                and pol.polcmd in ('*', 'a', 'w', 'd')
                and (pol.polroles = '{0}'::oid[] or v_role_oid = any (pol.polroles))
            );
          if v_exposed then
            v_bypass := v_bypass || jsonb_build_array(
              jsonb_build_object(
                'table', v_t.relname,
                'role', v_role,
                'mode', case when v_t.rls then 'RLS_POLICY_ALLOWS_WRITE' else 'NO_RLS' end
              )
            );
          end if;
        end if;
      end loop;
    end loop;
  end if;

  -- ── evidência de persistência (mapeia PERSISTENCE_GAPS do I2C2; true = gap aberto) ──
  v_persistence := jsonb_build_object(
    'LEASE_GENERATION_NOT_PERSISTED',
      coalesce(not exists (
        select 1 from pg_attribute as a
        where a.attrelid = to_regclass('public.app_db_release_executions')
          and a.attname = 'lease_generation' and not a.attisdropped and a.attnotnull
      ), true),
    'ACTIVE_EXECUTION_UNIQUENESS_NOT_ENFORCED',
      coalesce(not exists (
        select 1
        from pg_index as i
        join pg_class as ic on ic.oid = i.indexrelid
        where i.indrelid = to_regclass('public.app_db_release_executions')
          and ic.relname = 'app_db_release_executions_active_target_uidx'
          and i.indisunique and i.indisvalid and i.indpred is not null
      ), true),
    'PLAN_CORRELATION_UNIQUENESS_NOT_ENFORCED',
      coalesce(not exists (
        select 1 from pg_constraint as c
        where c.conrelid = to_regclass('public.app_db_release_executions')
          and c.conname = 'app_db_release_executions_plan_correlation_uidx'
          and c.contype = 'u'
      ), true),
    'AUDIT_TAXONOMY_INCOMPLETE',
      coalesce(not (
        select bool_and(position(('''' || ev || '''') in d.def) > 0)
        from unnest(v_new_events) as ev,
             (select pg_get_constraintdef(c.oid) as def
              from pg_constraint as c
              where c.conrelid = to_regclass('public.app_maintenance_events')
                and c.conname = 'app_maintenance_events_event_type_check') as d
      ), true),
    'MAINTENANCE_DB_EDGE_RPCS_MISSING',
      (
        to_regprocedure('public.app_maintenance_db_orchestration_transition(uuid, text, bigint, text, integer, text, uuid, text, text, jsonb)') is null
        or to_regprocedure('public.app_maintenance_db_orchestration_abort_to_normal(uuid, text, bigint, integer, uuid, text, text, jsonb)') is null
      ),
    'LOGIN_GATE_WRITER_MISSING',
      (
        to_regprocedure('public.app_maintenance_db_orchestration_login_gate(uuid, text, bigint, integer, text, uuid, text, text, jsonb)') is null
        or not exists (
          select 1 from pg_trigger as t
          where t.tgrelid = to_regclass('public.app_maintenance_state')
            and t.tgname = 'app_maintenance_login_gate_guard_trg'
            and not t.tgisinternal and t.tgenabled in ('O', 'A')
        )
      ),
    'DB_BINDING_RPC_MISSING',
      (to_regprocedure('public.app_maintenance_db_orchestration_start(uuid, text, bigint, integer, uuid, text, uuid, text, text, jsonb)') is null),
    'REOPEN_GUARD_FOR_DB_BINDING_MISSING',
      coalesce(not (
        exists (
          select 1 from pg_proc as p
          where p.oid = to_regprocedure('public.app_maintenance_orchestration_binding_guard()')
            and position('DB_BINDING_RELEASE_UNSAFE' in p.prosrc) > 0
        )
        and exists (
          select 1 from pg_trigger as t
          where t.tgrelid = to_regclass('public.app_maintenance_state')
            and t.tgname = 'app_maintenance_orchestration_binding_guard_trg'
            and not t.tgisinternal and t.tgenabled in ('O', 'A')
        )
      ), true)
  );

  return jsonb_build_object(
    'manifestVersion', v_manifest ->> 'version',
    'manifestHash', v_hash,
    'inventoryComplete', v_inventory_complete,
    'requiredPathCount', v_required_count,
    'verifiedPathCount', v_verified_count,
    'missingPaths', v_missing,
    'unverifiedPaths', v_unverified,
    'directWriteBypasses', v_bypass,
    'registryCoverage', jsonb_build_object(
      'required', v_reg_required,
      'verified', v_reg_verified,
      'complete', (jsonb_array_length(v_reg_required) > 0 and v_reg_required = v_reg_verified)
    ),
    'persistence', v_persistence,
    'evaluatedAt', to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
end;
$$;

comment on function public.app_db_release_write_coverage_probe() is
  'RPC server-only, READ-ONLY (STABLE). Prova de cobertura do write fence derivada do catálogo (pg_proc/pg_trigger/pg_class/pg_policy/privilégios): assinatura, SECURITY DEFINER, owner, search_path, fingerprint md5 do corpo, sentinela do guard ANTES da primeira mutação, triggers de tabela, cobertura do registry, funções escritoras NÃO classificadas e privilégio de escrita direta de anon/authenticated. manifestVersion + manifestHash deterministicos; qualquer drift => incompleto. Sem segredos. Manifesto atualizado pela migration 164 (WFC-2, 79 entradas, inclui RPC:app_alternar_loja_usuarios/2 da migration 163); a migration 162 preserva o literal histórico de 78 entradas em seu próprio texto (imutável). Literal atualizado pela migration 169 (RPC:pub_criar_pedido_v2/12 origin 169).';

revoke all on function public.app_db_release_write_coverage_probe() from public, anon, authenticated, service_role;
grant execute on function public.app_db_release_write_coverage_probe() to service_role;
alter function public.app_db_release_write_coverage_probe() owner to postgres;

-- 3) POSTCHECK fail-closed
do $$
declare
  v_oid oid;
  v_md5 text;
  v_probe jsonb;
  v_reason text;
begin
  v_oid := to_regprocedure('public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)');
  select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 is distinct from '7006fcddd1208c6a367269406296ccc7' then
    raise exception 'postcheck 169: corpo de pub_criar_pedido_v2 divergente (md5 %)', v_md5;
  end if;
  if has_function_privilege('public', v_oid, 'EXECUTE') then
    raise exception 'postcheck 169: PUBLIC com EXECUTE em pub_criar_pedido_v2';
  end if;
  if not (has_function_privilege('anon', v_oid, 'EXECUTE') and has_function_privilege('authenticated', v_oid, 'EXECUTE')) then
    raise exception 'postcheck 169: ACL pública de pub_criar_pedido_v2 incompleta';
  end if;

  v_probe := public.app_db_release_write_coverage_probe();
  if v_probe ->> 'manifestVersion' is distinct from 'WFC-2' then
    raise exception 'postcheck 169: manifestVersion inesperado (%).', v_probe ->> 'manifestVersion';
  end if;
  if v_probe ->> 'manifestHash' is distinct from '066562a5e26b0e6855b734e0a9beb958bb96ecbed3319477b3c3f9dac7e492df' then
    raise exception 'postcheck 169: manifestHash não bate com o manifesto JS atual (esperado %, obtido %).',
      '066562a5e26b0e6855b734e0a9beb958bb96ecbed3319477b3c3f9dac7e492df', v_probe ->> 'manifestHash';
  end if;
  if (v_probe -> 'missingPaths') @> '["RPC:pub_criar_pedido_v2/12"]'::jsonb then
    raise exception 'postcheck 169: RPC:pub_criar_pedido_v2/12 ausente no probe.';
  end if;
  select u into v_reason
  from jsonb_array_elements_text(v_probe -> 'unverifiedPaths') as u
  where u like 'RPC:pub_criar_pedido_v2/12:%'
  limit 1;
  if v_reason is not null then
    raise exception 'postcheck 169: RPC:pub_criar_pedido_v2/12 não verificado pelo probe (%).', v_reason;
  end if;
end $$;

commit;
