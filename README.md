<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png" />
    <img src=".github/assets/banner-light.png" alt="Botstack" width="100%" />
  </picture>
</p>

Botstack is an open-source app for running your own AI bots. Each person who signs in creates bots that chat
on the web, Slack, Telegram and iMessage, use thousands of apps through [Composio](https://composio.dev), and
remember across conversations. Run it on your own machine with Docker, or deploy it to a Vercel account with one
command.

## Get started (self-host, Docker)

Runs on your own machine with Docker. arm64 or x86, Docker and Docker Compose installed. No hosting account needed.

1. `cp deploy/.env.example deploy/.env`
2. Edit `deploy/.env` and fill in the values below.
3. `docker compose -f deploy/docker-compose.yml up -d --build`
4. Open <http://localhost:3000>

The first build takes about 10 minutes; later starts take seconds.

| Variable                                                       | Required                | What it is                                                                                                                           |
| -------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                                 | yes                     | Postgres with pgvector. Compose starts one for you.                                                                                  |
| `REDIS_URL`                                                    | yes                     | Redis. Compose starts one for you.                                                                                                   |
| `BETTER_AUTH_SECRET`                                           | yes                     | Session signing secret, 32+ characters (`openssl rand -base64 32`).                                                                  |
| `BETTER_AUTH_URL`                                              | yes                     | Public URL of the app, `http://localhost:3000` locally.                                                                              |
| `AI_BASE_URL`                                                  | yes, or the gateway key | Any OpenAI-compatible model endpoint. `AI_API_KEY` only if that endpoint checks keys; Ollama and other local servers run without it. |
| `AI_GATEWAY_API_KEY`                                           | optional                | Vercel AI Gateway key, if you would rather use that.                                                                                 |
| `BOTSTACK_DEFAULT_MODEL`                                       | optional                | The model to call. With the gateway: `provider/model`. With a custom endpoint: the endpoint's own name, e.g. `llama3`.               |
| `COMPOSIO_API_KEY`                                             | optional                | For app tools and connections. Chat, memory and routines work without it.                                                            |
| `PHOTON_PROJECT_ID`, `PHOTON_API_KEY`, `PHOTON_WEBHOOK_SECRET` | optional                | For iMessage and Telegram.                                                                                                           |

App tools need a Composio key (`COMPOSIO_API_KEY`) or the optional n8n service below; iMessage and Telegram need a Photon account.

Optional app-tool layer: `docker compose -f deploy/docker-compose.yml --profile tools up -d n8n` starts n8n on <http://localhost:5678> (official image, SQLite volume). Self-hosted n8n needs your own Google/Slack OAuth app; see `docs/research/n8n-as-app-layer.md`.

## Optional: hosted on Vercel (npx create-botstack)

Needs a Vercel account. The Docker path above does not.

```bash
npx create-botstack
```

The CLI asks a few questions (name, model, channels), then creates a private GitHub repository, a Vercel
project with Postgres and Redis, and deploys. Run it again in the same folder to continue or to add a
channel.

You need:

- Node.js 26.15 or later, and the [GitHub CLI](https://cli.github.com)
- A [Vercel](https://vercel.com) account
- A [Composio](https://composio.dev) API key
- A [Photon](https://photon.codes) account, for iMessage or Telegram

## Channels

| Channel  | Through                                     |
| -------- | ------------------------------------------- |
| Web      | Built in                                    |
| Slack    | Composio's Slack bot, nothing to install    |
| Telegram | Photon, with a bot you make in Telegram     |
| iMessage | Photon, each person adds their phone number |

## Develop

```bash
pnpm install
cp .env.example .env   # fill in the values
./start-database.sh
pnpm db:migrate
pnpm dev
```

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) is the contributors guide. Report security issues privately as
[SECURITY.md](SECURITY.md) describes.

## License

[MIT](LICENSE). Includes [open-bot-avatar](packages/open-bot-avatar) by Dominik Scholz (MIT) and started from
[create-t3-app](https://github.com/t3-oss/create-t3-app) (MIT).
