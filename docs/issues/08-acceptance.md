# acceptance: compose up on the Pi + smoke test

**Wave 3 (after #11-#17) · Files you own:** `scripts/smoke-test.sh`

## Goal

Prove the fork is self-hostable end to end, and fail loudly if it is not.

## Steps

1. `scripts/smoke-test.sh` (bash, `set -euo pipefail`, non-zero exit on any failure):
   - `docker compose -f deploy/docker-compose.yml ps` shows app/db/redis healthy
   - `curl -fsS http://localhost:3000` returns 200
   - `grep -rn "@vercel/" src package.json` finds nothing
   - `test ! -f vercel.json`
   - queue round trip: insert a `queued` `routine-runs` row with `docker compose exec db psql`, wait up to 30 s, assert it becomes `done`
2. Run it on the Pi and paste the output in the PR.
3. Any failure gets fixed in the issue that owns the broken area, not here.

## Check

```
bash scripts/smoke-test.sh
```
