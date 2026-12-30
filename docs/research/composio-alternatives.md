# Free alternatives to Composio

**Question:** must a self-hosted botstack pay for Composio, or is there a free path to app tools (Gmail, Slack apps, …)?

**Answer:** no, you do not have to pay. Composio itself has a free tier that covers personal use, and there are free self-hosted alternatives. The trade-off is not "free vs. paid" but "account + usage cap" vs. "self-hosted glue work".

All numbers below were fetched from the vendors' own pages on **2026-12-30** (curl, full page saved under `docs/research/proof/`). Re-run the fetch commands to re-check them.

## Proof: what the vendors say today

### Composio (the integration SDK botstack uses)

`https://composio.dev/pricing` →

> **Free $0** — For individuals and small teams getting started. No credit card required. Up to 3 members. **10,000 tool calls / month**. 2,000+ apps. $2 in credits, one time.

> Free plan: $2 in credits, one time. **App tool calls stop at 10,000 per month.** After credits run out, usage bills to your card at the rates above.

> Free lets you share up to 5 connections and 25 skills … Every plan lets you link up to 10 accounts per app.

**Reading:** $0 and no card for a personal bot; the ceiling is 10,000 tool calls per month, and going over bills the card. An account is required (signup at composio.dev).

### Pipedream

`https://pipedream.com/pricing` →

> **Free $0** — Free, no credit card required. Everything you need to build and test. 3,000+ connectors, 10,000+ prebuilt tools & triggers.

> **Production requires Startup**: 100 users included, then $2 per user, 10,000 usage credits included, then $0.012 per credit. Usage credits measure Connect API usage; each action, tool call through MCP, or deployed trigger consumes credits.

**Reading:** the free tier is development only. Real production traffic costs money.

### n8n

`https://n8n.io/pricing/` →

> Starter **20€/mo**: 2.5K workflow executions with unlimited steps … **Agents, MCP and AI nodes**, 1,600 Assistant credits/month, AI models without API keys (BYOK).

`https://github.com/n8n-io/n8n/blob/master/LICENSE.md` → Sustainable Use License: free for internal and commercial use of the community edition; the `.ee` files need a paid Enterprise license. GitHub reports the license as `NOASSERTION` (source-available, not OSI open source).

**Reading:** self-hosting the community edition is free forever, with MCP and AI nodes and 300+ integrations. But it is a workflow engine, not an agent tool SDK: botstack would need glue to turn n8n workflows into AI SDK tools.

### Activepieces

`https://www.activepieces.com/pricing` →

> **Free $0, free forever, no card.** 1,000 credits a month, unlimited flows, up to 5 users, MCPs and API access. … Self-hosting decides where Activepieces runs, not what it can do. Community Edition is the automation core on its own.

`https://github.com/activepieces/activepieces/blob/main/LICENSE` → community code under MIT-style terms, `packages/ee/` under its own license.

**Reading:** free forever, self-hostable, has MCP + an API. Same caveat as n8n: automation platform, not an agent tool SDK.

### MCP servers directly (no vendor in the middle)

`https://github.com/modelcontextprotocol/servers/blob/main/LICENSE` →

> The MCP project is undergoing a licensing transition from the MIT License to the Apache License, Version 2.0 ("Apache-2.0"). All new code and specification contributions to the project are licensed under Apache-2.0.

**Reading:** the reference MCP servers are free and open. Each app still needs its own OAuth flow and its own server, so the work moves into botstack instead of into a vendor.

## Comparison

| Option        | Money                              | Account needed  | Fits botstack's agent-tool SDK | Work for us                          |
| ------------- | ---------------------------------- | --------------- | ------------------------------ | ------------------------------------ |
| Composio Free | $0, 10k tool calls/mo, then billed | yes             | yes (it _is_ the SDK we use)   | none                                 |
| Pipedream     | $0 in dev, paid in production      | yes             | partly (MCP + Connect API)     | new adapter                          |
| n8n Community | free, self-hosted                  | no              | no (workflow engine)           | glue + adapter                       |
| Activepieces  | free, self-hosted                  | no              | no (automation platform)       | glue + adapter                       |
| MCP servers   | free (Apache-2.0)                  | per app (OAuth) | partly                         | per-app servers, OAuth, tool mapping |

## Decision

1. **Keep Composio optional, as the fork already does.** The app boots, chats, remembers and runs routines with no Composio key; only app tools need one. That is already shipped (issue #17/#20).
2. **Do not build a provider registry or an MCP-only mode now.** Both were cut from the plan for good reason (over-engineering, no user need yet). They are parked as issues, not built.
3. **If app tools are wanted for free:** a Composio free account (10,000 calls/month, no card) is the shortest path, because botstack already speaks that SDK. For a no-account story, the honest option is n8n or Activepieces self-hosted plus an adapter - a bigger change, so it waits for a decision, not for a round.

## Open questions (parked, not built)

- Which free path do we actually want if app tools matter? (Composio Free vs. self-hosted n8n/Activepieces vs. MCP servers)
- MCP provider -> open-connector (`/mcp`), BYO OAuth; n8n and Activepieces are reachable with the same client.
- Do we want a `/connect` health check that tells the user "app tools need a Composio key" instead of failing silently? (small finding, parked)
