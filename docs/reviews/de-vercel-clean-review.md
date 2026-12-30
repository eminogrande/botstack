# Clean review of the de-Vercel diff (worker with no prior knowledge)

Reviewer had only the requirement list and the diff. Every defect has file:line proof. 2026-12-30.

## Defects

### D1 - HIGH: busy-bot routine/trigger runs are dropped after ~10 s; the 10-minute retry window is dead

`runQueuedTurn` was built for Vercel Queues redelivery: a busy bot throws `RoutineRetryError`/`TriggerRetryError` expecting redelivery "until 10 minutes after `claimedAt`" (`src/server/agent/run-queued-turn.ts:66-70`, `src/server/routines/run-routine.ts:9`). The new drain treats that error like any failure: 5 immediate attempts, 2 s apart, then `status: "failed"` (`src/server/queue/drain.ts:102-114`, `drainIntervalMilliseconds = 2_000` line 15, `maxAttempts = 5` line 19).
Proof: `src/server/clients/rate-limit.ts:69` `if (!acquired) throw new BotBusyError(bot.name)` -> `run-queued-turn.ts:69` `throw turn.retryError()` -> `drain.ts:109` fail at 5 attempts. My own test proves the timing: `drain.test.ts:117-134` fails a message after 5 back-to-back drains. `busyRetryWindowMilliseconds = 10 * 60 * 1000` is never reached.
Impact: a routine that fires while the owner is chatting is permanently failed after ~8-10 s instead of retried for 10 minutes. This is the most common real-world case.

### D2 - HIGH: a brief Redis outage permanently loses queued work

Two paths:

- Redis down at the dedupe step: `store.setIfAbsent` (`run-queued-turn.ts:41`) rejects -> drain retries 5x over ~10-20 s (2 s command timeout, `src/server/clients/redis.ts:36-37`) -> `failed`. A `docker compose restart redis` taking >20 s burns every in-flight message.
- Redis down only at the bot-lock step: `RedisUnavailableError` (`rate-limit.ts:66`) is not `BotBusyError`, so `run-queued-turn.ts:57-63` logs a warning and returns `"ran"` -> the drain marks the message **done although nothing ran**. Silent loss.
  Proof: `run-queued-turn.ts:56-63` + `drain.ts:98-101`. No backoff anywhere in `drain.ts`.

### D3 - MEDIUM: the healthcheck does not prove DB readiness; its comment is false

`deploy/docker-compose.yml:51` says "the root page queries the database, so it is a real readiness check". For an anonymous request it does not: `src/app/page.tsx:10-14` only queries the DB when a session exists, and better-auth returns before any DB call without a session cookie (`node_modules/better-auth/dist/api/routes/session.mjs`: `if (!sessionCookieToken) return null;`; no `cookieCache` in `src/server/better-auth/config.ts`).
Proof: `grep -n "db\|getSession" src/app/layout.tsx` -> empty; `page.tsx:11-14` guards `findMainBot` behind `if (session)`. `scripts/smoke-test.sh:155` repeats the false claim.

### D4 - MEDIUM: `deploy/.env.example` steers gateway users into a broken model config

Both options ship non-empty: `AI_BASE_URL="https://api.openai.com/v1"`, `AI_API_KEY="your-model-api-key"` (lines 19-20) **and** `AI_GATEWAY_API_KEY="your-ai-gateway-key"` (line 22). `resolveModel` prefers `AI_BASE_URL` whenever set (`model.ts:13`). A user who fills in only a real gateway key passes validation and then every chat call goes to api.openai.com with the literal key `your-model-api-key` -> 401. Same trap in the root `.env.example`.

### D5 - MEDIUM: the first routine tick is 15 minutes after boot; restarts delay or starve routines

`startBackgroundLoops` only sets `setInterval(..., 15 * 60 * 1_000)` (`drain.ts:146`); no immediate tick. Proof: `drain.test.ts:166-172` asserts the tick is _not_ called before 15 min.

### D6 - MEDIUM (design): crash after claim turns redelivery into a no-op

The drain bumps `attempts` but keeps `status: "queued"` during processing (`drain.ts:85-88`). After a crash mid-run the message is redelivered, but the Redis dedupe key (24 h TTL, `run-queued-turn.ts:14,41-42`) was already set -> `"duplicate"` -> done without running. At-most-once on crash, on hardware where power cuts happen.

### D7 - LOW: a keyless local endpoint is rejected at boot, and a test asserts the impossible state

`model.ts:16-17` says local servers ignore the key; `model.test.ts:57-70` asserts the no-key path works. But `src/env.js:112-117` requires `AI_API_KEY` whenever `AI_BASE_URL` is set and no gateway key exists. Proved by running `createBotstackEnv`: `AI_BASE_URL` only -> rejected; `AI_BASE_URL` + empty key -> rejected (`emptyStringAsUndefined`); dummy key -> accepted.

### D8 - LOW: `QueueMessage` rows are never pruned

`grep -rn "queueMessage.delete\|deleteMany" src/server/queue` -> nothing. On a Pi's SD card the table and its indexes grow without bound.

### D9 - LOW (operational): the runtime image carries the entire dev dependency tree

`deploy/Dockerfile:77` copies all of `/app/node_modules` (`du -sh node_modules` -> 1.3 GB), including TypeScript, vitest, oxlint and the `vercel` CLI, just to run `prisma migrate deploy`.

## Requirement gaps

1. **The repo still ships a Vercel-coupled CLI as its primary "Get started" path**: `cli/package.json:42` `"vercel": "69.2.0"`, `cli/src/clis/vercel/ensure-vercel-signed-in.ts:23` reads `VERCEL_TOKEN`, `README.md:40-52` still says `npx create-botstack` needs Vercel + GitHub + Composio accounts. The _app_ meets the requirement; the _repo_ does not. Deliberate scope cut (PLAN.md), but the smoke test's grep is scoped to `src` + root `package.json`, which hides it. Stale: `pnpm-workspace.yaml` `minimumReleaseAgeExclude: "@vercel/queue@0.12.1"`.
2. **The smoke test is not end to end.** It never signs up, never chats, never calls a model. The inserted routine uses `routineId: "smoke-test-missing"`, so `runRoutine` returns `"skipped"`, and even a `failed` outcome is a PASS (`smoke-test.sh:214-215`). A stack with a garbage `AI_API_KEY` passes every check.
3. **The default model is gateway-shaped**: `anthropic/claude-opus-5.5` is sent verbatim to OpenAI-compatible endpoints. Documented, but the shipped default breaks the custom-endpoint path out of the box.
4. Cosmetic: `turn-limits.ts:3` comment "Vercel Hobby's ceiling".

## Verified clean (ran them)

`tsc --noEmit` exit 0; `oxlint` 0 errors; `prettier --check .` clean; 6 targeted test files, 40 tests passed. No `@vercel/` in `src` or root `package.json`; no `vercel.json`; no `VERCEL_` env reads in `src`. `@composio/vercel`'s dist has no `process.env`/VERCEL reads. Boots with no Composio/Slack/Photon keys; channel modules throw clear per-channel errors. Claim is a correct compare-and-set; batch bounded at 10; double-drain guarded; idempotency keys per-occurrence and per-delivery; `enqueue` swallows only P2002. Migrations run before the server; build needs no DB; `.dockerignore` excludes `.env`; base images multi-arch incl. arm64.

## Reasoning

What a reviewer who knew the team's reasoning would miss:

1. **D1**: the retry window was a contract with _Vercel Queues' redelivery backoff_. No line of `run-queued-turn.ts` changed, so the diff never flags it; you only catch it by reading the old consumer's expectations against the new producer's timing.
2. **D3**: "the root page queries the database" is true for a signed-in user. The healthcheck is anonymous and better-auth short-circuits. Anyone who tested while logged in would sign off.
3. **D7**: the model test mocks `~/env`, so it asserts a state `env.js` refuses at boot. Green tests, unreachable behavior.
4. **Req gap 2**: the smoke test verifies the _plumbing_, not the _stack_; `failed = PASS` makes it unable to catch the most likely misconfiguration.
5. **D4**: each line looks reasonable in isolation; the defect is the combination with `resolveModel`'s precedence. Fake-but-non-empty values pass validation and win.

## Decision

Change before shipping: D1/D2 (one retry policy), D3 (healthcheck that touches Postgres), D4 (env examples), D5 (immediate tick), req gap 2 (smoke test fails on a broken model).
Deliberately leave: the CLI's Vercel scope (separate workstream, but stop pointing README "Get started" at it), `@composio/vercel`, the 300 s limit, the full node_modules copy, queue retention and crash-dedupe semantics (follow-ups).
