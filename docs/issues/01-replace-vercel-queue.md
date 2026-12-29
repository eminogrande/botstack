# Replace `@vercel/queue` with a Postgres-backed queue

**Phase:** 1 (de-Vercel) · **Estimate:** 1 day · **Labels:** de-vercel, phase-1

## Context

Botstack dispatches routine and trigger events through Vercel Queues. That makes a Vercel account mandatory at runtime and blocks self-hosting on plain Postgres.

## Current code

- `src/server/routines/send-routine-fired.ts` — `send("routine-runs", message, { idempotencyKey })`
- `src/server/triggers/send-trigger-fired.ts` — `send("trigger-events", message, { idempotencyKey })`
- `src/app/api/queues/routines/route.ts`, `src/app/api/queues/triggers/route.ts` — `handleCallback(...)` wrappers
- `package.json` — `"@vercel/queue": "0.12.1"`

## Proposed change

1. Prisma migration: `queue_messages(id, topic, payload jsonb, idempotency_key unique, status, attempts, next_attempt_at, created_at, last_error)`.
2. `src/server/queue/enqueue.ts` — `enqueue(topic, payload, idempotencyKey)` with `on conflict do nothing` (same at-least-once + idempotency semantics as `send`).
3. `src/server/queue/worker.ts` — poll with `for update skip locked`, run the topic handler, mark done; retry with exponential backoff (max 5), then `status = 'failed'`.
4. Worker entry points: in-process via Next `instrumentation.ts`, and standalone `pnpm worker` (systemd unit). One code path.
5. Rewire both `send-*.ts` files to `enqueue`.
6. Queue routes become plain `POST` handlers: verify the `x-botstack-internal` secret, parse with the existing zod schema, call the same handler.
7. Remove `@vercel/queue` from `package.json`.

## Acceptance criteria

- [ ] `grep -rn "@vercel/queue" src package.json` → empty
- [ ] A routine fires end-to-end on a plain Postgres instance
- [ ] A trigger event is processed within a few seconds
- [ ] Duplicate enqueue with the same idempotency key produces exactly one run
- [ ] Existing routine/trigger tests pass (add a test for the new queue module)

## Notes

Keep the routes and their zod schemas — they double as manual replay endpoints and as the worker→handler boundary.
