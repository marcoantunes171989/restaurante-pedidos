// ------------------------------------------------------
//  Conferência do bloco "-- Rollback:" das migrations.
//
//  Usa a MESMA leitura do "Atualizar Produção" (parseRollbackSql e
//  escopoDaMigration) e acrescenta uma proteção: texto de comentário que
//  "vaza" para dentro do SQL de rollback. Caso real: a migration 245 trazia
//  "Rode primeiro no HOMOLOGAÇÃO..." logo depois do bloco, e o rollback
//  quebraria com erro de sintaxe em PROD.
//
//  Quem usa:
//    • tests/server/migrations-rollback.test.js: barra commit ou publicação
//      de migration nova que não tenha rollback válido (lint + build + testes);
//    • .claude/skills/migrations-supabase/hook-on-migration-change.sh: avisa
//      assim que a migration é criada ou editada.
// ------------------------------------------------------
import { escopoDaMigration, parseRollbackSql } from "./release-prod-migrate.js";

/** A partir desta migration todas precisam de rollback (as anteriores já estão em PROD). */
export const PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO = 245;

const MOTIVO_SEM_BLOCO =
  'falta o bloco "-- Rollback:" (SQL que desfaz a migration, em linhas de comentário logo após o marcador; ou marque "-- Escopo-release: hml" se ela não vai para PROD)';
const MOTIVO_SEM_PONTO_E_VIRGULA =
  'o rollback precisa terminar com ";" (o executor de PROD roda exatamente esse texto)';

/** Número no início do nome do arquivo ("245_x.sql" vira 245); null se não houver. */
export function numeroDaMigration(arquivo) {
  const nomeDoArquivo = String(arquivo || "").split(/[\\/]/).pop();
  const encontrado = /^(\d+)_/.exec(nomeDoArquivo);
  return encontrado ? Number(encontrado[1]) : null;
}

const recusar = (motivo) => ({ ok: false, motivo });

// Linha de prosa (termina em ponto ou dois-pontos) no meio do SQL: comentário que vazou.
const linhaDeProsa = (linhas) => linhas.find((linha) => /[.:]$/.test(linha));

const motivoComProsa = (linha) =>
  `o rollback contém texto que não é SQL ("${linha.slice(0, 80)}") — deixe uma linha em branco (ou a borda ═══) logo após o bloco "-- Rollback:"`;

/**
 * Devolve { ok: true, escopo, ... } ou { ok: false, motivo } — o motivo vem em português, pronto para exibir.
 */
export function verificarRollbackMigration(sqlTexto, arquivo) {
  const somenteHml = escopoDaMigration(sqlTexto, arquivo) === "hml";
  if (somenteHml) return { ok: true, escopo: "hml" };

  const rollback = parseRollbackSql(sqlTexto);
  if (!rollback) return recusar(MOTIVO_SEM_BLOCO);

  const linhas = rollback.split("\n").map((linha) => linha.trim()).filter(Boolean);
  const prosa = linhaDeProsa(linhas);
  if (prosa) return recusar(motivoComProsa(prosa));

  const ultimaLinha = linhas.at(-1) || "";
  if (!/;\s*$/.test(ultimaLinha)) return recusar(MOTIVO_SEM_PONTO_E_VIRGULA);

  return { ok: true, escopo: "prod", rollback };
}
