// Gera supabase/migrations/323_write_fence_pagamento_parcial_excludedwriters.sql a partir da 307:
// mesmo corpo do probe, só o literal do manifesto ganha os 3 escritores da 322 (pagamento parcial).
// Uso: node scripts/dev/gerar-323-write-fence.mjs
import { writeFileSync } from "node:fs";
import { functionBodyIn, lf, md5, readMigration } from "../../tests/server/helpers/migration-sql.js";

const NOME = "app_db_release_write_coverage_probe";
const ULTIMO = '{"name":"app_entregador_localizacao_registrar","reason":"ENTREGA_APP_ENTREGADOR_FORA_DO_ESCOPO_PDB_I2D1"}';
const NOVOS = ["app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais"]
  .map((n) => `{"name":"${n}","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"}`);

const sql305 = lf(readMigration("305_write_fence_caixa_cancelar_conta_excludedwriter.sql"));
const sql307 = lf(readMigration("307_write_fence_localizacao_entregador_excludedwriter.sql"));
let corpo = sql307.slice(sql307.indexOf("do $pre$"));
if (corpo.split(ULTIMO).length !== 2) throw new Error("literal da 307 não encontrado");
corpo = corpo.replace(ULTIMO, [ULTIMO, ...NOVOS].join(","))
  .replaceAll("migration 307:", "migration 323:")
  .replace("to_regprocedure('public.app_entregador_localizacao_registrar(double precision, double precision, real, real, real)') is null",
    "to_regprocedure('public.app_conta_receber_parcial(text, text[], text, numeric, jsonb, text, bigint)') is null")
  .replace("app_entregador_localizacao_registrar(double precision, double precision, real, real, real) ausente — aplique 306 antes",
    "app_conta_receber_parcial ausente — aplique 322 antes")
  .replace("aplique 162/164/169/240/256/262/264/280/287/290/293/305 antes", "aplique 162/164/169/240/256/262/264/280/287/290/293/305 antes da 323");

// Aceita o probe da 305 (a 307 pode não ter sido aplicada), da 307 ou desta migration.
const aceitos = [md5(functionBodyIn(sql305, NOME)), md5(functionBodyIn(sql307, NOME)), md5(functionBodyIn(corpo, NOME))];
corpo = corpo.replace(/v_md5 not in \('[0-9a-f]{32}', '[0-9a-f]{32}'\)/, `v_md5 not in (${aceitos.map((h) => `'${h}'`).join(", ")})`);

const cabecalho = `-- ════════════════════════════════════════════════════════════
--  323 — Write fence (WFC-2): 3 escritores fora do escopo (pagamento parcial, 322).
--
--  Escopo-release: hml
--
--  Depende do probe (162/164/169/.../305), que é HML-only — por isso só em HML.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Motivo: a migration 322 cria funções de caixa que gravam em tab_caixa_mov e
--  tab_conta_parciais. São do domínio caixa/fechamento de conta, fora do escopo
--  do PDB-I2D1 (mesmo motivo de app_fechar_conta). Só o literal do manifesto muda.
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    ${aceitos[0]}  probe da 305
--    ${aceitos[1]}  probe da 307
--    ${aceitos[2]}  esta migration (reaplicação idempotente)
--
--  Ordem: requer a 322.
-- Rollback:
-- select 1; -- reverter = reaplicar a migration 307 (ou 305) por inteiro
-- ════════════════════════════════════════════════════════════

`;
writeFileSync(new URL("../../supabase/migrations/323_write_fence_pagamento_parcial_excludedwriters.sql", import.meta.url), cabecalho + corpo);
console.log("323 gerada", aceitos);
