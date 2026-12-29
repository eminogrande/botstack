# syntax=docker/dockerfile:1
#
# Build: Node 26 on Debian bookworm (glibc, arm64 available). Alpine/musl is avoided
# because the Prisma engines need OpenSSL.
#
# Runtime image layout:
#   /app/node_modules         the whole pnpm tree from the builder (symlinks included)
#   /app/standalone           the Next standalone output (server.js + traced deps)
#   /app/prisma               schema + migrations, for `prisma migrate deploy`
#   /app/src/generated/prisma the generated Prisma client
#   /app/packages/...         built workspace packages (open-bot-avatar)
#
FROM node:26-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Corepack is gone in Node 26, so pnpm comes from npm.
RUN npm i -g pnpm@12.29.0

# Build-time-only placeholders. next.config.js imports src/env.js, which validates every
# variable during `next build` (and refuses SKIP_ENV_VALIDATION in the production build).
# The runtime image does not inherit these: it gets the real values from compose.
ENV DATABASE_URL=postgres://postgres:password@db:5432/botstack \
    REDIS_URL=redis://redis:6379 \
    BETTER_AUTH_SECRET=build-time-placeholder-secret-at-least-32-chars \
    BETTER_AUTH_URL=http://localhost:3000 \
    COMPOSIO_API_KEY=build-time-placeholder \
    AI_GATEWAY_API_KEY=build-time-placeholder \
    AI_BASE_URL=https://api.openai.com/v1 \
    AI_API_KEY=build-time-placeholder \
    COMPOSIO_SLACK_AUTH_CONFIG_ID=ac_placeholder \
    COMPOSIO_WEBHOOK_SECRET=composio_webhook_secret_placeholder \
    PHOTON_PROJECT_ID=pho_prj_placeholder \
    PHOTON_API_KEY=pho_key_placeholder \
    PHOTON_WEBHOOK_SECRET=whsec_placeholder \
    PHOTON_TELEGRAM_BOT_USERNAME=my_bot

# The workspace manifests, the lockfile and the Prisma schema come first: `--frozen-lockfile`
# checks the workspace packages, and the root `postinstall` runs `prisma generate`, which
# reads the schema, the migrations path and the config file.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma.config.ts ./
COPY prisma ./prisma
COPY packages/open-bot-avatar ./packages/open-bot-avatar
COPY cli/package.json ./cli/package.json
RUN pnpm install --frozen-lockfile

COPY . .

# No `prisma migrate deploy` here: there is no database to migrate during a build.
# The runtime applies the migrations before it starts serving.
RUN pnpm --filter open-bot-avatar build \
 && pnpm exec prisma generate \
 && pnpm exec next build


FROM node:26-bookworm-slim AS runtime

WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# No pnpm in the runtime image: the Prisma CLI is called straight from the copied node_modules.
# (pnpm would otherwise reinstall the whole tree before running a script, because the runtime
# tree does not match the workspace manifests.)
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# The whole pnpm tree, symlinks and all: the workspace link points into /app/packages.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src/generated/prisma ./src/generated/prisma
COPY --from=builder /app/packages/open-bot-avatar/dist ./packages/open-bot-avatar/dist
COPY --from=builder /app/packages/open-bot-avatar/package.json ./packages/open-bot-avatar/package.json

# The Next standalone output. Its static assets belong next to it.
COPY --from=builder /app/.next/standalone ./standalone
COPY --from=builder /app/.next/static ./standalone/.next/static

EXPOSE 3000

# Apply the migrations, then serve.
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && cd standalone && exec node server.js"]
