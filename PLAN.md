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

| #   | Wave          | Status | Issue                                                                                                               |
| --- | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------- |
| 11  | 1             | done   | env schema: drop Vercel vars + `vercel.json`, Composio key optional, model endpoint vars                            |
| 12  | 1             | done   | queue: `queue_messages` table + `enqueue()` + rewire both senders                                                   |
| 13  | 1             | done   | containerize: Dockerfile + compose + deploy dir                                                                     |
| 14  | 1             | done   | docs: self-host section                                                                                             |
| 15  | 2 (after #12) | done   | background loops: queue drain + 15-min tick, delete the 3 Vercel routes, drop `@vercel/queue` + `@vercel/schedules` |
| 16  | 2 (after #11) | done   | model: any OpenAI-compatible endpoint, gateway optional                                                             |
| 17  | 2 (after #11) | done   | composio: boot with no Composio key (empty tool set)                                                                |
| 19  | 2 (after #11) | done   | cli: the setup wizard must still collect a Composio key                                                             |
| 20  | 3 (after #17) | done   | composio: the keyless stub must cover the whole client surface                                                      |
| 18  | 3 (after all) | script | acceptance: compose up on the Pi + smoke test                                                                       |

`script` = the smoke test is written and passes syntax/negative checks; running it against the real stack needs Docker on the Pi.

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

- [x] `grep -rn "@vercel/" src package.json` → empty
- [x] `vercel.json` gone, no `VERCEL` env var read anywhere in `src`
- [x] App boots with no Composio key, no AI Gateway key (OpenAI-compatible endpoint + key instead)
- [x] `docker compose -f deploy/docker-compose.yml up -d --build` → app on `:3000` returns 200, the queue round trip runs, and a chat turn streams a model reply
- [x] `pnpm check` green — except the pre-existing `src/server/memory/memory-file-path.test.ts` failure, which is untouched by this work
