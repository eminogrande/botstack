# Add an `mcp-only` integrations mode (Composio optional)

**Phase:** 4 (no third-party services) · **Estimate:** 1-2 days · **Labels:** de-vercel, phase-4, feature

## Context

Composio is the largest external dependency left: it provides the app catalogue, OAuth, triggers and hosted tool execution. A 100% open-source install should be able to run with **no Composio account**, using only the user's own MCP servers.

## Current code

- `src/server/composio/*` — toolkit/connection/trigger logic
- `src/server/composio/custom-mcp-servers.ts` — already registers the owner's own remote MCP servers
- `src/server/clients/composio.ts` — single client construction point

## Proposed change

1. Introduce `INTEGRATIONS_MODE=mcp-only|composio` (default `composio` for upstream parity, `mcp-only` in the self-host preset).
2. Extract a small `Integrations` interface (`listTools(ownerId)`, `listConnections(ownerId)`, `registerTrigger(...)`) implemented by `ComposioIntegrations` (today's code) and `McpIntegrations` (own MCP servers only).
3. `mcp-only` mode must support: MCP tool calls in chat, connection list UI, no Composio API calls at all (verify with a network block test).
4. Keep the Photon channel optional as today; add a plain Telegram Bot API channel as the fully-OSS alternative to Photon.

## Acceptance criteria

- [ ] With no Composio API key set, sign-in + chat + an MCP tool call + memory all work
- [ ] No request to composio.dev is made in `mcp-only` mode (test)
- [ ] `composio` mode behaviour is unchanged (existing tests green)
