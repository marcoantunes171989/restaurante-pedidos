// Gera supabase/migrations/346_write_fence_ifood_excludedwriters.sql a partir da 327:
// mesmo corpo do probe, só o literal do manifesto ganha os escritores da 345 (pedidos do iFood).
// Uso: node scripts/dev/gerar-346-write-fence.mjs
import { writeFileSync } from "node:fs";
import { functionBodyIn, lf, md5, readMigration } from "../../tests/server/helpers/migration-sql.js";

const NOME = "app_db_release_write_coverage_probe";
const ULTIMO = '{"name":"app_loja_liberacao_salvar","reason":"PLATAFORMA_PLANOS_FORA_DO_ESCOPO_PDB_I2D1"}';
// As quatro já chamam app_assert_business_write_allowed no próprio corpo (345).
const NOVOS = ["app_ifood_criar_pedido", "app_ifood_cancelar", "app_ifood_vincular", "app_ifood_baixar"]
  .map((n) => `{"name":"${n}","reason":"IFOOD_GUARD_NO_CORPO_FORA_DO_ESCOPO_PDB_I2D1"}`).join(",");

const sql327 = lf(readMigration("327_write_fence_modulos_excludedwriter.sql"));
let corpo = sql327.slice(sql327.indexOf("do $pre$"));
if (corpo.split(ULTIMO).length !== 2) throw new Error("literal da 327 não encontrado");
corpo = corpo.replace(ULTIMO, `${ULTIMO},${NOVOS}`)
  .replaceAll("migration 327:", "migration 346:")
  .replace("to_regprocedure('public.app_loja_liberacao_salvar(bigint, text, text, text, numeric, text)') is null",
    "to_regprocedure('public.app_ifood_baixar(bigint)') is null")
  .replace("app_loja_liberacao_salvar ausente — aplique 326 antes", "app_ifood_baixar ausente — aplique 345 antes")
  .replace("305/325 antes da 327", "305/325/327 antes da 346");

// Aceita o probe da 327 ou o desta migration.
const aceitos = [md5(functionBodyIn(sql327, NOME)), md5(functionBodyIn(corpo, NOME))];
corpo = corpo.replace(/v_md5 not in \([^)]*\)/, `v_md5 not in (${aceitos.map((h) => `'${h}'`).join(", ")})`);

const cabecalho = `-- ════════════════════════════════════════════════════════════
--  346 — Write fence (WFC-2): 4 escritores fora do escopo (pedidos do iFood, 345).
--
--  Escopo-release: hml
--
--  Depende do probe (162/164/169/.../327), que é HML-only — por isso só em HML.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Motivo: a 345 cria funções que gravam pedido, pagamento e caixa vindos do iFood.
--  As quatro chamam app_assert_business_write_allowed antes de gravar (a manutenção
--  as bloqueia); só o literal do manifesto muda.
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    ${aceitos[0]}  probe da 327
--    ${aceitos[1]}  esta migration (reaplicação idempotente)
--
--  Ordem: requer a 345.
-- Rollback:
-- select 1; -- reverter = reaplicar a migration 327 por inteiro
-- ════════════════════════════════════════════════════════════

`;
writeFileSync(new URL("../../supabase/migrations/346_write_fence_ifood_excludedwriters.sql", import.meta.url), cabecalho + corpo);
console.log("346 gerada", aceitos);
