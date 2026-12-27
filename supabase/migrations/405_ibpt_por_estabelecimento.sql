-- ════════════════════════════════════════════════════════════
--  405 — Tributos aproximados (IBPT) por estabelecimento, pela API oficial
--  Escopo-release: prod
--
--  Antes: a tabela de cada estado (190) era importada à mão e vencia sem ninguém ver.
--  Agora: a empresa cadastra o token dela no "De Olho no Imposto". O servidor consulta as
--  alíquotas só dos NCM que ela usa, guarda aqui e renova sozinho, todo dia. A tabela
--  importada do estado continua valendo como reserva.
--
--  O token fica no Vault e só o servidor (service_role) lê: nunca volta para a tela.
--  Depende da 175, 185 e 190. O agendamento usa a URL e o segredo do Monitor SEFAZ (339/348):
--  sem eles, nada é disparado e o botão "Atualizar agora" continua funcionando.
--  Aditiva e idempotente. Não altera produto, regra fiscal nem nota já emitida.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   do $r$ begin
--     if to_regclass('cron.job') is not null then
--       execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'pp-fiscal-ibpt'$q$;
--     end if;
--   end $r$;
--   delete from vault.secrets where id in (select vault_secret_id from public.loja_fiscal_ibpt);
--   drop function if exists public.fiscal_disparar_ibpt(), public.app_fiscal_ibpt_api_resumo(bigint), public.app_fiscal_ibpt_da_loja(bigint),
--     public.app_fiscal_ibpt_lojas_pendentes(integer), public.app_fiscal_ibpt_api_gravar(bigint, text, jsonb, text, text[]),
--     public.app_fiscal_ibpt_para_atualizar(bigint, boolean), public.app_fiscal_ibpt_token_remover(bigint),
--     public.app_fiscal_ibpt_token_salvar(bigint, text), public.app_fiscal_ibpt_ncms_em_uso(bigint);
--   drop table if exists public.loja_fiscal_ibpt_ncm, public.loja_fiscal_ibpt;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.fiscal_ibpt_tabela') is null or to_regprocedure('public.app_fiscal_loja_servidor(bigint)') is null
     or to_regprocedure('public.app_fiscal_pode_configurar(bigint)') is null then
    raise exception 'precheck 405: aplique as migrations 175, 185 e 190 antes.';
  end if;
  if to_regprocedure('vault.create_secret(text, text, text, uuid)') is null then
    raise exception 'precheck 405: extensão supabase_vault ausente.';
  end if;
end $$;

create table if not exists public.loja_fiscal_ibpt (
  loja_id         bigint primary key references public.tab_lojas(id) on delete cascade,
  vault_secret_id uuid not null,
  token_em        timestamptz not null default now(),
  tentativa_em    timestamptz,
  sucesso_em      timestamptz,
  erro            text,
  sem_aliquota    text[] not null default '{}'
);
create table if not exists public.loja_fiscal_ibpt_ncm (
  loja_id         bigint not null references public.loja_fiscal_ibpt(loja_id) on delete cascade,
  ncm             text not null check (ncm ~ '^[0-9]{8}$'),
  uf              text not null check (uf ~ '^[A-Z]{2}$'),
  nf              numeric(6,2) not null check (nf between 0 and 100),
  imp             numeric(6,2) not null check (imp between 0 and 100),
  est             numeric(6,2) not null check (est between 0 and 100),
  mun             numeric(6,2) not null check (mun between 0 and 100),
  versao          text not null,
  chave           text,
  fonte           text,
  vigencia_inicio date not null,
  vigencia_fim    date not null,
  consultado_em   timestamptz not null default now(),
  primary key (loja_id, ncm)
);
alter table public.loja_fiscal_ibpt     enable row level security;
alter table public.loja_fiscal_ibpt_ncm enable row level security;
revoke all on table public.loja_fiscal_ibpt, public.loja_fiscal_ibpt_ncm from public, anon, authenticated;

-- NCM que podem sair na nota: o do produto (cadastro ou ficha) e o da regra fiscal ligada a ele.
create or replace function public.app_fiscal_ibpt_ncms_em_uso(p_loja_id bigint)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct c.cod order by c.cod), '{}')
    from public.tab_produtos p
    left join public.tab_fiscal_ncm n on n.id = p.ncm_id and n.loja_id = p.loja_id
    left join public.loja_fiscal_regra r on r.id = p.loja_fiscal_regra_id and r.loja_id = p.loja_id
    cross join lateral (select regexp_replace(coalesce(x, ''), '\D', '', 'g') as cod
                          from unnest(array[n.codigo, p.fiscal ->> 'ncm', r.ncm_codigo]) x) c
   where p.loja_id = p_loja_id and p.ativo is not false and c.cod ~ '^[0-9]{8}$';
$$;

create or replace function public.app_fiscal_ibpt_token_salvar(p_loja_id bigint, p_token text)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid; v_token text := trim(coalesce(p_token, ''));
begin
  if char_length(v_token) not between 8 and 400 then return jsonb_build_object('ok', false, 'code', 'TOKEN_INVALIDO'); end if;
  if not exists (select 1 from public.tab_lojas where id = p_loja_id) then return jsonb_build_object('ok', false, 'code', 'LOJA_INVALIDA'); end if;
  select vault_secret_id into v_id from public.loja_fiscal_ibpt where loja_id = p_loja_id for update;
  if v_id is not null then
    perform vault.update_secret(v_id, v_token);
    update public.loja_fiscal_ibpt set token_em = now(), tentativa_em = null, erro = null where loja_id = p_loja_id;
  else
    v_id := vault.create_secret(v_token, format('fiscal/%s/ibpt/%s', p_loja_id, gen_random_uuid()), format('Token do IBPT da loja %s (migration 405)', p_loja_id));
    insert into public.loja_fiscal_ibpt (loja_id, vault_secret_id) values (p_loja_id, v_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Desconectar apaga o token e as alíquotas: a loja volta a usar a tabela do estado.
create or replace function public.app_fiscal_ibpt_token_remover(p_loja_id bigint)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  delete from public.loja_fiscal_ibpt where loja_id = p_loja_id returning vault_secret_id into v_id;
  if v_id is not null then delete from vault.secrets where id = v_id; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- O que o servidor precisa para consultar. Sem p_forcar, só NCM novo, consultado há mais de 7 dias ou a 10 dias de vencer.
create or replace function public.app_fiscal_ibpt_para_atualizar(p_loja_id bigint, p_forcar boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public, vault as $$
declare v_token text; v_loja jsonb; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select s.decrypted_secret into v_token from public.loja_fiscal_ibpt i join vault.decrypted_secrets s on s.id = i.vault_secret_id where i.loja_id = p_loja_id;
  if coalesce(v_token, '') = '' then return jsonb_build_object('ok', false, 'code', 'SEM_TOKEN'); end if;
  v_loja := public.app_fiscal_loja_servidor(p_loja_id);
  return jsonb_build_object('ok', true, 'token', v_token, 'documento', v_loja ->> 'documento', 'uf', upper(trim(v_loja -> 'emitente' ->> 'uf')),
    'ncms', coalesce((select jsonb_agg(u.cod order by u.cod) from unnest(public.app_fiscal_ibpt_ncms_em_uso(p_loja_id)) u(cod)
      where p_forcar or not exists (select 1 from public.loja_fiscal_ibpt_ncm t where t.loja_id = p_loja_id and t.ncm = u.cod
        and t.uf = upper(trim(v_loja -> 'emitente' ->> 'uf')) and t.vigencia_fim >= v_hoje + 10 and t.consultado_em > now() - interval '7 days')), '[]'::jsonb));
end;
$$;

-- Guarda o que veio da API. Com erro, mantém as alíquotas que já existiam.
create or replace function public.app_fiscal_ibpt_api_gravar(p_loja_id bigint, p_uf text, p_itens jsonb, p_erro text default null, p_sem text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_qtd integer; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not exists (select 1 from public.loja_fiscal_ibpt where loja_id = p_loja_id) then return jsonb_build_object('ok', false, 'code', 'SEM_TOKEN'); end if;
  insert into public.loja_fiscal_ibpt_ncm as t (loja_id, ncm, uf, nf, imp, est, mun, versao, chave, fonte, vigencia_inicio, vigencia_fim, consultado_em)
  select p_loja_id, i ->> 'ncm', upper(p_uf), (i ->> 'nf')::numeric, (i ->> 'imp')::numeric, (i ->> 'est')::numeric, (i ->> 'mun')::numeric,
         i ->> 'versao', nullif(i ->> 'chave', ''), nullif(i ->> 'fonte', ''), (i ->> 'vigenciaInicio')::date, (i ->> 'vigenciaFim')::date, now()
    from jsonb_array_elements(case when jsonb_typeof(p_itens) = 'array' then p_itens else '[]'::jsonb end) i
  on conflict (loja_id, ncm) do update set uf = excluded.uf, nf = excluded.nf, imp = excluded.imp, est = excluded.est, mun = excluded.mun, versao = excluded.versao,
         chave = excluded.chave, fonte = excluded.fonte, vigencia_inicio = excluded.vigencia_inicio, vigencia_fim = excluded.vigencia_fim, consultado_em = excluded.consultado_em
   -- Versão que ainda não começou não derruba a que vale hoje.
   where excluded.vigencia_inicio <= v_hoje or t.vigencia_fim < v_hoje or t.uf <> excluded.uf;
  get diagnostics v_qtd = row_count;
  update public.loja_fiscal_ibpt set tentativa_em = now(), erro = left(p_erro, 60), sem_aliquota = coalesce(p_sem, '{}'),
         sucesso_em = case when p_erro is null then now() else sucesso_em end
   where loja_id = p_loja_id;
  return jsonb_build_object('ok', true, 'gravados', v_qtd);
end;
$$;

-- Lojas que ainda não foram atualizadas hoje. Falha de comunicação tenta de novo; token recusado ou cadastro incompleto só voltam no dia seguinte.
create or replace function public.app_fiscal_ibpt_lojas_pendentes(p_limite integer default 25)
returns bigint[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x.loja_id), '{}') from (
    select i.loja_id from public.loja_fiscal_ibpt i join public.tab_lojas l on l.id = i.loja_id and l.ativo is not false
     where i.tentativa_em is null
        or (i.tentativa_em at time zone 'America/Sao_Paulo')::date < (now() at time zone 'America/Sao_Paulo')::date
        or (i.erro = 'INDISPONIVEL' and i.tentativa_em < now() - interval '50 minutes')
     order by i.tentativa_em nulls first limit greatest(1, least(p_limite, 200))) x;
$$;

-- Alíquotas vigentes da loja, no formato do emissor ({meta, ncm}). Nulo = usa a tabela do estado.
create or replace function public.app_fiscal_ibpt_da_loja(p_loja_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (
    select t.* from public.loja_fiscal_ibpt_ncm t
     where t.loja_id = p_loja_id and t.uf = public.app_fiscal_ibpt_uf_da_loja(p_loja_id)
       and (now() at time zone 'America/Sao_Paulo')::date between t.vigencia_inicio and t.vigencia_fim
  ), m as (select * from v order by vigencia_fim, consultado_em desc limit 1)
  select jsonb_build_object(
    'meta', (select jsonb_build_object('uf', m.uf, 'versao', m.versao, 'chave', coalesce(m.chave, ''), 'fonte', coalesce(m.fonte, ''),
               'vigenciaInicio', to_char(m.vigencia_inicio, 'DD/MM/YYYY'), 'vigenciaFim', to_char(m.vigencia_fim, 'DD/MM/YYYY')) from m),
    'ncm', (select jsonb_object_agg(v.ncm, jsonb_build_object('nf', v.nf, 'imp', v.imp, 'est', v.est, 'mun', v.mun)) from v))
   where exists (select 1 from v);
$$;

-- Situação para a tela. Nunca devolve o token.
create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[];
begin
  if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
  if not found then return jsonb_build_object('ok', true, 'ligado', false); end if;
  v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
  v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
  select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
  return jsonb_build_object('ok', true, 'ligado', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
    'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
    'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim');
end;
$$;

create or replace function public.fiscal_disparar_ibpt()
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if cardinality(public.app_fiscal_ibpt_lojas_pendentes(1)) = 0 then return; end if;
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'sefaz_monitor_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'sefaz_monitor_secret';
  if coalesce(v_secret, '') = '' then select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'release_executor_secret'; end if;
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then return; end if; -- Vault não configurado neste ambiente.
  perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-sefaz-monitor-secret', v_secret),
    body := jsonb_build_object('acao', 'fiscal_ibpt_rotina'), timeout_milliseconds := 50000);
exception when others then
  return; -- a atualização nunca derruba nada
end $$;

revoke all on function public.app_fiscal_ibpt_ncms_em_uso(bigint) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_token_salvar(bigint, text) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_token_remover(bigint) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_para_atualizar(bigint, boolean) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_api_gravar(bigint, text, jsonb, text, text[]) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_lojas_pendentes(integer) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_da_loja(bigint) from public, anon, authenticated;
revoke all on function public.fiscal_disparar_ibpt() from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_api_resumo(bigint) from public, anon;
grant execute on function public.app_fiscal_ibpt_token_salvar(bigint, text) to service_role;
grant execute on function public.app_fiscal_ibpt_token_remover(bigint) to service_role;
grant execute on function public.app_fiscal_ibpt_para_atualizar(bigint, boolean) to service_role;
grant execute on function public.app_fiscal_ibpt_api_gravar(bigint, text, jsonb, text, text[]) to service_role;
grant execute on function public.app_fiscal_ibpt_lojas_pendentes(integer) to service_role;
grant execute on function public.app_fiscal_ibpt_da_loja(bigint) to service_role;
grant execute on function public.app_fiscal_ibpt_api_resumo(bigint) to authenticated;

-- De hora em hora, das 7h23 às 12h23 de Brasília; para sozinho quando todas as lojas do dia estão em dia.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-fiscal-ibpt';
    perform cron.schedule('pp-fiscal-ibpt', '23 10-15 * * *', 'select public.fiscal_disparar_ibpt()');
  end if;
end $$;

notify pgrst, 'reload schema';
