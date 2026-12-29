# Self-hosting docs + dependency license audit script

**Phase:** 5 (docs & licensing) · **Estimate:** 0.5 day · **Labels:** docs, phase-5

## Context

The fork's promise is "100% open source and self-hostable". That promise needs a check, not a claim.

## Proposed change

1. `docs/self-hosting.md` — Raspberry Pi 5 and VPS walkthrough, systemd path, Docker-free by default, plus an optional `docker-compose.yml`.
2. `docs/architecture.md` — replace the Vercel diagram with app + Postgres + Redis + worker + timer + tunnel.
3. `scripts/license-audit.mjs` — reads `package.json` + `pnpm-lock.yaml`, resolves each dependency's license from the registry, and fails on copyleft or unknown licenses; prints a table.
4. `NOTICE` — upstream attribution (ComposioHQ/botstack, MIT) and third-party credits.
5. `CHANGELOG.md` for `botstack-selfhost` v0.1.0 listing every removed Vercel coupling.

## Acceptance criteria

- [ ] `node scripts/license-audit.mjs` exits 0 and its table is committed to the docs
- [ ] A Pi walkthrough is followed end-to-end by someone who has not seen the repo before
