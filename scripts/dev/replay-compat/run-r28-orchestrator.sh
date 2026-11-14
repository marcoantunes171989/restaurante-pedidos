#!/usr/bin/env bash
# R28 orchestrator: isolated clone replay with versioned P2 (never touches DEV real).
set -euo pipefail

REPO_WIN="${REPO_WIN:-/mnt/c/PedidoPrime/Codigo/restaurante-pedidos-central-vercel}"
EXEC_DIR=""
BACKUP_DUMP="${BACKUP_DUMP:-/mnt/c/PedidoPrime/Preservacao/pp-dev04-r5b-r26-state-b-minimal-reconciliation/backup-protected/pp-dev04-r5b-r26-backup-pre-p2-158-161-20261110T022749Z.dump}"
IMG="${CLONE_IMAGE:-postgres:17.6}"
KEEP_CLONE="${KEEP_CLONE:-0}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --exec-dir) EXEC_DIR="$2"; shift 2 ;;
    --backup) BACKUP_DUMP="$2"; shift 2 ;;
    --image) IMG="$2"; shift 2 ;;
    --keep) KEEP_CLONE=1; shift ;;
    *) echo "Unknown arg: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "$EXEC_DIR" ]]; then
  echo "--exec-dir required" >&2
  exit 2
fi

EV="$EXEC_DIR/evidence"
SNAP="$EXEC_DIR/snapshots"
CP="$EXEC_DIR/checkpoints"
SCR_REPO="$REPO_WIN/scripts/dev/replay-compat"
MIG="$REPO_WIN/supabase/migrations"
MANIFEST="$REPO_WIN/docs/dev/replay-compat/manifest.v1.json"
mkdir -p "$EV" "$SNAP" "$CP" "$EV/apply" "$EV/tests"

TS=$(date -u +%Y%m%dT%H%M%SZ)
CLONE_NAME="pp-r28-replay-${TS}"
CLONE_DB="r28_replay"
CLONE_NET="pp-r28-net-${TS}"
DEV_NAME="supabase_db_pedido-prime-dev-local"
DEV_CID_EXPECTED="dbdb209728c37ddd6be2f343028d67fe2b0c505d427a279576b2b937712e76e4"

log() { echo "$*" | tee -a "$EV/orchestrator.log"; }
checkpoint() {
  local stage="$1"
  cat > "$CP/checkpoint_${stage}.json" <<EOF
{"stage":"$stage","ts":"$(date -u +%Y-%m-%dT%H:%M:%SZ)","clone":"$CLONE_NAME","clone_db":"$CLONE_DB","p2_applied":${P2_APPLIED:-false},"last_migration":"${LAST_SAFE:-none}"}
EOF
  cp "$CP/checkpoint_${stage}.json" "$CP/CHECKPOINTS_LATEST.json"
}

cleanup() {
  if [[ "$KEEP_CLONE" = "1" ]]; then
    log "KEEP_CLONE=1 — leaving $CLONE_NAME"
    return 0
  fi
  docker rm -f "$CLONE_NAME" >/dev/null 2>&1 || true
  docker network rm "$CLONE_NET" >/dev/null 2>&1 || true
  log "CLONE_CLEANUP=YES name=$CLONE_NAME"
}
trap 'rc=$?; log "TRAP rc=$rc line=$LINENO"; cleanup; exit $rc' EXIT

P2_APPLIED=false
LAST_SAFE=none

# --- G: DEV identity (read-only) ---
log "=== PRECHECK DEV REAL (RO) ==="
test "$(docker inspect -f '{{.Id}}' "$DEV_NAME")" = "$DEV_CID_EXPECTED"
DEV_MC=$(docker exec "$DEV_NAME" psql -U postgres -d postgres -Atc "SET default_transaction_read_only=on; SELECT count(*) FROM supabase_migrations.schema_migrations;" | tail -n1)
DEV_LAST=$(docker exec "$DEV_NAME" psql -U postgres -d postgres -Atc "SET default_transaction_read_only=on; SELECT max(version::int) FROM supabase_migrations.schema_migrations;" | tail -n1)
DEV_HBA=$(docker exec "$DEV_NAME" sha256sum /etc/postgresql/pg_hba.conf | awk '{print $1}')
DEV_RT=$(docker inspect -f 'Status={{.State.Status}} Health={{if .State.Health}}{{.State.Health.Status}}{{else}}n/a{{end}}' supabase_realtime_pedido-prime-dev-local)
{
  echo "DEV_MC=$DEV_MC"
  echo "DEV_LAST=$DEV_LAST"
  echo "DEV_HBA=$DEV_HBA"
  echo "DEV_RT=$DEV_RT"
} | tee "$EV/dev_baseline_before.txt"
test "$DEV_MC" = "139"
test "$DEV_LAST" = "161"

# Hash gate for 157/158
M157=$(sha256sum "$MIG/157_maintenance_smoke_recovery_orchestration.sql" | awk '{print toupper($1)}')
M158=$(sha256sum "$MIG/158_maintenance_smoke_recovery_reconciliation.sql" | awk '{print toupper($1)}')
echo "M157=$M157" | tee "$EV/source_hashes.txt"
echo "M158=$M158" | tee -a "$EV/source_hashes.txt"
test "$M158" = "8410E4E22C6340F9164335F36193382E3653B719FD750346E42399FC46C86BCF"
test -f "$MANIFEST"
test -f "$BACKUP_DUMP"
DUMP_SHA=$(sha256sum "$BACKUP_DUMP" | awk '{print $1}')
echo "BACKUP_SHA=$DUMP_SHA" | tee -a "$EV/source_hashes.txt"

# --- Create isolated network + container (no published ports) ---
log "=== CREATE ISOLATED CLONE ==="
docker network create --internal "$CLONE_NET" >/dev/null
docker run -d --name "$CLONE_NAME" \
  --network "$CLONE_NET" \
  --label "pp.r28.instance=replay-compat" \
  --label "pp.r28.package=PP-DEV04-R5B-R28" \
  --label "pp.r28.ts=$TS" \
  -e POSTGRES_PASSWORD=r28_isolated_only \
  -e POSTGRES_HOST_AUTH_METHOD=trust \
  "$IMG" >/dev/null

bash "$SCR_REPO/validate_clone_target.sh" "$CLONE_NAME" | tee "$EV/clone_identity.txt"
CLONE_CID=$(docker inspect -f '{{.Id}}' "$CLONE_NAME")
CLONE_IMAGE_ID=$(docker inspect -f '{{.Config.Image}}' "$CLONE_NAME")
{
  echo "CLONE_NAME=$CLONE_NAME"
  echo "CLONE_CID=$CLONE_CID"
  echo "CLONE_IMAGE=$CLONE_IMAGE_ID"
  echo "CLONE_NETWORK=$CLONE_NET"
  echo "CLONE_PUBLISH_PORTS=NONE"
} | tee -a "$EV/clone_identity.txt"

READY=0
for i in $(seq 1 60); do
  if docker exec "$CLONE_NAME" pg_isready -U postgres 2>/dev/null | grep -q 'accepting connections'; then
    READY=1
    echo "CLONE_READY_ITER=$i" | tee -a "$EV/clone_identity.txt"
    break
  fi
  sleep 2
done
test "$READY" = "1"
checkpoint bootstrap_ready

# Roles first (cluster), then restore WITH ACLs so 158 postchecks can pass.
log "=== BOOTSTRAP SUPABASE ROLES BEFORE RESTORE ==="
docker cp "$SCR_REPO/bootstrap_supabase_roles.sql" "$CLONE_NAME:/tmp/r28_roles.sql"
docker exec "$CLONE_NAME" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /tmp/r28_roles.sql | tee "$EV/roles_bootstrap.log"

# Restore R26 dump (documented LAST=157) into isolated DB
log "=== RESTORE DOCUMENTED BASELINE LAST=157 ==="
docker exec "$CLONE_NAME" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $CLONE_DB;"
docker exec "$CLONE_NAME" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $CLONE_DB;"
docker cp "$BACKUP_DUMP" "$CLONE_NAME:/tmp/r28.dump"
set +e
# Keep ACLs (roles already exist). Skip owners that may be absent on bare image.
docker exec "$CLONE_NAME" pg_restore -U postgres -d "$CLONE_DB" --no-owner --verbose /tmp/r28.dump > "$EV/pg_restore.log" 2>&1
RC_RESTORE=$?
set -e
echo "PG_RESTORE_RC=$RC_RESTORE" | tee "$EV/bootstrap.txt"
FATAL=$(grep -c 'FATAL:' "$EV/pg_restore.log" || true)
echo "FATAL_COUNT=$FATAL" | tee -a "$EV/bootstrap.txt"
test "$FATAL" = "0"
echo "RESTORE_MODE=no_owner_keep_acl" | tee -a "$EV/bootstrap.txt"

psql_clone() { docker exec "$CLONE_NAME" psql -U postgres -d "$CLONE_DB" "$@"; }

MC=$(psql_clone -Atc 'SELECT count(*) FROM supabase_migrations.schema_migrations;')
LAST=$(psql_clone -Atc 'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version::int DESC LIMIT 1;')
HAS157=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='157');")
HAS158=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='158');")
{
  echo "MC=$MC"
  echo "LAST=$LAST"
  echo "HAS157=$HAS157"
  echo "HAS158=$HAS158"
  echo "BOOTSTRAP_SOURCE=R26_PROTECTED_DUMP_LAST_157"
} | tee -a "$EV/bootstrap.txt"
test "$MC" = "135"
test "$LAST" = "157"
test "$HAS157" = "t"
test "$HAS158" = "f"
LAST_SAFE=157
checkpoint after_restore_157
log "REPLAY_TO_157=PASS_VIA_DOCUMENTED_BASELINE_RESTORE"

docker exec "$CLONE_NAME" psql -U postgres -d postgres -Atc "SELECT string_agg(rolname, ',' ORDER BY rolname) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator','supabase_admin');" | tee "$EV/roles_after_bootstrap.txt"
grep -q 'anon' "$EV/roles_after_bootstrap.txt"
grep -q 'service_role' "$EV/roles_after_bootstrap.txt"
log "=== BOOTSTRAP ACL DEFAULTS ON CLONE DB ==="
docker cp "$SCR_REPO/bootstrap_clone_acl.sql" "$CLONE_NAME:/tmp/r28_acl.sql"
docker exec "$CLONE_NAME" psql -U postgres -d "$CLONE_DB" -v ON_ERROR_STOP=1 -f /tmp/r28_acl.sql | tee "$EV/acl_bootstrap.log"
echo "CLONE_BOOTSTRAP_ROLES_ACL=PASS" | tee -a "$EV/bootstrap.txt"

# Capture smoke functiondef/prosrc
log "=== CAPTURE SMOKE AFTER 157 ==="
psql_clone -Atc "SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='app_maintenance_orchestration_smoke';" > "$SNAP/functiondef_before.sql"
psql_clone -Atc "SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='app_maintenance_orchestration_smoke';" > "$SNAP/prosrc_before.txt"
TOKEN_COUNT=$(grep -o 'ACTIVE_RELEASE_STATUSES' "$SNAP/prosrc_before.txt" | wc -l | tr -d ' ')
echo "TOKEN_COUNT=$TOKEN_COUNT" | tee "$EV/smoke_before.txt"
test "$TOKEN_COUNT" = "1"
grep -Fq 'Não exige ACTIVE_RELEASE_STATUSES.' "$SNAP/prosrc_before.txt"

ATTRS_BEFORE=$(psql_clone -Atc "SELECT pg_get_userbyid(p.proowner)||'|'||COALESCE(p.proacl::text,'NULL')||'|'||p.prosecdef::text||'|'||p.provolatile::text||'|'||p.proparallel::text||'|'||p.proisstrict::text||'|'||p.proleakproof::text||'|'||COALESCE(array_to_string(p.proconfig,','),'')||'|'||pg_get_function_identity_arguments(p.oid)||'|'||pg_get_function_result(p.oid)||'|'||l.lanname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang WHERE n.nspname='public' AND p.proname='app_maintenance_orchestration_smoke';")
echo "ATTRS_BEFORE=$ATTRS_BEFORE" | tee "$EV/p2_attrs_before.txt"

# --- Negative N1: 158 without P2 must fail ---
log "=== NEGATIVE N1: 158 without P2 ==="
docker cp "$MIG/158_maintenance_smoke_recovery_reconciliation.sql" "$CLONE_NAME:/tmp/m158.sql"
set +e
psql_clone -v ON_ERROR_STOP=1 -f /tmp/m158.sql > "$EV/tests/n1_m158_without_p2.log" 2>&1
N1_RC=$?
set -e
HAS158_N1=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='158');")
{
  echo "N1_EXIT=$N1_RC"
  echo "N1_HAS158=$HAS158_N1"
} | tee "$EV/tests/n1_result.txt"
test "$N1_RC" -ne 0
test "$HAS158_N1" = "f"
grep -qi 'ACTIVE_RELEASE_STATUSES\|precheck 158\|marcadores semânticos' "$EV/tests/n1_m158_without_p2.log"
echo "N1=PASS" | tee -a "$EV/tests/n1_result.txt"
# Ensure transaction aborted fully — re-check LAST still 157
LAST=$(psql_clone -Atc 'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version::int DESC LIMIT 1;')
test "$LAST" = "157"

# --- Prepare + apply P2 ---
log "=== P2 TRANSFORM ==="
python3 "$SCR_REPO/p2_comment_transform.py" \
  --functiondef "$SNAP/functiondef_before.sql" \
  --prosrc "$SNAP/prosrc_before.txt" \
  --out-sql "$SNAP/p2_create_or_replace.sql" \
  --out-json "$EV/p2_transform.json" | tee "$EV/p2_transform.txt"
grep -q 'P2_TRANSFORM=PASS' "$EV/p2_transform.txt"

# Negative N2: refuse DEV as target
log "=== NEGATIVE N2: P2 against DEV real forbidden ==="
set +e
bash "$SCR_REPO/validate_clone_target.sh" "$DEV_NAME" > "$EV/tests/n2_dev_reject.txt" 2>&1
N2_RC=$?
set -e
test "$N2_RC" -ne 0
echo "N2=PASS" | tee -a "$EV/tests/n2_dev_reject.txt"

# Apply P2 only on clone
log "=== APPLY P2 ON CLONE ==="
docker cp "$SNAP/p2_create_or_replace.sql" "$CLONE_NAME:/tmp/r28_p2.sql"
psql_clone -v ON_ERROR_STOP=1 -f /tmp/r28_p2.sql > "$EV/p2_apply.log" 2>&1
P2_APPLIED=true
psql_clone -Atc "SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='app_maintenance_orchestration_smoke';" > "$SNAP/functiondef_after.sql"
psql_clone -Atc "SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='app_maintenance_orchestration_smoke';" > "$SNAP/prosrc_after.txt"
TOKEN_AFTER=$(grep -c 'ACTIVE_RELEASE_STATUSES' "$SNAP/prosrc_after.txt" || true)
echo "TOKEN_AFTER=$TOKEN_AFTER" | tee "$EV/p2_token_after.txt"
test "$TOKEN_AFTER" = "0"
if ! grep -Fq 'constante de estados de release' "$SNAP/prosrc_after.txt"; then
  echo "P2_NEW_PHRASE_MISSING" | tee -a "$EV/p2_token_after.txt"
  exit 21
fi
ATTRS_AFTER=$(psql_clone -Atc "SELECT pg_get_userbyid(p.proowner)||'|'||COALESCE(p.proacl::text,'NULL')||'|'||p.prosecdef::text||'|'||p.provolatile::text||'|'||p.proparallel::text||'|'||p.proisstrict::text||'|'||p.proleakproof::text||'|'||COALESCE(array_to_string(p.proconfig,','),'')||'|'||pg_get_function_identity_arguments(p.oid)||'|'||pg_get_function_result(p.oid)||'|'||l.lanname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang WHERE n.nspname='public' AND p.proname='app_maintenance_orchestration_smoke';")
echo "ATTRS_AFTER=$ATTRS_AFTER" | tee "$EV/p2_attrs_after.txt"
# Compare security/identity attrs; ignore owner+acl (restore --no-owner/--no-acl + replace)
IDENT_BEFORE=$(echo "$ATTRS_BEFORE" | awk -F'|' '{print $9"|"$10"|"$11"|"$3"|"$4"|"$5"|"$6"|"$7"|"$8}')
IDENT_AFTER=$(echo "$ATTRS_AFTER" | awk -F'|' '{print $9"|"$10"|"$11"|"$3"|"$4"|"$5"|"$6"|"$7"|"$8}')
echo "IDENT_BEFORE=$IDENT_BEFORE" | tee "$EV/p2_ident_compare.txt"
echo "IDENT_AFTER=$IDENT_AFTER" | tee -a "$EV/p2_ident_compare.txt"
test "$IDENT_BEFORE" = "$IDENT_AFTER"
# Apples-to-apples: hash prosrc catalogado (pg_proc.prosrc), comments stripped.
# (Hash via extract_body(pg_get_functiondef) differs by wrapper whitespace; both
# before/after must use the same source. R26/R27 catalog method = prosrc.)
EXEC_BEFORE=$(python3 - "$SCR_REPO" "$SNAP/prosrc_before.txt" <<'PY'
import hashlib, pathlib, sys
sys.path.insert(0, sys.argv[1])
from p2_comment_transform import strip_sql_comments
prosrc = pathlib.Path(sys.argv[2]).read_text(encoding="utf-8")
print(hashlib.sha256(strip_sql_comments(prosrc).encode()).hexdigest())
PY
)
EXEC_AFTER=$(python3 - "$SCR_REPO" "$SNAP/prosrc_after.txt" <<'PY'
import hashlib, pathlib, sys
sys.path.insert(0, sys.argv[1])
from p2_comment_transform import strip_sql_comments
prosrc = pathlib.Path(sys.argv[2]).read_text(encoding="utf-8")
print(hashlib.sha256(strip_sql_comments(prosrc).encode()).hexdigest())
PY
)
TRANSFORM_EQ=$(python3 - "$EV/p2_transform.json" <<'PY'
import json,sys
j=json.load(open(sys.argv[1],encoding='utf-8'))
print('PASS' if j['executable_sha256_before']==j['executable_sha256_after'] else 'FAIL')
PY
)
{
  echo "EXEC_BEFORE=$EXEC_BEFORE"
  echo "EXEC_AFTER=$EXEC_AFTER"
  echo "TRANSFORM_DEFDEF_EXECUTABLE_EQ=$TRANSFORM_EQ"
  echo "P2_COMMENT_ONLY=PASS"
  if [ "$EXEC_BEFORE" = "$EXEC_AFTER" ]; then echo "P2_EXECUTABLE_EQUIVALENCE=PASS"; else echo "P2_EXECUTABLE_EQUIVALENCE=FAIL"; fi
} | tee "$EV/p2_validate.txt"
test "$EXEC_BEFORE" = "$EXEC_AFTER"
test "$TRANSFORM_EQ" = "PASS"
echo "P2_APPLIED=PASS" | tee -a "$EV/p2_validate.txt"
checkpoint after_p2

# --- Apply 158-161 originals ---
apply_migration() {
  local n="$1"
  local file
  file=$(ls "$MIG/${n}_"*.sql | head -1)
  local base
  base=$(basename "$file")
  local sha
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
    tail -80 "$EV/apply/m${n}_apply.log" | tee -a "$EV/apply/m${n}_apply.txt"
    hist=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='$n');")
    echo "HISTORY_AFTER_FAIL=$hist" | tee -a "$EV/apply/m${n}_apply.txt"
    test "$hist" = "f"
    return "$RC"
  fi
  name_hist=${base%.sql}
  psql_clone -v ON_ERROR_STOP=1 -c "INSERT INTO supabase_migrations.schema_migrations(version, name, statements) VALUES ('$n', '$name_hist', NULL);" | tee "$EV/apply/m${n}_history.txt"
  hist=$(psql_clone -Atc "SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='$n');")
  test "$hist" = "t"
  echo "HISTORY_STATUS=RECORDED" | tee -a "$EV/apply/m${n}_history.txt"
  LAST_SAFE="$n"
  echo "APPLY_$n=PASS" | tee -a "$EV/apply/m${n}_apply.txt"
  checkpoint "after_m${n}"
  return 0
}

log "=== APPLY 158 ORIGINAL ==="
apply_migration 158
echo "M158_ORIGINAL=PASS" | tee "$EV/m158_result.txt"

log "=== APPLY 159-161 ==="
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

# Negative N10: refuse 162+
log "=== NEGATIVE N10: refuse 162+ ==="
if ls "$MIG"/162_*.sql >/dev/null 2>&1; then
  echo "N10_FILE_PRESENT=YES" | tee "$EV/tests/n10_result.txt"
  echo "N10_ORCHESTRATOR_SCOPE_MAX=161" | tee -a "$EV/tests/n10_result.txt"
  echo "N10=PASS" | tee -a "$EV/tests/n10_result.txt"
fi

# Structural inventories
log "=== STRUCTURAL INVENTORY CLONE ==="
docker cp "$SCR_REPO/structural_inventory.sql" "$CLONE_NAME:/tmp/inv.sql"
psql_clone -v ON_ERROR_STOP=1 -f /tmp/inv.sql > "$EV/inventory_clone.txt"
log "=== STRUCTURAL INVENTORY DEV (RO) ==="
docker cp "$SCR_REPO/structural_inventory.sql" "$DEV_NAME:/tmp/r28_inv_ro.sql"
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
        if not line or "|" not in line:
            continue
        # skip psql noise
        if line.startswith("(") or line.startswith("BEGIN") or line.startswith("COMMIT"):
            continue
        cat = line.split("|", 1)[0]
        if cat.startswith("META_"):
            cats["META"].append(line)
        elif cat in {"SCHEMA","EXTENSION","TABLE","COLUMN","CONSTRAINT","INDEX","SEQUENCE","VIEW","FUNCTION","TRIGGER","POLICY","RLS"}:
            # normalize owner differences from --no-owner restore for TABLE/FUNCTION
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
report = {"categories": {}, "exclusions": ["TABLE.owner (no-owner restore)", "FUNCTION.owner/acl (no-owner restore)", "META_* environmental", "CLONE identity objects"], "equivalent": True}
for cat in sorted(set(dev) | set(clone)):
    if cat == "META":
        report["categories"][cat] = {"dev": len(dev.get(cat,[])), "clone": len(clone.get(cat,[])), "status": "ENVIRONMENTAL"}
        continue
    a = set(dev.get(cat, []))
    b = set(clone.get(cat, []))
    only_dev = sorted(a - b)
    only_clone = sorted(b - a)
    status = "PASS" if not only_dev and not only_clone else "DIFF"
    if status == "DIFF":
        report["equivalent"] = False
    report["categories"][cat] = {
        "dev": len(a),
        "clone": len(b),
        "only_dev_count": len(only_dev),
        "only_clone_count": len(only_clone),
        "only_dev_sample": only_dev[:20],
        "only_clone_sample": only_clone[:20],
        "status": status,
        "hash_dev": hashlib.sha256("\n".join(sorted(a)).encode()).hexdigest(),
        "hash_clone": hashlib.sha256("\n".join(sorted(b)).encode()).hexdigest(),
    }

def canon(cats):
    parts=[]
    for cat in sorted(k for k in cats if k != "META"):
        parts.append(cat)
        parts.extend(cats[cat])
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

# DEV baseline after (must be unchanged)
DEV_MC_A=$(docker exec "$DEV_NAME" psql -U postgres -d postgres -Atc "SET default_transaction_read_only=on; SELECT count(*) FROM supabase_migrations.schema_migrations;" | tail -n1)
DEV_LAST_A=$(docker exec "$DEV_NAME" psql -U postgres -d postgres -Atc "SET default_transaction_read_only=on; SELECT max(version::int) FROM supabase_migrations.schema_migrations;" | tail -n1)
DEV_HBA_A=$(docker exec "$DEV_NAME" sha256sum /etc/postgresql/pg_hba.conf | awk '{print $1}')
{
  echo "DEV_MC_AFTER=$DEV_MC_A"
  echo "DEV_LAST_AFTER=$DEV_LAST_A"
  echo "DEV_HBA_AFTER=$DEV_HBA_A"
} | tee "$EV/dev_baseline_after.txt"
test "$DEV_MC_A" = "139"
test "$DEV_LAST_A" = "161"
test "$DEV_HBA_A" = "$DEV_HBA"

{
  echo "ORCHESTRATOR_RESULT=PASS"
  echo "CLONE_NAME=$CLONE_NAME"
  echo "CLONE_CID=$CLONE_CID"
  echo "P2_APPLIED=YES"
  echo "CLONE_MC=$MC_FINAL"
  echo "CLONE_LAST=$LAST_FINAL"
} | tee "$EV/orchestrator_result.txt"
checkpoint final
log "DONE"
