# De-Vercel Botstack — self-hostable, containerized, no vendor account required

Fork of `ComposioHQ/botstack` (MIT). Goal: the whole product runs from one directory on one machine
(Raspberry Pi 5 / any Linux box) with `docker compose up -d`, and needs **no Vercel, no Composio, no AI Gateway
account** for the core product (web chat, memory, routines, triggers, cron).

Non-goals (deliberately cut — add later only if someone needs them):

- optional Redis / Postgres-backed rate limits (Redis stays a container)
- provider registry with many model vendors (one OpenAI-compatible endpoint is enough)
- direct MCP tools without Composio (chat + memory + routines work without tools; add MCP later)
- Telegram Bot API channel, systemd units, license-audit script, per-bot workspaces

## What is actually Vercel-coupled (verified in code)

| Coupling                  | Where                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| `@vercel/queue` send      | `src/server/routines/send-routine-fired.ts`, `src/server/triggers/send-trigger-fired.ts` |
| `@vercel/queue` callbacks | `src/app/api/queues/routines/route.ts`, `src/app/api/queues/triggers/route.ts`           |
| `@vercel/schedules`       | `src/app/api/routines/tick/route.ts` (cadence from `vercel.json`, every 15 min)          |
| `vercel.json`             | repo root                                                                                |
| Vercel env vars           | `src/env.js` (`VERCEL`, `VERCEL_OIDC_TOKEN`, `VERCEL_URL`), `src/trpc/react.tsx`         |
| Model gateway             | `src/server/agent/agent-deps.ts` (`createGateway`, needs an AI Gateway key)              |
| Composio key required     | `src/env.js` (`COMPOSIO_API_KEY` min length 1)                                           |

`@composio/vercel`'s `VercelProvider` is only an AI SDK adapter and works off-Vercel — left alone.
`turnMaxDurationSeconds = 300` stays: it is a product limit (bot lock TTL, stale-run detection), not a Vercel dependency.

## Target shape

```
one directory: /home/emin/botstack
  deploy/Dockerfile          app image (Next standalone, pnpm)
  deploy/docker-compose.yml  app + postgres(pgvector) + redis
  deploy/.env.example        copy to deploy/.env
  → docker compose -f deploy/docker-compose.yml up -d --build
```

Background work runs **in the app process** (no extra containers): a queue drain loop (every 2 s) and the
routine tick (every 15 min), started from `src/instrumentation.ts`. The queue is one Postgres table, so a restart
does not lose queued trigger events.

## Issues (small, file-disjoint per wave — dispatchable as a parallel swarm)

| #   | Wave              | Issue                                                                                                               | Owns (files)                                                                                                                                                |
| --- | ----------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 11  | 1                 | env schema: drop Vercel vars + `vercel.json`, Composio key optional, model endpoint vars                            | `src/env.js`, `src/env.test.ts`, `.env.example`, `src/trpc/react.tsx`, `vercel.json` (delete)                                                               |
| 12  | 1                 | queue: `queue_messages` table + `enqueue()` + rewire both senders                                                   | `prisma/schema.prisma` + migration, `src/server/queue/enqueue.ts`, `src/server/routines/send-routine-fired.ts`, `src/server/triggers/send-trigger-fired.ts` |
| 13  | 1                 | containerize: Dockerfile + compose + deploy dir                                                                     | `deploy/**`, `next.config.js`                                                                                                                               |
| 14  | 1                 | docs: self-host section                                                                                             | `README.md`                                                                                                                                                 |
| 15  | 2 (after #12)     | background loops: queue drain + 15-min tick, delete the 3 Vercel routes, drop `@vercel/queue` + `@vercel/schedules` | `src/server/queue/drain.ts`, `src/instrumentation.ts`, `src/app/api/queues/**` (delete), `src/app/api/routines/tick/**` (delete), `package.json`            |
| 16  | 2 (after #11)     | model: any OpenAI-compatible endpoint, gateway optional                                                             | `src/server/agent/model.ts`, `src/server/agent/agent-deps.ts`                                                                                               |
| 17  | 2 (after #11)     | composio: boot with no Composio key (empty tool set)                                                                | `src/server/clients/composio.ts`                                                                                                                            |
| 18  | 3 (after #11-#17) | acceptance: compose up on the Pi + smoke test                                                                       | `scripts/smoke-test.sh`                                                                                                                                     |

Issue bodies: `docs/issues/`.

## Swarm rules

1. One issue = one branch `issue-NN-slug` off `de-vercel`, one PR into `de-vercel`.
2. Touch only the files your issue owns. Need something outside? Open a note on the issue instead of editing.
3. `package.json` / `pnpm-lock.yaml`: only remove your own dependency, then `pnpm install`. On conflict: rebase and re-run `pnpm install`.
4. Before the PR: `pnpm vitest run <files you touched>` and `pnpm typecheck` must pass.
5. Each issue body ends with a runnable check command. If the check cannot run (no Docker on the agent's box), say so in the PR.

## Upstream

`origin` = fork, `upstream` = ComposioHQ/botstack. Pull their changes with
`git fetch upstream && git rebase upstream/main`, then re-run CI. The de-Vercel changes are deliberately small so
they can be offered upstream as PRs.

## Definition of done

- [ ] `grep -rn "@vercel/" src package.json` → empty
- [ ] `vercel.json` gone, no `VERCEL` env var read anywhere in `src`
- [ ] App boots with no Composio key, no AI Gateway key (OpenAI-compatible endpoint + key instead)
- [ ] `docker compose -f deploy/docker-compose.yml up -d --build` → app on `:3000`, chat works, a routine fires, a queued trigger runs
- [ ] `pnpm check` green
