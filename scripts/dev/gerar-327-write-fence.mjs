// Gera supabase/migrations/327_write_fence_modulos_excludedwriter.sql a partir da 325:
// mesmo corpo do probe, só o literal do manifesto ganha o escritor da 326 (módulos por empresa).
// Uso: node scripts/dev/gerar-327-write-fence.mjs
import { writeFileSync } from "node:fs";
import { functionBodyIn, lf, md5, readMigration } from "../../tests/server/helpers/migration-sql.js";

const NOME = "app_db_release_write_coverage_probe";
const ULTIMO = '{"name":"app_conta_fechar_com_parciais","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"}';
const NOVO = '{"name":"app_loja_liberacao_salvar","reason":"PLATAFORMA_PLANOS_FORA_DO_ESCOPO_PDB_I2D1"}';

const sql325 = lf(readMigration("325_write_fence_pagamento_parcial_excludedwriters.sql"));
let corpo = sql325.slice(sql325.indexOf("do $pre$"));
if (corpo.split(ULTIMO).length !== 2) throw new Error("literal da 325 não encontrado");
corpo = corpo.replace(ULTIMO, `${ULTIMO},${NOVO}`)
  .replaceAll("migration 325:", "migration 327:")
  .replace("to_regprocedure('public.app_conta_receber_parcial(text, text[], text, numeric, jsonb, text, bigint)') is null",
    "to_regprocedure('public.app_loja_liberacao_salvar(bigint, text, text, text, numeric, text)') is null")
  .replace("app_conta_receber_parcial ausente — aplique 324 antes", "app_loja_liberacao_salvar ausente — aplique 326 antes")
  .replace("305 antes da 325", "305/325 antes da 327");

// Aceita o probe da 325 ou o desta migration.
const aceitos = [md5(functionBodyIn(sql325, NOME)), md5(functionBodyIn(corpo, NOME))];
corpo = corpo.replace(/v_md5 not in \([^)]*\)/, `v_md5 not in (${aceitos.map((h) => `'${h}'`).join(", ")})`);

const cabecalho = `-- ════════════════════════════════════════════════════════════
--  327 — Write fence (WFC-2): 1 escritor fora do escopo (módulos por empresa, 326).
--
--  Escopo-release: hml
--
--  Depende do probe (162/164/169/.../325), que é HML-only — por isso só em HML.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Motivo: a 326 cria app_loja_liberacao_salvar, que grava só em tab_loja_liberacoes
--  e no histórico (cadastro da plataforma, só administrador geral; não é pedido,
--  caixa nem fiscal). Só o literal do manifesto muda.
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    ${aceitos[0]}  probe da 325
--    ${aceitos[1]}  esta migration (reaplicação idempotente)
--
--  Ordem: requer a 326.
-- Rollback:
-- select 1; -- reverter = reaplicar a migration 325 por inteiro
-- ════════════════════════════════════════════════════════════

`;
writeFileSync(new URL("../../supabase/migrations/327_write_fence_modulos_excludedwriter.sql", import.meta.url), cabecalho + corpo);
console.log("327 gerada", aceitos);
