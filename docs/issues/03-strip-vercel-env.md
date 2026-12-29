# Strip `VERCEL_*` env vars, `vercel.json` and `maxDuration` exports

**Phase:** 1 (de-Vercel) · **Estimate:** 0.5 day · **Labels:** de-vercel, phase-1

## Context

After the queue and cron swaps, the remaining Vercel references are dead config that confuse self-hosters and break `knip`/lint.

## Current code

- `src/env.js` — `VERCEL`, `VERCEL_OIDC_TOKEN`, `VERCEL_URL`; `AI_GATEWAY_API_KEY` is required "unless on Vercel"
- `src/trpc/react.tsx:72` — `if (env.VERCEL_URL) return \`https://${env.VERCEL_URL}\``
- `src/server/clients/turn-limits.ts` + several `route.ts` — `maxDuration = 300` (Vercel Hobby ceiling) and comments referring to it
- `vercel.json`

## Proposed change

1. Remove the three `VERCEL_*` vars from `src/env.js` and their server/client mapping blocks.
2. `src/trpc/react.tsx` — derive the app origin from `BETTER_AUTH_URL` instead.
3. Drop `maxDuration` exports and the "Vercel Hobby's ceiling" comments; keep `turnMaxDurationSeconds` semantics (the bot lock TTL must outlast a turn) and update `src/server/clients/turn-limits.ts` comments accordingly.
4. Delete `vercel.json`.

## Acceptance criteria

- [ ] `grep -rn "VERCEL" src` → empty
- [ ] `grep -rn "vercel" src package.json` → empty (except upstream attribution in docs)
- [ ] `pnpm check` green
