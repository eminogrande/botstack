# Can n8n replace Composio as botstack's app-tool layer?

Research worker, 2026-12-30. Every claim below carries the command that proves it. Unverified cells are marked.

## Answer

**Yes, with one condition: botstack stops owning "app connections" and starts owning "n8n credentials".** Each user (or the operator, if single-tenant) creates their own Google/Slack OAuth apps and pastes the client id/secret into n8n. Nobody does OAuth for the user - that is the trade.

The cheapest honest path is the **n8n MCP Server Trigger** consumed by an AI SDK MCP client: ~40 lines in botstack, 0 lines in n8n.

## The three integration paths, cheapest first

### Path A - Webhook as tool (~30-50 lines in botstack)

One `tool()` per n8n workflow; each workflow ends with a Webhook trigger plus a "Respond to Webhook" node.

```ts
tool({
  description: "Send a Gmail message",
  inputSchema: z.object({ to: z.string() }),
  execute: async (args) => {
    const r = await fetch(`${N8N_URL}/webhook/gmail-send`, {
      method: "POST",
      headers: { "x-n8n-token": N8N_HOOK_TOKEN },
      body: JSON.stringify(args),
    });
    return r.json(); // must be the output of Respond to Webhook
  },
});
```

Limits: webhook payload max 16 MiB (`N8N_PAYLOAD_SIZE_MAX`); auth Basic/Header/JWT/n8n OAuth2/None; `EXECUTIONS_TIMEOUT` default `-1`.
Can go wrong: binary data is not JSON, a misplaced "Respond to Webhook" turns into an HTTP error, and every new workflow needs a code change in botstack.

### Path B - MCP Server Trigger + AI SDK MCP client (~40 lines, recommended)

In n8n: drop an **MCP Server Trigger** node, attach tool nodes (Gmail, Slack, Calendar). In botstack: point the AI SDK toolset at that URL (`experimental_createMCPClient`, `ai@7.1.5` is already a dependency).

Facts from `packages/@n8n/nodes-langchain/nodes/mcp/McpTrigger/McpTrigger.node.ts`: versions `[1, 1.1, 2, 2.1]`; supports SSE **and** streamable HTTP; auth `none | bearerAuth | headerAuth | n8nOAuth2`; **no `.ee` in the path**, so it is community edition.
Can go wrong: no stdio transport; the test URL only exists while "Listen for test event" is on (publish the workflow for the production URL); auth defaults to `none` - use `headerAuth`.

### Path C - Custom adapter, n8n REST API -> AI SDK tools (~150-250 lines)

Poll `GET /rest/workflows?active=true`, convert each workflow into a `tool()`.
Can go wrong: `/rest/*` is **not a public, versioned API** and changes between minors; n8n's public API (`/api/v1`) is workflow CRUD, not "list tools"; per-user n8n credentials would live in Postgres.

## Licensing: what we may and may not ship

From `LICENSE.md` and `LICENSE_EE.md` (fetched verbatim):

| Scenario                                              | Allowed?                            | Quote                                                                                                                    |
| ----------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Self-host for personal / internal use                 | **Yes**                             | "You may use or modify the software only for your own internal business purposes or for non-commercial or personal use." |
| Redistribute n8n inside our own image                 | **Only free and non-commercial**    | "You may distribute the software or provide it to others only if you do so free of charge for non-commercial purposes."  |
| Sell a hosted product bundling n8n                    | **No** (needs a commercial license) | same sentence, "non-sublicensable, non-transferable"                                                                     |
| Reference `docker pull n8nio/n8n` in our compose file | **Yes** - we distribute nothing     | -                                                                                                                        |
| Use any `.ee.` file in production                     | **No**, paid Enterprise license     | "you must hold a valid n8n Enterprise License"                                                                           |

What is `.ee` today (GitHub tree API, 214 EE paths): `packages/cli` 110, `packages/@n8n/*` 62, `frontend` 37, `packages/nodes-base` 5 (**only the Evaluation nodes**). **Zero `.ee` files in `@n8n/nodes-langchain`** - Agent, MCP Trigger and MCP Client Tool are community edition.

Community edition excludes: custom variables, environments, external secrets, external binary storage, log streaming, multi-main, team projects, SSO, sharing, Git version control. None of that is needed for a tool layer.

**Bottom line:** botstack may point users at the official image. If botstack ever ships a paid hosted tier that bundles n8n, that needs an n8n commercial license.

## Pi 5 cost (16 GB, aarch64)

| Item                                   | Value                                         | Proof                                                          |
| -------------------------------------- | --------------------------------------------- | -------------------------------------------------------------- |
| `n8nio/n8n:latest` (3.7.6, 2026-12-24) | **arm64 + amd64** in one OCI index            | `docker manifest inspect` -> `"architecture": "arm64"`         |
| compressed size                        | **312.3 MB** (arm64)                          | Docker Hub API + registry manifest, 15 layers `tar+gzip`       |
| uncompressed size                      | measured on the Pi below                      | `docker images` after the pull                                 |
| runtime                                | Node 26.15.1, alpine musl                     | image config `Env`                                             |
| install path                           | **Docker only** since n8n 3.0                 | docs: "From n8n 3.0, n8n no longer supports npm installations" |
| Redis                                  | not needed (queue mode optional)              | docs: "This section applies only if you enable queue mode"     |
| Postgres                               | can share botstack's `pgvector/pgvector:pg17` | `deploy/docker-compose.yml`                                    |

### Measured on the Pi (Raspberry Pi 5, 16 GB, aarch64, 2026-12-30)

```
$ sudo docker pull n8nio/n8n:latest
$ sudo docker images n8nio/n8n --format "{{.Size}}"
1.86GB                       # on disk (312.3 MB compressed)
$ sudo docker run -d --name n8n-probe -p 5678:5678 n8nio/n8n:latest
$ curl -s -o /dev/null -w "%{http_code}" http://localhost:5678/healthz
200                          # boots and serves on arm64
$ sudo docker exec n8n-probe sh -c 'sum VmRSS over /proc/*/status'
total RSS: 520 MB            # idle, n8n + task-runner
$ sudo docker inspect -s --format '{{.SizeRw}}' n8n-probe
60928000                     # 61 MB writable layer (logs, insights)
```

Free disk on the Pi after the pull: 79 GB free of 116 GB. The image was kept, the probe container removed.

## Who does OAuth? The real cost

| App                     | Self-hosted n8n requirement                                                                                                                                                                                                                            | Upstream price                                                                                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail / Google Calendar | **the user creates their own Google Cloud OAuth2 app** (client id + secret, enable the API, consent screen). Docs: "Managed OAuth2 isn't available for self-hosted n8n users". Service accounts work for Calendar; Gmail needs domain-wide delegation. | **Free.** Google quota page: "Standard Tier: Enabled by default at no cost for all new and existing Cloud projects" and "Usage on this tier never produces charges on a Google Cloud bill". Calendar: 5,000 requests/day/project. |
| Slack                   | **the user creates their own Slack app** and installs it to the workspace (workspace admin required), then pastes the bot user OAuth token into n8n.                                                                                                   | **Free**; rate limits per workspace (Tier 1 >= 1/min ... Tier 3 >= 50/min).                                                                                                                                                       |

Multi-tenant note: with the community edition "only the instance owner and the user who creates them can access workflows and credentials", so multi-tenant botstack needs one n8n user per botstack user - or a single-tenant deployment. **That is the design decision, not the license.**

## Alternatives rejected

| Option                | License                                                            | arm64        | Gmail/Slack/Calendar                                   | OAuth handled | Verdict                                                                                         |
| --------------------- | ------------------------------------------------------------------ | ------------ | ------------------------------------------------------ | ------------- | ----------------------------------------------------------------------------------------------- |
| n8n CE                | Sustainable Use                                                    | yes          | yes (built-in nodes)                                   | **no**        | **pick** - MCP trigger is a first-class non-EE path                                             |
| Activepieces CE       | MIT core, `packages/ee` enterprise                                 | yes (531 MB) | yes                                                    | no            | rejected - heavier runtime, S3 requirement                                                      |
| MCP reference servers | MIT -> Apache-2.0                                                  | n/a          | the archived Google servers were removed from the repo | no            | rejected - no maintained Gmail/Slack server to point at                                         |
| Composio free tier    | SDK MIT, service SaaS                                              | n/a          | 2,000+ apps                                            | **yes**       | rejected on principle: the owner refuses a proprietary dependency, even at 10k free calls/month |
| Self-host Composio    | the credential backend is not published as a self-hostable product | -            | -                                                      | -             | not investigated                                                                                |

## Decision

**Decided and shipped:** Path B (MCP Server Trigger + MCP client) with the operator's own Google OAuth app, exactly as recommended above. Composio stays optional; the n8n tools are listed next to it.

What was built:

- `01a11c3` `n8n` service in `deploy/docker-compose.yml` under profile `tools`, official image, SQLite in the `n8ndata` volume.
- `decb7d4` botstack-side adapter `src/server/agent/n8n-tools.ts`: env `N8N_MCP_URL` + `N8N_MCP_AUTH_HEADER` (optional), tools discovered at chat time.
- `59e67b2` hardening: timeouts, single-flight token/session refresh, old sessions closed, strict auth-header parsing.
- `c45e1d9` `docs/guides/own-google-oauth.md`: the five Google Cloud steps plus n8n's Gmail OAuth2 / Google Calendar OAuth2 credentials and the MCP trigger workflow.

One deviation from Path B as written: the client is `@modelcontextprotocol/sdk` 1.32.3, not `experimental_createMCPClient` from `ai`. The adapter is larger than the ~40-line estimate (tests included), because of the `59e67b2` hardening.

Do **not** (still true):

- Do not publish a botstack image that bundles n8n's code.
- Do not build Path C (`/rest/*` is not stable).
- Do not plan multi-tenant on one n8n instance before deciding the credential model.
- Do not expect OAuth in one click; the guide makes that explicit.

## Try it: n8n in the compose file

```
cp deploy/.env.example deploy/.env
sudo docker compose -f deploy/docker-compose.yml --profile tools up -d n8n
# open http://<host>:5678
```

The service uses the official `n8nio/n8n:latest` image and SQLite in the `n8ndata` volume. Botstack calls it through `src/server/agent/n8n-tools.ts` once `N8N_MCP_URL` is set; see `docs/guides/own-google-oauth.md`.

## Open questions (still unanswered)

- **Multi-tenant credential isolation.** One `N8N_MCP_URL` means one trusted group. Per-person isolation needs one n8n user per person and a per-person endpoint; botstack has no mapping for that yet.
- **Google OAuth verification for public apps.** The operator's Google app is in Testing mode (100 test users, 7-day token expiry). A public app needs Google's verification review; nothing in botstack helps with that.

## Making "connect Gmail and Calendar" one click for people

1. **The operator registers ONE Google Cloud OAuth app** (not one per user): enable Gmail API + Calendar API, consent screen "External / Testing", add people's email addresses as test users (up to 100, no Google verification), create an OAuth 2.0 Client ID (Web, redirect `http://<n8n-host>:5678/rest/oauth2-credential/callback`).
2. In n8n: Credentials -> Gmail OAuth2 -> paste client id + secret once -> Sign in with Google -> Allow. The same for Google Calendar.
3. **Each person then only clicks "Sign in with Google"** in n8n to connect their own mailbox. n8n stores and refreshes the token.

Limits to be honest about:

- 100 test users cap while the Google app is unverified; going public needs Google's OAuth verification (that review is what Composio's price pays for).
- n8n community credentials are private to the n8n user that created them (no sharing/team projects in CE). One shared n8n account is the simple path for one person or family; real multi-tenant needs one n8n user per person and per-user MCP endpoints.

### What Composio does better

|                        | Composio                                                          | n8n self-hosted                                   | open-connector self-hosted                       |
| ---------------------- | ----------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ |
| OAuth app registration | **done for you** (2000+ pre-verified apps)                        | you register each provider once                   | you register each provider once                  |
| End-user connect       | one click, Composio holds the token                               | one Google sign-in once the operator's app exists | same                                             |
| Tool catalogue         | 2000+ apps, typed actions + triggers                              | 400+ node types, one workflow per tool            | 988 provider dirs, MCP/HTTP                      |
| Multi-tenant isolation | built in (per end-user accounts, connection state, refresh, logs) | per n8n user, no sharing in CE                    | per-instance                                     |
| Price                  | $0 up to 10k calls/month, proprietary SaaS                        | free, self-hosted, Sustainable Use License        | free, self-hosted, Apache-2.0 + no hosted-resale |

Composio's real product is **managed OAuth + a hosted multi-tenant tool backend**. Everything else - a catalogue, tool calling, credentials storage - n8n/open-connector also give you, for free, once you register the OAuth apps yourself.
