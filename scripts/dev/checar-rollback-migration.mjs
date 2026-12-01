#!/usr/bin/env node
// Uso: node scripts/dev/checar-rollback-migration.mjs <arquivo.sql>
// Sai 0 e não imprime nada quando o bloco "-- Rollback:" está OK (ou a
// migration é anterior à regra / só do HML). Caso contrário imprime o motivo
// e sai 1. Usado pelo hook do Claude Code ao editar migrations.
import fs from "node:fs";
import path from "node:path";
import {
  verificarRollbackMigration, numeroDaMigration, PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO,
} from "../../server/migration-rollback-check.js";

const arquivo = process.argv[2];
if (!arquivo || !fs.existsSync(arquivo)) process.exit(0);
const nome = path.basename(arquivo);
if ((numeroDaMigration(nome) ?? 0) < PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO) process.exit(0);
const r = verificarRollbackMigration(fs.readFileSync(arquivo, "utf8"), nome);
if (r.ok) process.exit(0);
process.stdout.write(`${nome}: ${r.motivo}`);
process.exit(1);
