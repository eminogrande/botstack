# Self-host Botstack on the Pi

Goal: everything (app, Postgres, Redis, cron, queue) runs on `pi-server`. No Vercel account at runtime.

## 1. Install prerequisites (on the Pi)

- [ ] Node 26.15.0 (aarch64) + `pnpm@12.29.0` (repo pins both in `.nvmrc` / `package.json`)
- [ ] Postgres with the `vector` extension (migration runs `CREATE EXTENSION IF NOT EXISTS vector`)
- [ ] Redis
- [ ] `cloudflared` (tunnel for public HTTPS — webhooks/auth need a public URL)

## 2. Remove the 3 Vercel-only pieces

- [ ] **Queues**: replace `@vercel/queue` (`send` in `src/server/routines/send-routine-fired.ts`, `src/server/triggers/send-trigger-fired.ts`; `handleCallback` in both `src/app/api/queues/*/route.ts`) with a local POST to the app's own route, guarded by an internal shared-secret header. Remove the dep.
- [ ] **Cron**: replace `@vercel/schedules` in `src/app/api/routines/tick/route.ts` with the same shared-secret check. Add a systemd timer calling it every 15 min (matches `vercel.json`). Delete `vercel.json`.
- [ ] **Composio provider**: swap `VercelProvider` from `@composio/vercel` in `src/server/clients/composio.ts` for `@composio/core`'s built-in provider (check 0.34.0 exports). Remove the dep.

## 3. Make model calls Vercel-free (optional, pick one)

- [ ] Option A: keep `AI_GATEWAY_API_KEY` (AI Gateway works off-Vercel; `env.js` only demands OIDC *on* Vercel).
- [ ] Option B for full independence: replace `createGateway` in `src/server/agent/agent-deps.ts` with a direct provider package (`@ai-sdk/anthropic` etc.) and `BOTSTACK_DEFAULT_MODEL` parsing.

## 4. Config

- [ ] `cp .env.example .env` and fill: `DATABASE_URL`, `REDIS_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (tunnel https URL), `COMPOSIO_API_KEY`, `AI_GATEWAY_API_KEY`, optional Photon/Slack vars.
- [ ] Strip `VERCEL_*` handling in `src/env.js` and `VERCEL_URL` branch in `src/trpc/react.tsx`.

## 5. Run it

- [ ] `pnpm install && pnpm db:migrate && pnpm build`
- [ ] systemd unit: `pnpm start` (long-lived Next server, restart on failure)
- [ ] systemd timer: `curl -X POST -H "x-internal-secret: ..." https://<tunnel>/api/routines/tick` every 15 min
- [ ] cloudflared service pointing at `localhost:3000`; set `BETTER_AUTH_URL` to the tunnel URL
- [ ] Verify: `pnpm test`, sign in, create a bot, chat on web, one routine fires, one queue message routes.

## Verify done

- [ ] `grep -rn "@vercel/" src package.json` returns nothing
- [ ] `curl https://<tunnel>` serves the app from the Pi with Vercel env vars unset
