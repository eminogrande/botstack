# Plan: de-Vercel Botstack — 100% open source, self-hostable, zero required 3rd-party service

Status: draft for the fork `botstack-selfhost` (fork of `ComposioHQ/botstack`).
Scope: run the whole product on one machine (Raspberry Pi 5 or VPS): app, Postgres, Redis, cron, queue, tunnels.
License of this repo: MIT. All current runtime dependencies are permissively licensed (Composio ISC, BetterMemory MIT, AI SDK Apache-2.0, Next MIT, Prisma Apache-2.0) — see "License audit" below.

## Why

Upstream Botstack is deploy-only: `npx create-botstack` provisions a Vercel project + Vercel Postgres/Redis and the app is written against three Vercel-only services (`@vercel/queue`, `@vercel/schedules`, Vercel AI Gateway/OIDC). That makes it impossible to run without a Vercel account, and it puts a paid vendor between the user and their own bots. The goal of this fork: the same product, running anywhere, with no account required for any core feature (web chat, memory, routines, triggers, MCP tools, cron).

Non-goals: reimplementing Composio's app catalogue from scratch, reimplementing model gateways, or rewriting the product. Non-goals are handled by adapters (see Phase 4).

## Ground truth: what is actually Vercel-coupled

Verified in code (paths relative to repo root):

| Coupling | Where | Notes |
|---|---|---|
| `@vercel/queue` send | `src/server/routines/send-routine-fired.ts`, `src/server/triggers/send-trigger-fired.ts` | topics `routine-runs`, `trigger-events`; uses `idempotencyKey` |
| `@vercel/queue` callback | `src/app/api/queues/routines/route.ts`, `src/app/api/queues/triggers/route.ts` | `handleCallback` wrappers, `maxDuration = 300` |
| `@vercel/schedules` | `src/app/api/routines/tick/route.ts` | `handleSchedule`; cadence from `vercel.json` = every 15 min |
| `vercel.json` | repo root | cron schedule + function/queue trigger config |
| Composio provider | `src/server/clients/composio.ts` | `new VercelProvider()` from `@composio/vercel` |
| Model gateway | `src/server/agent/agent-deps.ts` | `createGateway()` from `ai`, `AI_GATEWAY_API_KEY` |
| Vercel env | `src/env.js` | `VERCEL`, `VERCEL_OIDC_TOKEN`, `VERCEL_URL` optional; `AI_GATEWAY_API_KEY` required **unless** on Vercel |
| Vercel URL | `src/trpc/react.tsx` | `env.VERCEL_URL` → `https://…` |
| Function timeouts | several `route.ts` | `maxDuration = 300` (Hobby ceiling) — harmless self-hosted, dropped in Phase 1 |

Third-party *services* (not code deps) that block "no vendor" installs:

- **Composio** — app catalogue, OAuth, triggers, hosted tool execution (ISC client, hosted SaaS).
- **Photon** — iMessage/Telegram delivery (optional today; env vars optional).
- **AI Gateway** — model routing (optional; any provider SDK or Ollama works once Phase 3 lands).

## Phases (each phase = one PR series on this fork)

### Phase 0 — Fork, sync policy, CI without Vercel (0.5 day)

- Fork `ComposioHQ/botstack` → `<you>/botstack` (keep the name so upstream sees it; add `upstream` remote).
- Remotes: `origin` = your fork, `upstream` = `https://github.com/ComposioHQ/botstack.git`.
- Sync policy: `gh repo sync` weekly + on demand; rebase de-Vercel PRs on upstream `main` before pushing upstream.
- CI: GitHub Actions, no Vercel previews — build + test + lint on a plain runner (`pnpm install && pnpm check && pnpm build`).
- Every upstream merge → re-run Phase 1-3 patches (keep them small and isolated to survive merges).

Acceptance: CI green on a fork commit that contains no Vercel config.

### Phase 1 — Remove the three Vercel runtime services (1 day)

1. **Local queue** (replaces `@vercel/queue`).
   - New table `queue_messages(id, topic, payload jsonb, idempotency_key unique, status, attempts, next_attempt_at, created_at)` via Prisma migration.
   - New `src/server/queue/enqueue.ts`: `enqueue(topic, payload, idempotencyKey)` → insert, `on conflict do nothing`.
   - New `src/server/queue/worker.ts`: poll `for update skip locked`, hand message to the topic handler, mark done / retry with exponential backoff (max 5 attempts, then `status = 'failed'`).
   - Worker runs in-process in the Next server (`setInterval` in an `instrumentation.ts` hook) **and** can run standalone (`pnpm worker`) — one code path, two entry points.
   - Rewire `send-routine-fired.ts` / `send-trigger-fired.ts` to `enqueue`.
   - Replace `handleCallback` in both queue routes with a plain `POST` that checks the internal secret header and parses the body with the same zod schemas; keep the routes (they stay useful for manual replays).
   - Delete `@vercel/queue` from `package.json`.
2. **Cron** (replaces `@vercel/schedules`).
   - `src/app/api/routines/tick/route.ts` → plain `POST` guarded by `x-botstack-internal` secret (shared secret in `.env`, `INTERNAL_API_SECRET`).
   - Ship `deploy/systemd/botstack-tick.service` + `.timer` (every 15 min) → `curl -fsS -X POST -H "x-botstack-internal: …" http://127.0.0.1:3000/api/routines/tick`.
   - Delete `vercel.json`.
3. **Strip env**: remove `VERCEL`, `VERCEL_OIDC_TOKEN`, `VERCEL_URL` from `src/env.js` and the `VERCEL_URL` branch in `src/trpc/react.tsx`; drop `maxDuration` exports.

Acceptance: `grep -rn "@vercel/" src package.json` → empty; a routine fires on the timer; a trigger message routes within seconds; `pnpm test` green.

### Phase 2 — Install path without Vercel tooling (0.5 day)

- `deploy/systemd/`: `botstack.service` (Next server, `pnpm start`, restart on failure), `botstack-tick.{service,timer}`, `botstack-worker.service` (optional standalone worker).
- `deploy/nginx/botstack.conf` + `deploy/cloudflared/botstack.yml` (public HTTPS for webhooks/auth) — or plain reverse proxy if the user has a domain.
- `scripts/install-local.sh`: checks for node/pnpm/postgres(+pgvector)/redis, creates the DB, writes `.env` from `.env.example`, runs `pnpm install && pnpm db:migrate && pnpm build`, installs systemd units.
- `scripts/smoke-test.sh`: sign-in page reachable, `/api/health` 200, one chat turn, one routine, one trigger.
- Documented requirement changes: Node ≥ 26.15, Postgres with `vector` extension (migration runs `CREATE EXTENSION IF NOT EXISTS vector`), Redis (or swap to Postgres-backed rate limiting — see Phase 4).

Acceptance: a fresh Debian box → `sudo bash scripts/install-local.sh` → app on `localhost:3000` with zero Vercel env vars set.

### Phase 3 — Model provider lock-in removal (0.5 day)

- New `src/server/agent/model-provider.ts`: registry keyed by `BOTSTACK_MODEL_PROVIDER`:
  - `gateway` → `createGateway()` (today's behaviour, works with an AI Gateway key from any issuer),
  - `anthropic` / `openai` / `openrouter` / `ollama` → direct AI SDK providers (`@ai-sdk/anthropic`, `@ai-sdk/openai`, `@ai-sdk/openai-compatible`),
  - `custom` → `baseURL` + `apiKey` for any OpenAI-compatible endpoint (LM Studio, vLLM, Ollama).
- `BOTSTACK_DEFAULT_MODEL` becomes `provider/model`; default provider from `BOTSTACK_MODEL_PROVIDER`.
- `src/env.js`: `AI_GATEWAY_API_KEY` required **only** when provider = `gateway`.
- Docs: provider matrix + cost/privacy table.

Acceptance: the app runs a full chat turn with `BOTSTACK_MODEL_PROVIDER=ollama` and no Vercel/Gateway account.

### Phase 4 — Optional third-party services (integrations tiering) (1–2 days)

Goal: a 100%-OSS install (no Composio, no Photon, no Gateway) still gives web chat + memory + routines + MCP tools.

- **Integrations tier**: `INTEGRATIONS_MODE=mcp-only|composio` (default `composio` upstream, `mcp-only` in this fork's self-host preset).
  - `mcp-only`: tools come from the user's own MCP servers (`src/server/composio/custom-mcp-servers.ts` already registers remote MCP servers — reuse that path, drop Composio toolkit calls).
  - `composio`: today's behaviour.
- **Photon**: already optional in `src/env.js`; document Telegram/iMessage as add-ons; add a plain Telegram Bot API channel as the fully-OSS alternative to Photon.
- **Memory**: `@bettermemory/core` is MIT and already self-hosted (Postgres + pgvector) — no change; add a "no pgvector" fallback using Postgres FTS if the extension is unavailable.
- **Redis**: make optional — fall back to Postgres for rate limiting and bot locks if `REDIS_URL` is unset (Pi-friendly memory footprint).

Acceptance: install with no Composio account, sign in, chat, one MCP tool call works, memory persists.

### Phase 5 — Docs, licensing, packaging (0.5 day)

- `docs/self-hosting.md` (Pi + VPS + Docker-free systemd path; also a `docker-compose.yml` for people who prefer it).
- `docs/architecture.md`: replace the Vercel diagram with "app + Postgres + Redis + worker + timer + tunnel".
- `LICENSE` audit script (`scripts/license-audit.mjs`): every dependency's license must be permissive (MIT/Apache/ISC/BSD); any copyleft or proprietary-service dependency is an issue.
- `NOTICE`/credits: upstream ComposioHQ/botstack (MIT) — keep attribution.
- Release as `botstack-selfhost` v0.1.0 with a changelog that lists every removed Vercel coupling.

## Issue list (one issue per unit of work, created on the fork)

1. Replace `@vercel/queue` with a Postgres-backed queue (#1)
2. Replace `@vercel/schedules` with a systemd timer + internal-secret endpoint (#2)
3. Drop `vercel.json` and the `VERCEL_*` env vars (#3)
4. Swap `VercelProvider` for a provider-agnostic Composio client (#4)
5. Support direct model providers (remove AI Gateway requirement) (#5)
6. Add systemd deploy units + `scripts/install-local.sh` (#6)
7. Add an `mcp-only` integrations mode (Composio optional) (#7)
8. Make Redis optional (Postgres fallback for rate limits and locks) (#8)
9. Self-hosting docs + license audit script (#9)

Each issue body lives in `docs/issues/`.

## Upstream strategy (why this stays a fork and not a rewrite)

- Keep upstream `main` as the base; every Phase 1-3 change is a small, reviewable PR that upstream can accept (de-Vercel is upstream-friendly: it removes vendor lock-in without changing product behaviour).
- Long-term goal: upstream merges Phase 1-3 → this fork keeps only Phase 4 (tiering) + Pi packaging.
- Weekly `gh repo sync upstream` + `git rebase upstream/main`; re-run CI before pushing.

## Risks

- **Queue semantics**: `@vercel/queue` gives at-least-once + retries; the Postgres queue must preserve idempotency (unique `idempotency_key`) and retry semantics. Test with the existing routine/trigger tests.
- **Streaming + Postgres**: `resumable-stream` uses Redis — Phase 4's Postgres fallback must keep the same API or the resumable-stream dependency stays required.
- **Pgvector**: `prisma/migrations/0001_init` creates the `vector` extension; a missing extension breaks memory search. Install `postgresql-17-pgvector` or provide the FTS fallback.
- **Long turns**: `maxDuration = 300` disappears; self-hosted long turns are fine, but the bot lock TTL must outlast the turn.
- **Tunnels**: webhooks (Slack/Telegram/Photon) and auth callbacks need a stable public HTTPS URL — cloudflared is the cheap answer; a VPS + domain is the stable one.

## Definition of done

- [ ] `grep -rn "@vercel/" src package.json` → empty
- [ ] `grep -rn "VERCEL" src` → empty
- [ ] No Vercel account, no Composio account, no Gateway key needed for the core experience (web chat + memory + routines + MCP tools)
- [ ] `scripts/install-local.sh` on a clean Debian/aarch64 box yields a running app
- [ ] `pnpm check` (lint, format, typecheck, test, knip) green
- [ ] Docs + license audit published
