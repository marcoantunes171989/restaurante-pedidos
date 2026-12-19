#!/usr/bin/env node
// Uso: node scripts/dev/checar-rollback-migration.mjs <arquivo.sql>
//
// Termina com código 0 e sem imprimir nada quando o bloco "-- Rollback:" está
// correto (ou quando a migration é anterior à regra, ou só vale para o HML).
// Caso contrário imprime o motivo e termina com código 1. É chamado pelo hook
// do Claude Code sempre que uma migration é editada.
import fs from "node:fs";
import path from "node:path";
import {
  verificarRollbackMigration,
  numeroDaMigration,
  PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO,
} from "../../server/migration-rollback-check.js";

const caminhoDoArquivo = process.argv[2];
if (!caminhoDoArquivo || !fs.existsSync(caminhoDoArquivo)) process.exit(0);

const nomeDoArquivo = path.basename(caminhoDoArquivo);
const numero = numeroDaMigration(nomeDoArquivo) ?? 0;
if (numero < PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO) process.exit(0);

const resultado = verificarRollbackMigration(fs.readFileSync(caminhoDoArquivo, "utf8"), nomeDoArquivo);
if (resultado.ok) process.exit(0);

process.stdout.write(`${nomeDoArquivo}: ${resultado.motivo}`);
process.exit(1);
