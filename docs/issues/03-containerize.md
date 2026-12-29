# containerize: Dockerfile + compose for app, Postgres (pgvector), Redis

**Wave 1 · Files you own:** `deploy/**`, `next.config.js`, `.dockerignore`

## Goal

`docker compose -f deploy/docker-compose.yml up -d --build` runs the whole product on one machine, arm64 included.

## Steps

1. `next.config.js`: add `output: "standalone"` to the config object.
2. `deploy/Dockerfile`: multi-stage on `node:26-alpine` (arm64 ok), pnpm via corepack, `pnpm install --frozen-lockfile`, `pnpm --filter open-bot-avatar build`, `prisma generate`, `pnpm build`; runtime stage copies `.next/standalone`, `.next/static`, `public`. `EXPOSE 3000`, `CMD ["node", "server.js"]`.
3. `deploy/docker-compose.yml` (build context `..`):
   - `app`: build the Dockerfile, `env_file: .env`, `3000:3000`, `depends_on` healthy db + redis, `restart: unless-stopped`
   - `db`: `pgvector/pgvector:pg17`, named volume, healthcheck `pg_isready`
   - `redis`: `redis:7-alpine`, named volume, healthcheck `redis-cli ping`
   - one-shot `migrate` service (`prisma migrate deploy`) that `app` waits for
4. `deploy/.env.example`: the vars the stack needs, with container hostnames (`postgres` / `redis`).
5. `.dockerignore`: `node_modules`, `.next`, `.git`, `deploy/.env`.

## Check

```
docker compose -f deploy/docker-compose.yml config && docker compose -f deploy/docker-compose.yml build
```

If Docker is unavailable on your box, run `config` only and say so in the PR.
