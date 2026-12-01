#!/usr/bin/env bash
# DEV ONLY — catch-up do Supabase local até a paridade estrutural com HML/PROD
# (PP-ENV-CONVERGENCE-17). Nunca aponta para HML/PROD: usa `docker exec` no
# container local e o SQL do owner alignment recusa conexão não local.
#
# Uso:
#   bash scripts/dev/env-parity/dev_catchup_c17.sh            # dry-run (ROLLBACK)
#   bash scripts/dev/env-parity/dev_catchup_c17.sh --apply    # aplica (COMMIT)
#
# Sequência (tudo em UMA transação):
#   owner alignment → 170 → 126…131,133,135 → shim pré-136 → 136,137
#   → 162,163,164,168,169 → 170 (reafirma) → histórico schema_migrations
# 134 fica fora: recriaria pub_criar_pedido_v2 com o corpo antigo (o DEV já
# tem o corpo PROD-exact da 166). Shim pré-136: recria o estado histórico de
# tab_impressoras (sem grant a authenticated) exigido pelo guard da 136; a
# 137 regrava os grants e a 170 final reafirma o alvo.
set -euo pipefail

CONTAINER="${PP_DEV_DB_CONTAINER:-supabase_db_pedido-prime-dev-local}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
MIG="$ROOT/supabase/migrations"
MODE="${1:-}"
END="ROLLBACK;"
[ "$MODE" = "--apply" ] && END="COMMIT;"

CHAIN=(170 126 127 128 129 130 131 133 135 SHIM136 136 137 162 163 164 168 169 170)
RECORD=(126 127 128 129 130 131 133 135 136 137 162 163 164 168 169 170)

strip() { sed -e '/^begin;$/I d' -e '/^commit;$/I d' "$1"; }

build() {
  echo '\set ON_ERROR_STOP 1'
  echo 'BEGIN;'
  cat "$ROOT/scripts/dev/env-parity/dev_owner_alignment.sql"
  echo 'SET ROLE postgres;'
  for n in "${CHAIN[@]}"; do
    if [ "$n" = SHIM136 ]; then
      echo "revoke all privileges on table public.tab_impressoras from authenticated;"
      continue
    fi
    f=$(ls "$MIG"/"${n}"_*.sql)
    echo "select 'C17 START ${n}';"
    strip "$f"
  done
  echo 'RESET ROLE;'
  for n in "${RECORD[@]}"; do
    name=$(basename "$(ls "$MIG"/"${n}"_*.sql)" .sql)
    echo "insert into supabase_migrations.schema_migrations(version, name) values ('${n}', '${name}') on conflict (version) do nothing;"
  done
  echo "select 'C17 FINAL tabs='||(select count(*) from information_schema.tables where table_schema='public')||' fns='||(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public')||' fks='||(select count(*) from pg_constraint co join pg_namespace ns on ns.oid=co.connamespace where ns.nspname='public' and co.contype='f');"
  echo "select 'C17 PROBE complete='||(p->>'inventoryComplete')||' hash='||(p->>'manifestHash')||' missing='||(p->'missingPaths')::text||' unverified='||(p->'unverifiedPaths')::text from (select public.app_db_release_write_coverage_probe() p) s;"
  echo "$END"
}

echo "== DEV catch-up C17 — modo: ${MODE:-dry-run} — container: $CONTAINER"
build | wsl -e docker exec -i "$CONTAINER" psql -U supabase_admin -d postgres -At -q -f - 2>&1 \
  | tr -d '\0\r' | grep -E "C17 |ERROR|CONTEXT|migration 170: iguais"
