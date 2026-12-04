#!/usr/bin/env bash
# Hook (PostToolUse) — dispara após Write/Edit/MultiEdit. Se o arquivo alterado
# for uma migration (supabase/migrations/*.sql), regenera automaticamente o
# bundle consolidado e emite um lembrete para o assistente ENTREGAR o arquivo ao
# usuário (via SendUserFile), para execução manual no SQL Editor do Supabase.
#
# Portátil: usa $CLAUDE_PROJECT_DIR (raiz do projeto no Claude Code). Silencioso
# quando o arquivo não é uma migration. Nunca falha a ferramenta (sai 0 sempre).
set -uo pipefail

INPUT="$(cat 2>/dev/null || true)"

# Extrai o caminho do arquivo do JSON do PostToolUse (tool_input.file_path).
FILE="$(printf '%s' "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)"
FILE_NORM="$(printf '%s' "$FILE" | tr '\\' '/' | sed 's#//*#/#g')"

case "$FILE_NORM" in
  *supabase/migrations/*.sql) : ;;   # é migration → segue
  *) exit 0 ;;                         # não é → silencioso
esac

ROOT="${CLAUDE_PROJECT_DIR:-}"
if [ -z "$ROOT" ] || [ ! -d "$ROOT/supabase/migrations" ]; then
  # fallback: sobe a partir deste script até achar supabase/migrations
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  while [ "$ROOT" != "/" ] && [ ! -d "$ROOT/supabase/migrations" ]; do ROOT="$(dirname "$ROOT")"; done
fi
[ -d "$ROOT/supabase/migrations" ] || exit 0

BUNDLER="$ROOT/.claude/skills/migrations-supabase/bundle-migrations.sh"
[ -f "$BUNDLER" ] || exit 0

OUT="$(bash "$BUNDLER" all 2>/dev/null || true)"
[ -n "$OUT" ] || exit 0

MIG_NAME="$(basename "$FILE_NORM")"

# Mesma conferência do "Atualizar Produção": migration nova sem "-- Rollback:"
# válido é bloqueada na publicação em PROD. Avisa na hora (aspas trocadas para não quebrar o JSON).
ROLLBACK_AVISO=""
CHECK="$ROOT/scripts/dev/checar-rollback-migration.mjs"
if [ -f "$CHECK" ] && command -v node >/dev/null 2>&1; then
  ROLLBACK_AVISO="$(node "$CHECK" "$FILE_NORM" 2>/dev/null | tr '"' "'" | tr -d '\r\n' || true)"
fi

# Injeta um lembrete no contexto do assistente (PostToolUse additionalContext).
# Sem aspas duplas na mensagem para não quebrar o JSON.
MSG="[migrations-supabase] Migration alterada: ${MIG_NAME}. Bundle consolidado (re)gerado em: ${OUT}. Acao obrigatoria: apresente/entregue este arquivo ao usuario (ex.: SendUserFile, display attach) para revisao manual antes de qualquer execucao no SQL Editor do Supabase. Nunca execute a migration de forma automatica e nunca escolha sozinho o ambiente afetado, seja homologacao ou producao. Qualquer escrita no Supabase exige aprovacao humana explicita e previa. Antes de qualquer escrita, confirme com o usuario: o ambiente alvo (homologacao ou producao), o project ref correto desse ambiente, e a migration exata a ser aplicada. Producao exige gate/precheck proprio, adicional a esta confirmacao."
if [ -n "$ROLLBACK_AVISO" ]; then
  MSG="ATENCAO - ROLLBACK INVALIDO: ${ROLLBACK_AVISO}. Corrija antes de commitar: sem isso o Atualizar Producao bloqueia (MIGRATION_SEM_ROLLBACK). ${MSG}"
fi
printf '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"%s"}}\n' "$MSG"
exit 0
