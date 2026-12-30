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

http_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$APP_URL/api/health" 2>/dev/null || true)"
http_code="${http_code:-000}"
if [ "$http_code" = "200" ]; then
  pass "GET $APP_URL/api/health returns 200 (SELECT 1 against the database)"
else
  fail "GET $APP_URL/api/health returns $http_code, expected 200"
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
  if [ -n "${SMOKE_EMAIL:-}" ]; then
    db_sql "DELETE FROM \"user\" WHERE \"email\" = '$SMOKE_EMAIL';" >/dev/null 2>&1 || true
  fi
  if [ -n "${COOKIE_JAR:-}" ]; then rm -f "$COOKIE_JAR"; fi
  if [ -n "${CHAT_BODY:-}" ]; then rm -f "$CHAT_BODY"; fi
  if [ -n "${SIGNUP_BODY:-}" ]; then rm -f "$SIGNUP_BODY"; fi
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
    fail "the queue round trip failed: the row ended in failed"
    ;;
  "")
    fail "the queue round trip failed: the inserted row is gone"
    ;;
  *)
    fail "the queue round trip failed: the row is still queued after 30s"
    ;;
esac


# End-to-end chat: sign up a throwaway user, create a bot, ask for one short model reply,
# and assert the Run succeeded with a non-empty reply. Catches a bad model key or URL.
SMOKE_EMAIL="smoke-$KEY@local.test"
SMOKE_PASSWORD="smoke-test-password-123"
BOT_NAME="Smoke Bot"  # max 32 characters; each run gets a fresh owner
THREAD_ID=""  # the bot's own thread, read from the database after the bot exists
COOKIE_JAR="$(mktemp)"
CHAT_BODY="$(mktemp)"
SIGNUP_BODY="$(mktemp)"

signup_code="$(curl -sS -o "$SIGNUP_BODY" -w '%{http_code}' -c "$COOKIE_JAR" \
  -H 'content-type: application/json' \
  -d "{\"name\":\"Smoke Test\",\"email\":\"$SMOKE_EMAIL\",\"password\":\"$SMOKE_PASSWORD\"}" \
  "$APP_URL/api/auth/sign-up/email" 2>/dev/null || true)"
signup_code="${signup_code:-000}"

if [ "$signup_code" = "200" ]; then
  pass "signed up a throwaway user ($SMOKE_EMAIL)"
else
  fail "sign-up returned $signup_code, expected 200"
  printf 'sign-up body: %s\n' "$(head -c 300 "$SIGNUP_BODY" 2>/dev/null || true)"
fi

if [ "$signup_code" = "200" ]; then
  curl -sS -o /dev/null --max-time 20 -c "$COOKIE_JAR" -b "$COOKIE_JAR" \
    -H 'content-type: application/json' \
    -d "{\"0\":{\"json\":{\"name\":\"$BOT_NAME\",\"palette\":\"teal\",\"shape\":\"ghost\"}}}" \
    "$APP_URL/api/trpc/bots.create?batch=1" >/dev/null 2>&1 || true
  BOT_ID="$(db_sql "SELECT b.\"id\" FROM \"Bot\" b JOIN \"user\" u ON u.\"id\" = b.\"ownerId\" WHERE u.\"email\" = '$SMOKE_EMAIL' LIMIT 1;" 2>/dev/null | tr -d '[:space:]' || true)"
  if [ -z "$BOT_ID" ]; then
    fail "could not create a bot for the smoke-test user"
  else
    pass "created a bot through the tRPC API (botId $BOT_ID)"
    # The web chat uses the bot's own thread; any other id is rejected as an outdated chat.
    THREAD_ID="$(db_sql "SELECT \"id\" FROM \"Thread\" WHERE \"botId\" = '$BOT_ID' LIMIT 1;" 2>/dev/null | tr -d '[:space:]' || true)"
    if [ -z "$THREAD_ID" ]; then
      fail "could not find the bot's chat thread"
    fi
    chat_code="$(curl -sS -N --max-time 120 -o "$CHAT_BODY" -w '%{http_code}' -b "$COOKIE_JAR" \
      -H 'content-type: application/json' \
      -d "{\"id\":\"$THREAD_ID\",\"botId\":\"$BOT_ID\",\"message\":{\"id\":\"smoke-msg-$KEY\",\"role\":\"user\",\"parts\":[{\"type\":\"text\",\"text\":\"Reply with the single word: pong\"}]}}" \
      "$APP_URL/api/chat" 2>/dev/null || true)"
    chat_code="${chat_code:-000}"
    if [ "$chat_code" != "200" ]; then
      fail "POST $APP_URL/api/chat returned $chat_code, expected 200"
    else
      run_status="$(db_sql "SELECT \"status\" FROM \"Run\" WHERE \"botId\" = '$BOT_ID' ORDER BY \"startedAt\" DESC LIMIT 1;" 2>/dev/null | tr -d '[:space:]' || true)"
      # The parts array holds step markers and text parts; take the first text part of the last reply.
      reply_text="$(db_sql "SELECT coalesce((SELECT p->>'text' FROM jsonb_array_elements(\"parts\") p WHERE p->>'type' = 'text' LIMIT 1), '') FROM \"Message\" WHERE \"threadId\" = '$THREAD_ID' AND \"role\" = 'assistant' ORDER BY \"createdAt\" DESC LIMIT 1;" 2>/dev/null || true)"
      if [ "$run_status" = "succeeded" ] && [ -n "$reply_text" ]; then
        pass "the model answered end to end (run succeeded, ${#reply_text} characters saved)"
      else
        fail "the model call did not succeed (run status: ${run_status:-missing}, saved reply length: ${#reply_text})"
        printf 'chat body head: %s\n' "$(head -c 300 "$CHAT_BODY" 2>/dev/null || true)"
      fi
    fi
  fi
fi

if summary; then
  exit 0
fi
exit 1
