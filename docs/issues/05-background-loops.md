# background loops: queue drain + 15-min routine tick, delete the 3 Vercel routes, drop both `@vercel/*` deps

**Wave 2 (needs #12) · Files you own:** `src/server/queue/drain.ts`, `src/instrumentation.ts`, `src/app/api/queues/**` (delete), `src/app/api/routines/tick/**` (delete), `package.json`

## Goal

No Vercel runtime services left. Background work runs inside the app process.

## Steps

1. `src/server/queue/drain.ts` exporting `startBackgroundLoops()`:
   - every 2 s: claim up to 10 `queued` rows, run the topic handler (`runFiredRoutine` for `routine-runs`, the trigger runner for `trigger-events`), mark `done`; on error increment `attempts`, mark `failed` at 5
   - every 15 min: `tickDueRoutines()`
   - no overlapping runs, start once (`globalThis` guard)
2. `src/instrumentation.ts`: call `startBackgroundLoops()` when `process.env.NEXT_RUNTIME === "nodejs"`.
3. Delete `src/app/api/queues/routines`, `src/app/api/queues/triggers`, `src/app/api/routines/tick` — routes and their tests.
4. `package.json`: remove `@vercel/queue` and `@vercel/schedules`, then `pnpm install`.
5. Confirm nothing else imports the deleted routes or the two packages.

## Check

```
pnpm install && pnpm typecheck && grep -rn "@vercel/" src package.json ; test ! -d src/app/api/queues
```
