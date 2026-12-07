-- ════════════════════════════════════════════════════════════
--  294 — Ensaio dos scripts de banco no PROD antes de aplicar
--
--  Só faz sentido na PRODUÇÃO, onde existe o executor da 231 (vai pelo próprio
--  "Atualizar Produção"). No HML não há tab_release_migracao_*: o precheck recusa.
--
--  Incidente de 07/12/2026: a publicação parou no PROD com "EXECUTE of
--  transaction commands is not implemented" (285 tinha begin/commit soltos).
--  O executor foi corrigido (server/migration-sql-prod.js), mas qualquer
--  OUTRO erro (dependência que só existe no HML, sintaxe, rollback quebrado
--  — já aconteceu com a 276 em 06/12) só aparecia no meio da atualização.
--
--  app_release_migration_simular(chave, arquivos[], sqls[], rollbacks[]):
--    • confere a mesma chave de app_release_migration_apply (231/281);
--    • pula arquivo cuja última linha de log é um apply bem-sucedido
--      (retomada de uma atualização interrompida — mesma regra da 281);
--    • roda TODOS os sqls, na ordem, e depois TODOS os rollbacks, na ordem
--      inversa — exatamente o caminho de uma atualização que falha e volta;
--    • SEMPRE desfaz tudo no fim (erro de propósito capturado no próprio
--      bloco): nada fica aplicado, nada é gravado no log.
--  Devolve { ok:true, simuladas } ou { ok:false, arquivo, fase, erro }.
--
--  Write fence (HML): sem INSERT/UPDATE/DELETE no corpo; o probe e o teste
--  estático não a tratam como escritor de negócio. Não toca em nenhuma
--  tabela nem na função de aplicar.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop function if exists public.app_release_migration_simular(text, text[], text[], text[]);

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_release_migracao_chave') is null or to_regclass('public.tab_release_migracao_log') is null then
    raise exception 'precheck 294: falta o executor de migrations do PROD (migration 231); nada foi alterado.';
  end if;
end $$;

create or replace function public.app_release_migration_simular(
  p_chave text, p_arquivos text[], p_sqls text[], p_rollbacks text[]
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash      text;
  v_n         integer := coalesce(array_length(p_arquivos, 1), 0);
  v_i         integer;
  v_atual     text := null;
  v_fase      text := 'apply';
  v_erro      text := null;
  v_rodou     boolean[] := array[]::boolean[];
  v_simuladas integer := 0;
  v_ultimo_tipo text;
  v_ultimo_ok   boolean;
begin
  select chave_hash into v_hash from public.tab_release_migracao_chave where id = 1;
  if v_hash is null
     or p_chave is null
     or char_length(p_chave) < 32
     or encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') <> v_hash then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_n is distinct from coalesce(array_length(p_sqls, 1), 0)
     or v_n is distinct from coalesce(array_length(p_rollbacks, 1), 0) then
    return jsonb_build_object('ok', false, 'erro', 'parametros_invalidos', 'fase', 'apply');
  end if;

  begin
    -- 1) Aplica, na ordem (pulando o que já está aplicado — retomada).
    for v_i in 1 .. v_n loop
      v_atual := p_arquivos[v_i];
      if v_atual is null or v_atual !~ '^[0-9]{3,4}_[a-z0-9_-]{1,80}\.sql$' then
        v_erro := 'arquivo_invalido';
        exit;
      end if;
      v_ultimo_tipo := null; v_ultimo_ok := null;
      select l.tipo, l.sucesso into v_ultimo_tipo, v_ultimo_ok
        from public.tab_release_migracao_log l
       where l.arquivo = v_atual
       order by l.criado_em desc, l.id desc
       limit 1;
      if coalesce(v_ultimo_tipo = 'apply' and v_ultimo_ok = true, false) then
        v_rodou := v_rodou || false;
        continue;
      end if;
      if p_sqls[v_i] is null or btrim(p_sqls[v_i]) = '' then
        v_erro := 'sql_vazio';
        exit;
      end if;
      execute p_sqls[v_i];
      v_rodou := v_rodou || true;
      v_simuladas := v_simuladas + 1;
    end loop;

    -- 2) Volta tudo, na ordem inversa — o mesmo caminho de uma atualização que falha.
    if v_erro is null then
      v_fase := 'rollback';
      for v_i in reverse v_n .. 1 loop
        if not v_rodou[v_i] then continue; end if;
        v_atual := p_arquivos[v_i];
        if p_rollbacks[v_i] is null or btrim(p_rollbacks[v_i]) = '' then
          v_erro := 'rollback_vazio';
          exit;
        end if;
        execute p_rollbacks[v_i];
      end loop;
    end if;

    -- 3) Sempre desfaz o ensaio.
    raise exception using errcode = 'PPSIM', message = 'ensaio_desfeito';
  exception
    when sqlstate 'PPSIM' then
      null;
    when others then
      v_erro := sqlerrm;
  end;

  if v_erro is not null then
    return jsonb_build_object('ok', false, 'arquivo', v_atual, 'fase', v_fase, 'erro', v_erro);
  end if;
  return jsonb_build_object('ok', true, 'simuladas', v_simuladas);
end;
$$;

revoke all on function public.app_release_migration_simular(text, text[], text[], text[]) from public;
grant execute on function public.app_release_migration_simular(text, text[], text[], text[]) to anon, authenticated;

notify pgrst, 'reload schema';
