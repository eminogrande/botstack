# Add systemd deploy units + `scripts/install-local.sh`

**Phase:** 2 (install path) · **Estimate:** 0.5 day · **Labels:** de-vercel, phase-2, feature

## Context

Upstream only offers `npx create-botstack` (Vercel provisioning). Self-hosters need a documented, scriptable install on a plain Debian box or Raspberry Pi.

## Proposed change

1. `deploy/systemd/botstack.service` (Next server via `pnpm start`, `Restart=always`), `botstack-worker.service` (standalone queue worker), `botstack-tick.service` + `.timer`.
2. `deploy/nginx/botstack.conf` and `deploy/cloudflared/botstack.yml` for a public HTTPS URL (webhooks + auth callbacks need one).
3. `scripts/install-local.sh`: checks node/pnpm/postgres(+pgvector)/redis, creates the DB and role, writes `.env` from `.env.example` with generated secrets, runs `pnpm install && pnpm db:migrate && pnpm build`, installs and enables the units.
4. `scripts/smoke-test.sh`: app reachable, `/api/health` 200, one chat turn, one routine, one trigger.

## Acceptance criteria

- [ ] Fresh Debian 13 (aarch64) → one command → app on `localhost:3000`, no Vercel env vars set
- [ ] Systemd units start on boot and survive a crash
- [ ] `scripts/smoke-test.sh` prints PASS for every check
