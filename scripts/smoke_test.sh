#!/usr/bin/env bash
# Starts the built image and checks that it really works before it is published:
# health and version, the web app, login, the diary round trip, statistics, activation, account deletion, file ownership, privilege drop.
# Usage: scripts/smoke_test.sh <image> [expected version]
set -euo pipefail

image="${1:-chronomancer:ci}"
version="${2:-}"
name="chronomancer-smoke"
port=18080
base="http://127.0.0.1:${port}"
admin_email="admin@example.com"
admin_password="smoke-test-password-1"

docker rm -f "$name" >/dev/null 2>&1 || true
docker run -d --name "$name" -p "${port}:3000" \
  -e BASE_URL="$base" -e ADMIN_EMAIL="$admin_email" -e ADMIN_PASSWORD="$admin_password" \
  -e PUID=1000 -e PGID=1000 "$image" >/dev/null

cleanup() {
  echo "--- container log (tail) ---"
  docker logs "$name" 2>&1 | tail -30 || true
  docker rm -f "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT

ok=0
for _ in $(seq 1 40); do
  if curl -fsS "${base}/api/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
[ "$ok" = 1 ] || { echo "FAIL: /api/health never answered"; exit 1; }
echo "health: $(curl -fsS "${base}/api/health")"

node scripts/smoke_test.mjs "$base" "$admin_email" "$admin_password" $version

owner="$(docker exec "$name" stat -c %u:%g /data/chronomancer.sqlite)"
[ "$owner" = "1000:1000" ] || { echo "FAIL: /data/chronomancer.sqlite is owned by $owner, expected 1000:1000"; exit 1; }
echo "data ownership: $owner"

uid="$(docker exec "$name" awk '/^Uid:/{print $2}' /proc/1/status)"
[ "$uid" = "1000" ] || { echo "FAIL: the server runs as uid $uid, expected 1000"; exit 1; }
echo "server runs as uid: $uid"

state="$(docker inspect --format '{{.State.Status}}' "$name")"
[ "$state" = "running" ] || { echo "FAIL: container is $state"; exit 1; }
echo "smoke test passed"
