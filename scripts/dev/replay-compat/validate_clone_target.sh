#!/usr/bin/env bash
# Fail-closed: refuse DEV real / wrong host resources as mutable replay target.
set -euo pipefail

TARGET_NAME="${1:-}"
if [[ -z "$TARGET_NAME" ]]; then
  echo "USAGE: validate_clone_target.sh <container_name>" >&2
  exit 2
fi

FORBIDDEN_NAMES=(
  "supabase_db_pedido-prime-dev-local"
  "supabase_db_pedido-prime-hml"
  "supabase_db_pedido-prime-prod"
)
FORBIDDEN_VOLUME="supabase_db_pedido-prime-dev-local"
FORBIDDEN_PORT="54422"
EXPECTED_LABEL_KEY="pp.r28.instance"
EXPECTED_LABEL_VAL="replay-compat"

for n in "${FORBIDDEN_NAMES[@]}"; do
  if [[ "$TARGET_NAME" == "$n" ]]; then
    echo "STOP: target name is forbidden DEV/HML/PROD resource: $TARGET_NAME" >&2
    exit 10
  fi
done

if ! docker inspect "$TARGET_NAME" >/dev/null 2>&1; then
  echo "STOP: container not found: $TARGET_NAME" >&2
  exit 11
fi

CID=$(docker inspect -f '{{.Id}}' "$TARGET_NAME")
DEV_CID="dbdb209728c37ddd6be2f343028d67fe2b0c505d427a279576b2b937712e76e4"
if [[ "$CID" == "$DEV_CID" ]]; then
  echo "STOP: target CID equals DEV real" >&2
  exit 12
fi

VOLS=$(docker inspect -f '{{range .Mounts}}{{.Name}} {{end}}' "$TARGET_NAME")
if echo " $VOLS " | grep -q " ${FORBIDDEN_VOLUME} "; then
  echo "STOP: target mounts DEV real volume" >&2
  exit 13
fi

PORTS=$(docker inspect -f '{{json .NetworkSettings.Ports}}' "$TARGET_NAME")
if echo "$PORTS" | grep -q "$FORBIDDEN_PORT"; then
  echo "STOP: target publishes DEV real host port $FORBIDDEN_PORT" >&2
  exit 14
fi

LABEL=$(docker inspect -f "{{index .Config.Labels \"$EXPECTED_LABEL_KEY\"}}" "$TARGET_NAME" 2>/dev/null || true)
if [[ "$LABEL" != "$EXPECTED_LABEL_VAL" ]]; then
  echo "STOP: missing R28 label ${EXPECTED_LABEL_KEY}=${EXPECTED_LABEL_VAL} (got='$LABEL')" >&2
  exit 15
fi

echo "CLONE_TARGET_OK=$TARGET_NAME"
echo "CLONE_CID=$CID"
echo "CLONE_LABEL=$LABEL"
exit 0
