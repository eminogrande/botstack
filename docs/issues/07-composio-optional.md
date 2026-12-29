# composio: boot with no Composio key (empty tool set)

**Wave 2 (needs #11) · Files you own:** `src/server/clients/composio.ts` (+ a test next to it)

## Goal

A vendor-free install (no Composio account) boots and chats; tools are simply empty.

## Steps

1. In `composioClient()`, when `env.COMPOSIO_API_KEY` is absent, return a stub with the surface the app uses (`create(userId, config)` → `{ tools: async () => ({}) }`) instead of constructing a `Composio` client.
2. Keep the cached-client behaviour and the existing provider for the keyed path.
3. Test: no key → tools is `{}`; key present → real client constructed (mock `@composio/core`).
4. Do not touch other Composio call sites; list in the PR any route that still assumes a key.

## Check

```
pnpm vitest run src/server/clients && pnpm typecheck
```
