# Swap `VercelProvider` for a provider-agnostic Composio client

**Phase:** 1 (de-Vercel) · **Estimate:** 0.5 day · **Labels:** de-vercel, phase-1

## Context

The Composio client is constructed with `new VercelProvider()` from `@composio/vercel`, coupling the integration layer to a Vercel deploy.

## Current code

- `src/server/clients/composio.ts` — `new Composio({ apiKey: env.COMPOSIO_API_KEY, provider: new VercelProvider() })`
- `package.json` — `"@composio/vercel": "0.14.0"`

## Proposed change

1. Inspect `@composio/core@0.34.0` exports for the provider abstraction and pick the non-Vercel implementation (or drop the provider option if it is optional).
2. Construct the client with that provider; keep the existing `create(composioUserId(...), composioSessionConfig())` + `session.tools()` flow unchanged.
3. Remove `@composio/vercel` from `package.json`.

## Acceptance criteria

- [ ] `grep -rn "@composio/vercel" src package.json` → empty
- [ ] Tool calls work against a Composio test account
- [ ] `src/server/clients/composio.ts` has a comment explaining how to plug in another provider (for the Phase 4 `mcp-only` mode)
