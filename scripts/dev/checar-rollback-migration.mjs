#!/usr/bin/env node
// Como usar: node scripts/dev/checar-rollback-migration.mjs <arquivo.sql>
//
// Termina com código 0 e sem imprimir nada quando o bloco "-- Rollback:" está
// correto (ou quando a migration é anterior à regra, ou só vale para o HML).
// Caso contrário imprime o motivo e termina com código 1. É chamado pelo hook
// do Claude Code sempre que uma migration é editada.
import { existsSync, readFileSync } from "node:fs";
import { basename as nomeBase } from "node:path";
import {
  verificarRollbackMigration as conferirBlocoDeRollback,
  numeroDaMigration,
  PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO,
} from "../../server/migration-rollback-check.js";

const caminhoDoArquivo = process.argv[2];
if (!caminhoDoArquivo || !existsSync(caminhoDoArquivo)) process.exit(0);

const nomeDoArquivo = nomeBase(caminhoDoArquivo);
const numero = numeroDaMigration(nomeDoArquivo) ?? 0;
if (numero < PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO) process.exit(0);

const { ok, motivo } = conferirBlocoDeRollback(readFileSync(caminhoDoArquivo, "utf8"), nomeDoArquivo);
if (ok) process.exit(0);

const mensagem = `${nomeDoArquivo}: ${motivo}`;
process.stdout.write(mensagem);
process.exit(1);
