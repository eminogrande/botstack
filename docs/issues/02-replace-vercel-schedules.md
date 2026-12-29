# Replace `@vercel/schedules` with a systemd timer + internal-secret endpoint

**Phase:** 1 (de-Vercel) · **Estimate:** 0.5 day · **Labels:** de-vercel, phase-1

## Context

Routine ticking is driven by Vercel Cron (`vercel.json`, every 15 minutes). Self-hosted installs need their own scheduler.

## Current code

- `src/app/api/routines/tick/route.ts` — `handleSchedule(async () => { await tickDueRoutines(); })`
- `vercel.json` — `schedules.routines-tick` = `*/15 * * * *`

## Proposed change

1. Route becomes a plain `POST` guarded by an `x-botstack-internal` secret (`INTERNAL_API_SECRET` in `.env`, min 32 chars, compared with a timing-safe compare).
2. Add `deploy/systemd/botstack-tick.service` + `botstack-tick.timer` (`OnCalendar=*:0/15`), executing `curl -fsS -X POST -H "x-botstack-internal: …" http://127.0.0.1:3000/api/routines/tick`.
3. Delete `vercel.json`.
4. Document the 15-minute cadence and how to change it.

## Acceptance criteria

- [ ] `grep -rn "@vercel/schedules" src package.json` → empty
- [ ] `vercel.json` deleted
- [ ] Timer fires and routines due in the window run
- [ ] A request without the secret is rejected (401/403) — add a test
