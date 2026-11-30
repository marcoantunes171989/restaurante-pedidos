// Gera supabase/migrations/240_write_fence_inventario_completo.sql
// programaticamente: nunca digitar o literal $manifest$ à mão (milhares de
// caracteres) - sempre serializar a partir de server/db-release-write-fence-manifest.js.
// Rode com: node scripts/dev/gerar-migration-240.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import crypto from "node:crypto";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");
const MIGRATIONS_DIR = resolve(root, "supabase/migrations");

const md5 = (text) => crypto.createHash("md5").update(text, "utf8").digest("hex");
const lf = (text) => text.replace(/\r\n/g, "\n");
const readMigration = (name) => lf(readFileSync(resolve(MIGRATIONS_DIR, name), "utf8"));

function functionBodyIn(sql, name) {
  const re = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${name}\\s*\\([\\s\\S]*?\\bas\\s+(\\$[a-z_0-9]*\\$)([\\s\\S]*?)\\1\\s*;`, "i");
  const match = re.exec(sql);
  return match ? match[2] : null;
}

const { WRITE_FENCE_MANIFEST, WRITE_FENCE_MANIFEST_HASH } = await import(pathToFileURL(resolve(root, "server/db-release-write-fence-manifest.js")));

const sql169 = readMigration("169_pub_criar_pedido_v2_write_fence_reaplicado.sql");
const body169 = functionBodyIn(sql169, "app_db_release_write_coverage_probe");
if (!body169) throw new Error("probe body da 169 não encontrado");
const md5Body169 = md5(body169);

const literalRe = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/;
if (!literalRe.test(body169)) throw new Error("literal $manifest$ não encontrado no corpo da 169");
const newLiteral = `$manifest$${JSON.stringify(WRITE_FENCE_MANIFEST)}$manifest$::jsonb`;
const body240 = body169.replace(literalRe, newLiteral);
const md5Body240 = md5(body240);

const entryAlternar = WRITE_FENCE_MANIFEST.entries.find((e) => e.id === "RPC:app_alternar_loja_usuarios/2");
if (!entryAlternar) throw new Error("RPC:app_alternar_loja_usuarios/2 ausente no manifesto");

const sql = `-- ════════════════════════════════════════════════════════════
--  240 — Write fence (WFC-2): inventário completo do manifesto.
--
--  Escopo-release: hml
--
--  Depende da 162/164/169 (probe), que são HML-only — por isso esta
--  migration também fica só em HML por enquanto.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Corrige 2 problemas do manifesto (server/db-release-write-fence-
--  manifest.js), achados enquanto a 169 era a "última palavra" do probe
--  (ver docs/dev/plano-write-fence-inventario-completo.md):
--
--  1) 9 entradas com md5/origin desatualizados: 212_travas_nas_funcoes.sql
--     (27/11) reaplicou SET search_path em 9 RPCs do grupo (preservando
--     o guard do write fence que já existia no corpo), mas o manifesto
--     ainda apontava para o md5/origin ANTERIOR a essa reaplicação:
--     app_alternar_loja_usuarios/2, app_atualizar_loja/2, app_criar_pedido/9,
--     app_pedido_atualizar_itens/2, app_pedido_atualizar_status/3,
--     app_pedido_marcar_pago/3, app_pedido_transferir_mesa/2,
--     cupom_consumir/7, cupom_consumir/8 — todas com origin "212" agora.
--
--  2) 41 escritores de negócio (migrations 173-234) nunca classificados:
--     adicionados a excludedWriters (não afeta WRITE_FENCE_MANIFEST_HASH,
--     que só olha "entries") com a razão de cada um (controle do próprio
--     release/manutenção, emissão fiscal, caixa/estoque, fidelidade,
--     pedido de entrega e rate limit — todos fora do escopo do PDB-I2D1
--     hoje; nenhum ganha o guard de verdade nesta migration).
--
--  164 → 169 → 240 é uma cadeia de 3 gerações que se verificam entre si
--  (mesmo padrão que a 169 já usa sobre a 164: ESTENDE a cadeia, nunca
--  reescreve o passado). Só o literal do manifesto muda; o resto do
--  corpo do probe é idêntico ao da 169.
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    ${md5Body169}  corpo do probe na 169 (literal anterior)
--    ${md5Body240}  corpo desta migration (reaplicação idempotente)
--
--  Corpo final do probe: md5(prosrc) = ${md5Body240}
--  Manifesto WFC-2 após esta migration (computeManifestHash()):
--    ${WRITE_FENCE_MANIFEST_HASH}
--
--  Ordem: requer 160/162 (app_assert_business_write_allowed), 164 e 169
--  (probe). Não altera tabelas, triggers, RLS, policies, pub_criar_pedido_v2
--  nem qualquer outra função de negócio — só o corpo (read-only, STABLE)
--  de app_db_release_write_coverage_probe().
--
--  Reversível: função STABLE/read-only (o probe não muta nada) — reverter
--  é só reaplicar o CREATE OR REPLACE da migration 169 por inteiro (corpo
--  com md5(prosrc) = ${md5Body169}), sem rodar nada desta migration.
-- Rollback:
-- select 1; -- reverter = reaplicar a migration 169 (169_pub_criar_pedido_v2_write_fence_reaplicado.sql) por inteiro
-- ════════════════════════════════════════════════════════════

begin;

-- 0) Pré-condições + pré-imagem (fail-closed)
do $pre$
declare
  v_oid oid;
  v_md5 text;
begin
  if to_regprocedure('public.app_db_release_write_coverage_probe()') is null then
    raise exception 'migration 240: precheck — app_db_release_write_coverage_probe() ausente (aplique 162/164/169 antes)';
  end if;

  v_oid := to_regprocedure('public.app_db_release_write_coverage_probe()');
  select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 not in ('${md5Body169}', '${md5Body240}') then
    raise exception 'migration 240: pré-imagem desconhecida do probe (md5 %) — fail-closed', v_md5;
  end if;

  -- RPC:app_alternar_loja_usuarios/2 precisa já existir com o corpo da 212
  -- (implementação de verdade; 163 era só proposta, nunca aplicada).
  v_oid := to_regprocedure('public.app_alternar_loja_usuarios(bigint, boolean)');
  if v_oid is null then
    raise exception 'migration 240: app_alternar_loja_usuarios(bigint, boolean) ausente — aplique 212 antes';
  end if;
  select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 is distinct from '${entryAlternar.md5}' then
    raise exception 'migration 240: app_alternar_loja_usuarios com corpo inesperado (md5 %) — fail-closed', v_md5;
  end if;
end;
$pre$;

-- 1) Probe WFC-2 — mesmo corpo da 169; SOMENTE o literal do manifesto muda
create or replace function public.app_db_release_write_coverage_probe()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$${body240}$$;

comment on function public.app_db_release_write_coverage_probe() is
  'RPC server-only, READ-ONLY (STABLE). Prova de cobertura do write fence derivada do catálogo (pg_proc/pg_trigger/pg_class/pg_policy/privilégios): assinatura, SECURITY DEFINER, owner, search_path, fingerprint md5 do corpo, sentinela do guard ANTES da primeira mutação, triggers de tabela, cobertura do registry, funções escritoras NÃO classificadas e privilégio de escrita direta de anon/authenticated. manifestVersion + manifestHash deterministicos; qualquer drift => incompleto. Literal atualizado pela migration 240 (9 entradas com md5/origin de 212_travas_nas_funcoes.sql corrigidos + 41 excludedWriters classificados; ver docs/dev/plano-write-fence-inventario-completo.md).';

revoke all on function public.app_db_release_write_coverage_probe() from public, anon, authenticated, service_role;
grant execute on function public.app_db_release_write_coverage_probe() to service_role;
alter function public.app_db_release_write_coverage_probe() owner to postgres;

-- 2) POSTCHECK fail-closed
do $$
declare
  v_probe jsonb;
  v_reason text;
begin
  v_probe := public.app_db_release_write_coverage_probe();
  if v_probe ->> 'manifestVersion' is distinct from 'WFC-2' then
    raise exception 'postcheck 240: manifestVersion inesperado (%).', v_probe ->> 'manifestVersion';
  end if;
  if v_probe ->> 'manifestHash' is distinct from '${WRITE_FENCE_MANIFEST_HASH}' then
    raise exception 'postcheck 240: manifestHash não bate com o manifesto JS atual (esperado %, obtido %).',
      '${WRITE_FENCE_MANIFEST_HASH}', v_probe ->> 'manifestHash';
  end if;
  if (v_probe -> 'missingPaths') @> '["RPC:app_alternar_loja_usuarios/2"]'::jsonb then
    raise exception 'postcheck 240: RPC:app_alternar_loja_usuarios/2 ausente no probe.';
  end if;
  select u into v_reason
  from jsonb_array_elements_text(v_probe -> 'unverifiedPaths') as u
  where u like 'RPC:app_alternar_loja_usuarios/2:%'
  limit 1;
  if v_reason is not null then
    raise exception 'postcheck 240: RPC:app_alternar_loja_usuarios/2 não verificado pelo probe (%).', v_reason;
  end if;
  if jsonb_array_length(coalesce(v_probe -> 'missingPaths', '[]'::jsonb)) <> 0 then
    raise exception 'postcheck 240: missingPaths deveria estar vazio (%).', v_probe -> 'missingPaths';
  end if;
end $$;

commit;
`;

writeFileSync(resolve(MIGRATIONS_DIR, "240_write_fence_inventario_completo.sql"), sql, "utf8");
console.log("Escrito: supabase/migrations/240_write_fence_inventario_completo.sql");
console.log("md5Body169 =", md5Body169);
console.log("md5Body240 =", md5Body240);
console.log("WRITE_FENCE_MANIFEST_HASH =", WRITE_FENCE_MANIFEST_HASH);
