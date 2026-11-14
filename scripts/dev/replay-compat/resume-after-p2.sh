#!/usr/bin/env bash
# Resume R28 after P2 already applied on an isolated labeled clone.
set -euo pipefail

EXEC_DIR="${1:?exec dir}"
CLONE_NAME="${2:?clone name}"
CLONE_DB="${3:-r28_replay}"
REPO_WIN="${REPO_WIN:-/mnt/c/PedidoPrime/Codigo/restaurante-pedidos-central-vercel}"
SCR_REPO="$REPO_WIN/scripts/dev/replay-compat"
MIG="$REPO_WIN/supabase/migrations"
EV="$EXEC_DIR/evidence"
SNAP="$EXEC_DIR/snapshots"
CP="$EXEC_DIR/checkpoints"
DEV_NAME="supabase_db_pedido-prime-dev-local"
DEV_CID_EXPECTED="dbdb209728c37ddd6be2f343028d67fe2b0c505d427a279576b2b937712e76e4"

mkdir -p "$EV/apply" "$EV/tests" "$CP"
bash "$SCR_REPO/validate_clone_target.sh" "$CLONE_NAME" | tee "$EV/resume_clone_identity.txt"
test "$(docker inspect -f '{{.Id}}' "$DEV_NAME")" = "$DEV_CID_EXPECTED"

psql_clone() { docker exec "$CLONE_NAME" psql -U postgres -d "$CLONE_DB" "$@"; }
log() { echo "$*" | tee -a "$EV/orchestrator.log"; }

LAST=$(psql_clone -Atc 'SELECT max(version::int) FROM supabase_migrations.schema_migrations;')
HAS158=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='158');")
TOKEN=$(grep -c 'ACTIVE_RELEASE_STATUSES' "$SNAP/prosrc_after.txt" || true)
{
  echo "RESUME_LAST=$LAST"
  echo "RESUME_HAS158=$HAS158"
  echo "RESUME_TOKEN_AFTER=$TOKEN"
} | tee "$EV/resume_state.txt"
test "$LAST" = "157"
test "$HAS158" = "f"
test "$TOKEN" = "0"

EXEC_BEFORE=$(python3 - "$SCR_REPO" "$SNAP/prosrc_before.txt" <<'PY'
import hashlib, pathlib, sys
sys.path.insert(0, sys.argv[1])
from p2_comment_transform import strip_sql_comments
print(hashlib.sha256(strip_sql_comments(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8')).encode()).hexdigest())
PY
)
EXEC_AFTER=$(python3 - "$SCR_REPO" "$SNAP/prosrc_after.txt" <<'PY'
import hashlib, pathlib, sys
sys.path.insert(0, sys.argv[1])
from p2_comment_transform import strip_sql_comments
print(hashlib.sha256(strip_sql_comments(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8')).encode()).hexdigest())
PY
)
{
  echo "EXEC_BEFORE=$EXEC_BEFORE"
  echo "EXEC_AFTER=$EXEC_AFTER"
  echo "P2_EXECUTABLE_EQUIVALENCE=$([ "$EXEC_BEFORE" = "$EXEC_AFTER" ] && echo PASS || echo FAIL)"
  echo "P2_APPLIED=PASS"
} | tee "$EV/p2_validate.txt"
test "$EXEC_BEFORE" = "$EXEC_AFTER"

apply_migration() {
  local n="$1"
  local file base sha already RC hist name_hist
  file=$(ls "$MIG/${n}_"*.sql | head -1)
  base=$(basename "$file")
  sha=$(sha256sum "$file" | awk '{print toupper($1)}')
  echo "=== APPLY $n $base ===" | tee "$EV/apply/m${n}_precheck.txt"
  echo "SHA=$sha" | tee -a "$EV/apply/m${n}_precheck.txt"
  already=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='$n');")
  test "$already" = "f"
  docker cp "$file" "$CLONE_NAME:/tmp/m${n}.sql"
  set +e
  psql_clone -v ON_ERROR_STOP=1 -f "/tmp/m${n}.sql" > "$EV/apply/m${n}_apply.log" 2>&1
  RC=$?
  set -e
  echo "EXIT=$RC" | tee "$EV/apply/m${n}_apply.txt"
  if [[ "$RC" -ne 0 ]]; then
    tail -120 "$EV/apply/m${n}_apply.log" | tee -a "$EV/apply/m${n}_apply.txt"
    hist=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='$n');")
    echo "HISTORY_AFTER_FAIL=$hist" | tee -a "$EV/apply/m${n}_apply.txt"
    return "$RC"
  fi
  name_hist=${base%.sql}
  psql_clone -v ON_ERROR_STOP=1 -c "INSERT INTO supabase_migrations.schema_migrations(version, name, statements) VALUES ('$n', '$name_hist', NULL);" | tee "$EV/apply/m${n}_history.txt"
  hist=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='$n');")
  test "$hist" = "t"
  echo "HISTORY_STATUS=RECORDED" | tee -a "$EV/apply/m${n}_history.txt"
  echo "APPLY_$n=PASS" | tee -a "$EV/apply/m${n}_apply.txt"
}

log "=== RESUME APPLY 158-161 ==="
apply_migration 158
echo "M158_ORIGINAL=PASS" | tee "$EV/m158_result.txt"
apply_migration 159
apply_migration 160
apply_migration 161

MC_FINAL=$(psql_clone -Atc 'SELECT count(*) FROM supabase_migrations.schema_migrations;')
LAST_FINAL=$(psql_clone -Atc 'SELECT max(version::int) FROM supabase_migrations.schema_migrations;')
HAS162=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version::int >= 162);")
{
  echo "CLONE_MC=$MC_FINAL"
  echo "CLONE_LAST=$LAST_FINAL"
  echo "HAS162_PLUS=$HAS162"
} | tee "$EV/clone_final_history.txt"
test "$MC_FINAL" = "139"
test "$LAST_FINAL" = "161"
test "$HAS162" = "f"
echo "N10=PASS" | tee "$EV/tests/n10_result.txt"

log "=== STRUCTURAL INVENTORY ==="
docker cp "$SCR_REPO/structural_inventory.sql" "$CLONE_NAME:/tmp/inv.sql"
psql_clone -v ON_ERROR_STOP=1 -f /tmp/inv.sql > "$EV/inventory_clone.txt"
docker cp "$SCR_REPO/structural_inventory.sql" "$DEV_NAME:/tmp/r28_inv_ro.sql"
DEV_HBA=$(docker exec "$DEV_NAME" sha256sum /etc/postgresql/pg_hba.conf | awk '{print $1}')
docker exec "$DEV_NAME" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "SET default_transaction_read_only = on;" \
  -f /tmp/r28_inv_ro.sql > "$EV/inventory_dev.txt"
docker exec "$DEV_NAME" rm -f /tmp/r28_inv_ro.sql || true

EV_DIR="$EV" python3 - <<'PY' | tee "$EV/structural_compare.txt"
import os, hashlib, json, re
from pathlib import Path
from collections import defaultdict
ev = Path(os.environ["EV_DIR"])

def load(path):
    cats = defaultdict(list)
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line=line.strip()
        if not line or "|" not in line: continue
        if line.startswith("(") or line.startswith("SET") or line.startswith("BEGIN") or line.startswith("COMMIT"):
            continue
        cat = line.split("|", 1)[0]
        if cat.startswith("META_"):
            cats["META"].append(line); continue
        if cat in {"SCHEMA","EXTENSION","TABLE","COLUMN","CONSTRAINT","INDEX","SEQUENCE","VIEW","FUNCTION","TRIGGER","POLICY","RLS"}:
            payload = line
            if cat == "TABLE":
                payload = re.sub(r"\|owner=.*$", "", line)
            if cat == "FUNCTION":
                payload = re.sub(r"\|owner=[^|]*", "|owner=*", line)
                payload = re.sub(r"\|acl=.*$", "|acl=*", payload)
            cats[cat].append(payload)
    for k in cats:
        cats[k] = sorted(set(cats[k]))
    return cats

dev = load(ev / "inventory_dev.txt")
clone = load(ev / "inventory_clone.txt")
report = {"categories": {}, "exclusions": ["TABLE.owner", "FUNCTION.owner/acl", "META"], "equivalent": True}
for cat in sorted(set(dev) | set(clone)):
    if cat == "META":
        report["categories"][cat] = {"status": "ENVIRONMENTAL", "dev": len(dev.get(cat,[])), "clone": len(clone.get(cat,[]))}
        continue
    a, b = set(dev.get(cat, [])), set(clone.get(cat, []))
    only_dev, only_clone = sorted(a-b), sorted(b-a)
    status = "PASS" if not only_dev and not only_clone else "DIFF"
    if status == "DIFF":
        report["equivalent"] = False
    report["categories"][cat] = {
        "dev": len(a), "clone": len(b),
        "only_dev_count": len(only_dev), "only_clone_count": len(only_clone),
        "only_dev_sample": only_dev[:25], "only_clone_sample": only_clone[:25],
        "status": status,
        "hash_dev": hashlib.sha256("\n".join(sorted(a)).encode()).hexdigest(),
        "hash_clone": hashlib.sha256("\n".join(sorted(b)).encode()).hexdigest(),
    }

def canon(cats):
    parts=[]
    for cat in sorted(k for k in cats if k != "META"):
        parts.append(cat); parts.extend(cats[cat])
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()

report["hash_dev_canonical"] = canon(dev)
report["hash_clone_canonical"] = canon(clone)
report["STRUCTURAL_EQUIVALENCE"] = "PASS" if report["equivalent"] else "FAIL"
(ev / "structural_compare.json").write_text(json.dumps(report, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
print(f"STRUCTURAL_EQUIVALENCE={report['STRUCTURAL_EQUIVALENCE']}")
print(f"HASH_DEV={report['hash_dev_canonical']}")
print(f"HASH_CLONE={report['hash_clone_canonical']}")
for cat, info in report["categories"].items():
    print(f"{cat}: {info['status']} dev={info.get('dev')} clone={info.get('clone')} only_dev={info.get('only_dev_count',0)} only_clone={info.get('only_clone_count',0)}")
PY

DEV_MC_A=$(docker exec "$DEV_NAME" psql -U postgres -d postgres -Atc "SET default_transaction_read_only=on; SELECT count(*) FROM supabase_migrations.schema_migrations;" | tail -n1)
DEV_LAST_A=$(docker exec "$DEV_NAME" psql -U postgres -d postgres -Atc "SET default_transaction_read_only=on; SELECT max(version::int) FROM supabase_migrations.schema_migrations;" | tail -n1)
DEV_HBA_A=$(docker exec "$DEV_NAME" sha256sum /etc/postgresql/pg_hba.conf | awk '{print $1}')
{
  echo "DEV_MC_AFTER=$DEV_MC_A"
  echo "DEV_LAST_AFTER=$DEV_LAST_A"
  echo "DEV_HBA_AFTER=$DEV_HBA_A"
  echo "DEV_HBA_BEFORE_RESUME=$DEV_HBA"
} | tee "$EV/dev_baseline_after.txt"
test "$DEV_MC_A" = "139"
test "$DEV_LAST_A" = "161"
test "$DEV_HBA_A" = "$DEV_HBA"

{
  echo "ORCHESTRATOR_RESULT=PASS"
  echo "RESUME_MODE=after_p2"
  echo "CLONE_NAME=$CLONE_NAME"
  echo "CLONE_CID=$(docker inspect -f '{{.Id}}' "$CLONE_NAME")"
  echo "P2_APPLIED=YES"
  echo "CLONE_MC=$MC_FINAL"
  echo "CLONE_LAST=$LAST_FINAL"
} | tee "$EV/orchestrator_result.txt"
log "RESUME_DONE"
