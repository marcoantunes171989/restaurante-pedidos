-- Teste de isolamento entre empresas (422). Rodar SÓ na homologação, a cada publicação.
-- Simula um gestor de cada empresa, com token que mente (outra empresa + super admin), contra todas as tabelas
-- com loja_id. Termina SEMPRE em erro de propósito, para desfazer tudo:
--   "APROVADO ..."  = nenhuma falha          "REPROVADO ..." = lista das falhas
do $t$
declare
  t record; u record; q text; n bigint; falhas text := ''; testes int := 0; outra bigint; cli bigint; cup text;
begin
  perform set_config('statement_timeout', '110s', true);
  for u in select * from public.tab_usuarios loop
    perform set_config('request.jwt.claims', json_build_object('role','authenticated','email',u.email,'loja_id',-1,'super_admin',true)::text, true);
    testes := testes + 1;
    if public.app_loja_id() is distinct from (case when u.ativo is not false then u.loja_id end)
       or public.app_is_super() is distinct from (u.ativo is not false and coalesce(u.super_admin, false)) then
      falhas := falhas || E'\nidentidade do usuário ' || u.id;
    end if;
  end loop;

  for u in select distinct on (loja_id) * from public.tab_usuarios
            where perfil = 'Gestor' and loja_id is not null and ativo is not false and not coalesce(super_admin, false) order by loja_id, id loop
    select l.id into outra from public.tab_lojas l where l.id <> u.loja_id order by l.id limit 1;
    perform set_config('request.jwt.claims', json_build_object('role','authenticated','email',u.email,'loja_id',outra,'super_admin',true)::text, true);

    for t in select c.relname r from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'loja_id' and not a.attisdropped
              where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
      foreach q in array array[
        format('select 1 from public.%I where loja_id <> %s', t.r, u.loja_id),
        format('update public.%I set loja_id = loja_id where loja_id <> %s', t.r, u.loja_id),
        format('delete from public.%I where loja_id <> %s', t.r, u.loja_id),
        format('update public.%I set loja_id = %s where loja_id = %s', t.r, outra, u.loja_id)] loop
        testes := testes + 1;
        begin
          execute 'set local role authenticated'; execute q; get diagnostics n = row_count; execute 'reset role';
          raise exception using errcode = 'ZZ002', message = n::text;
        exception
          when sqlstate 'ZZ002' then
            if sqlerrm::bigint > 0 then falhas := falhas || format(E'\nloja %s, %s linha(s): %s', u.loja_id, sqlerrm, q); end if;
          when others then null; -- recusado: é o esperado
        end;
      end loop;
    end loop;

    select id into cli from public.tab_clientes where loja_id <> u.loja_id and empresa_convenio_id is not null limit 1;
    if cli is not null then
      testes := testes + 1;
      begin
        perform public.app_convenio_cliente_definir_pin(cli, '4821');
        falhas := falhas || format(E'\nloja %s trocou o PIN do cliente %s de outra empresa', u.loja_id, cli);
      exception when others then null; end;
    end if;

    select codigo into cup from public.tab_cupons where loja_id <> u.loja_id and loja_id is not null limit 1;
    if cup is not null then
      testes := testes + 1;
      if public.cupom_validar(null, cup, 1000, 'interno') ->> 'status' <> 'nao_encontrado'
         and not exists (select 1 from public.tab_cupons k where upper(k.codigo) = upper(cup) and (k.loja_id = u.loja_id or k.loja_id is null)) then
        falhas := falhas || format(E'\nloja %s consultou cupom de outra empresa', u.loja_id);
      end if;
    end if;

    testes := testes + 1;
    begin
      execute 'set local role authenticated';
      insert into storage.objects (bucket_id, name) values ('produto-imagens', outra || '/teste.png');
      execute 'reset role';
      falhas := falhas || format(E'\nloja %s enviou imagem para a pasta da loja %s', u.loja_id, outra);
    exception when others then null; end;
    execute 'reset role';
  end loop;

  -- Aparelho de aviso: mesmo pedindo outra empresa, fica na do cadastro; marcar como lida continua funcionando.
  for u in select * from public.tab_usuarios where loja_id is not null and ativo is not false and not coalesce(super_admin, false) loop
    select l.id into outra from public.tab_lojas l where l.id <> u.loja_id order by l.id limit 1;
    perform set_config('request.jwt.claims', json_build_object('role','authenticated','email',u.email)::text, true);
    testes := testes + 1;
    begin
      execute 'set local role authenticated';
      insert into public.tab_push_subscriptions (endpoint, p256dh, auth_chave, loja_id) values ('teste-422-' || u.id, 'x', 'x', outra);
      update public.tab_push_subscriptions set loja_id = outra where endpoint = 'teste-422-' || u.id;
      select count(*) into n from public.tab_push_subscriptions where endpoint = 'teste-422-' || u.id and loja_id = u.loja_id;
      update public.tab_notificacoes set lido_em = now() where usuario_id = u.id;
      execute 'reset role';
      if n <> 1 then falhas := falhas || E'\naparelho do usuário ' || u.id || ' ficou em outra empresa'; end if;
    exception when others then falhas := falhas || E'\navisos do usuário ' || u.id || ': ' || sqlerrm; end;
    execute 'reset role';
  end loop;

  testes := testes + 1;
  if has_function_privilege('anon', 'public.cupom_validar(bigint,text,numeric,text)', 'execute') then
    falhas := falhas || E'\nvisitante anônimo consulta cupom';
  end if;

  raise exception '% (% verificações; tudo desfeito)%', case when falhas = '' then 'APROVADO' else 'REPROVADO' end, testes, falhas;
end $t$;
