#!/usr/bin/env bash
#
# Smoke test for the self-hosted stack.
#
# Run it from a fresh checkout:
#   cp deploy/.env.example deploy/.env    # then fill it in
#   docker compose -f deploy/docker-compose.yml up -d --build
#   bash scripts/smoke-test.sh
#
# Every check prints one PASS/FAIL line; the script exits non-zero if any check failed.

set -euo pipefail

REPO_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

COMPOSE_FILE="deploy/docker-compose.yml"
APP_URL="http://localhost:3000"
DB_SERVICE="db"

PASSED=0
FAILED=0
FAILED_CHECKS=()

pass() {
  printf 'PASS: %s\n' "$1"
  PASSED=$((PASSED + 1))
}

fail() {
  printf 'FAIL: %s\n' "$1"
  FAILED=$((FAILED + 1))
  FAILED_CHECKS+=("$1")
}

summary() {
  printf -- '----\n'
  printf '%d check(s) passed, %d failed\n' "$PASSED" "$FAILED"
  if [ "${#FAILED_CHECKS[@]}" -gt 0 ]; then
    printf 'failed checks:\n'
    for check_name in "${FAILED_CHECKS[@]}"; do
      printf '  - %s\n' "$check_name"
    done
  fi
  [ "$FAILED" -eq 0 ]
}

compose() {
  docker compose -f "$COMPOSE_FILE" "$@"
}

# Runs one SQL statement inside the db container. The statement is an argument of the
# container shell, so quotes in it never fight with the local shell quoting. The db image
# (pgvector/pgvector:pg17) ships the psql client, so nothing else is needed.
db_sql() {
  compose exec -T "$DB_SERVICE" sh -c \
    'exec psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-botstack}" -tA -q -c "$1"' \
    _ "$1"
}

# "running/healthy" when the service is up and its healthcheck passes.
service_state() {
  local service="$1" cid
  # `ps -q` lists the running containers of the service only.
  cid="$(compose ps -q "$service" 2>/dev/null | head -n 1 || true)"
  if [ -z "$cid" ]; then
    printf 'not running'
    return
  fi
  docker inspect -f \
    '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{else}}no healthcheck{{end}}' \
    "$cid" 2>/dev/null || printf 'unknown'
}

# ---- prerequisites ----------------------------------------------------------

if ! command -v docker >/dev/null 2>&1; then
  fail "docker is not installed"
  printf 'Docker is not installed. Install Docker (with the compose v2 plugin), then run this script again.\n'
  summary || true
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  fail "docker compose (v2) is not available"
  printf 'The docker compose v2 plugin is missing. Install it, then run this script again.\n'
  summary || true
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  fail "the Docker daemon is not running"
  printf 'The Docker daemon is not running. Start Docker, then run this script again.\n'
  summary || true
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  fail "curl is not installed"
  printf 'curl is not installed. Install it (apt-get install curl), then run this script again.\n'
  summary || true
  exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
  fail "$COMPOSE_FILE is missing"
  printf 'The compose file is missing. Run this script from a checkout of the repository.\n'
  summary || true
  exit 1
fi

# `compose ps` fails when the stack was never set up (no deploy/.env), so it doubles as
# the "is the stack running" check.
if ! compose ps >/dev/null 2>&1; then
  fail "the stack is not running"
  printf 'The stack is not running: docker compose -f deploy/docker-compose.yml up -d --build first (deploy/.env must exist).\n'
  summary || true
  exit 1
fi

# ---- checks -----------------------------------------------------------------

# The raw `ps` output, so the pasted log shows the health of every service.
printf 'docker compose -f %s ps:\n' "$COMPOSE_FILE"
compose ps || true

for service in db redis app; do
  waited=0
  state=""
  while :; do
    state="$(service_state "$service")"
    if [ "$state" = "running/healthy" ]; then
      break
    fi
    # A container that does not exist will not appear: no point in waiting for it.
    if [ "$state" = "not running" ] || [ "$waited" -ge 90 ]; then
      break
    fi
    sleep 3
    waited=$((waited + 3))
  done
  if [ "$state" = "running/healthy" ]; then
    pass "service $service is up and healthy"
  else
    fail "service $service is not up and healthy (state: $state)"
    if [ "$state" = "not running" ]; then
      printf 'The stack is not running: docker compose -f deploy/docker-compose.yml up -d --build first (deploy/.env must exist).\n'
    fi
  fi
done

http_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$APP_URL/" 2>/dev/null || true)"
http_code="${http_code:-000}"
if [ "$http_code" = "200" ]; then
  pass "GET $APP_URL/ returns 200 (the root page queries the database)"
else
  fail "GET $APP_URL/ returns $http_code, expected 200"
fi

if grep -rn "@vercel/" src package.json >/dev/null 2>&1; then
  fail "a @vercel/ dependency is still referenced in src or package.json"
  grep -rn "@vercel/" src package.json | head -n 10 || true
else
  pass "no @vercel/ dependency in src or package.json"
fi

if [ ! -f vercel.json ]; then
  pass "vercel.json does not exist"
else
  fail "vercel.json exists"
fi

# The migration must have run: a failed `prisma migrate deploy` leaves the table missing.
if [ "$(db_sql "SELECT to_regclass('public.\"QueueMessage\"') IS NOT NULL;" 2>/dev/null || printf '')" = "t" ]; then
  pass "the QueueMessage table exists (the migration ran)"
else
  fail "the QueueMessage table is missing (the migration did not run)"
fi

# Queue round trip: insert a queued routine-runs row and wait for the drain loop in the app
# process to take it out of the queued state. The run itself may fail without a model
# endpoint, so only the state change is asserted.
KEY="smoke-test-$(date -u +%Y%m%d%H%M%S)-$$"
DUE="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
INSERT_SQL="INSERT INTO \"QueueMessage\" (\"id\", \"topic\", \"payload\", \"idempotencyKey\", \"attempts\", \"status\")
VALUES (gen_random_uuid()::text, 'routine-runs', '{\"routineId\":\"smoke-test-missing\",\"dueAt\":\"$DUE\",\"claimedAt\":\"$DUE\"}'::jsonb, '$KEY', 0, 'queued');"

cleanup_row() {
  db_sql "DELETE FROM \"QueueMessage\" WHERE \"idempotencyKey\" = '$KEY';" >/dev/null 2>&1 || true
}
trap cleanup_row EXIT

if db_sql "$INSERT_SQL" >/dev/null 2>&1; then
  pass "inserted a queued routine-runs row (idempotencyKey $KEY)"
else
  fail "could not insert a queued routine-runs row"
fi

status=""
deadline=$((SECONDS + 30))
while [ "$SECONDS" -lt "$deadline" ]; do
  status="$(db_sql "SELECT \"status\" FROM \"QueueMessage\" WHERE \"idempotencyKey\" = '$KEY';" 2>/dev/null || printf '')"
  status="$(printf '%s' "$status" | tr -d '[:space:]')"
  if [ -n "$status" ] && [ "$status" != "queued" ]; then
    break
  fi
  sleep 2
done

case "$status" in
  done)
    pass "the queue round trip finished: the row left the queued state (done)"
    ;;
  failed)
    pass "the queue round trip finished: the row left the queued state (failed, no model endpoint)"
    ;;
  "")
    fail "the queue round trip failed: the inserted row is gone"
    ;;
  *)
    fail "the queue round trip failed: the row is still queued after 30s"
    ;;
esac

if summary; then
  exit 0
fi
exit 1
