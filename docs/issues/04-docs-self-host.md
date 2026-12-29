# docs: self-host section in README

**Wave 1 · Files you own:** `README.md`

## Goal

Someone landing on the fork can run it in under 10 minutes without reading the source.

## Steps

1. Add a `## Self-host` section after the intro: prerequisites (Docker + Docker Compose, arm64 or x86) and the four commands: `cp deploy/.env.example deploy/.env`, fill it, `docker compose -f deploy/docker-compose.yml up -d --build`, open `http://localhost:3000`.
2. One table: required env vars vs optional (Composio key, AI Gateway key, Photon vars).
3. One line on what is not included (tools need a Composio key; iMessage/Telegram need Photon).
4. Keep the upstream `## Develop` section untouched.

## Check

```
grep -n "Self-host" README.md
```
