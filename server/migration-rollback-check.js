// ════════════════════════════════════════════════════════════
//  Conferência do bloco "-- Rollback:" das migrations — a MESMA leitura que
//  o "Atualizar Produção" faz (parseRollbackSql / escopoDaMigration), mais
//  uma proteção contra texto de comentário "vazando" para dentro do SQL de
//  rollback (caso real: a 245 tinha "Rode primeiro no HOMOLOGAÇÃO..." logo
//  depois do bloco, e o rollback quebraria com erro de sintaxe em PROD).
//
//  Usado por:
//    • tests/server/migrations-rollback.test.js — impede commit/publicação
//      de migration nova sem rollback válido (lint + build + testes);
//    • .claude/skills/migrations-supabase/hook-on-migration-change.sh —
//      avisa na hora em que a migration é criada/editada.
// ════════════════════════════════════════════════════════════
import { parseRollbackSql, escopoDaMigration } from "./release-prod-migrate.js";

/** A partir desta migration, todas precisam de rollback (as anteriores já estão em PROD). */
export const PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO = 245;

export function numeroDaMigration(arquivo) {
  const m = /^(\d+)_/.exec(String(arquivo || "").split(/[\\/]/).pop());
  return m ? Number(m[1]) : null;
}

/**
 * { ok: true } ou { ok: false, motivo } — motivo em português, pronto para mostrar.
 */
export function verificarRollbackMigration(sqlTexto, arquivo) {
  if (escopoDaMigration(sqlTexto, arquivo) === "hml") return { ok: true, escopo: "hml" };
  const rollback = parseRollbackSql(sqlTexto);
  if (!rollback) {
    return { ok: false, motivo: 'falta o bloco "-- Rollback:" (SQL que desfaz a migration, em linhas de comentário logo após o marcador; ou marque "-- Escopo-release: hml" se ela não vai para PROD)' };
  }
  const linhas = rollback.split("\n").map((l) => l.trim()).filter(Boolean);
  const prosa = linhas.find((l) => /[.:]$/.test(l));
  if (prosa) {
    return { ok: false, motivo: `o rollback contém texto que não é SQL ("${prosa.slice(0, 80)}") — deixe uma linha em branco (ou a borda ═══) logo após o bloco "-- Rollback:"` };
  }
  if (!/;\s*$/.test(linhas[linhas.length - 1] || "")) {
    return { ok: false, motivo: 'o rollback precisa terminar com ";" (o executor de PROD roda exatamente esse texto)' };
  }
  return { ok: true, escopo: "prod", rollback };
}
