# Make Redis optional (Postgres fallback for rate limits and bot locks)

**Phase:** 4 (no third-party services / Pi friendly) · **Estimate:** 0.5 day · **Labels:** de-vercel, phase-4

## Context

`REDIS_URL` is a required env var. On a Raspberry Pi, running a separate Redis daemon is avoidable friction, and a vendor-free install should not need one.

## Current code

- `src/server/clients/redis.ts` — `RedisStore` abstraction (INCR/expiry/set-if-absent/delete-if-equals/…)
- `src/env.js` — `REDIS_URL` required
- `src/server/clients/resumable-streams.ts` — resumable streaming over Redis

## Proposed change

1. Extend the store abstraction with a Postgres-backed implementation of the same operations (`src/server/clients/postgres-store.ts`), using `INSERT … ON CONFLICT` for the atomic counter and advisory locks for bot locks.
2. `REDIS_URL` optional: use Redis when set, Postgres otherwise (`BOTSTACK_STORE=redis|postgres|auto`).
3. Resumable streams: keep Redis for cross-instance resume, or move stream state to Postgres so a single-node install needs no Redis.

## Acceptance criteria

- [ ] The app boots and enforces rate limits with `REDIS_URL` unset
- [ ] Rate-limit and bot-lock tests pass against both backends
- [ ] `.env.example` documents the optional Redis path
