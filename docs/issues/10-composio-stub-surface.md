# composio: the keyless stub must cover the whole client surface

**Wave 3 (follow-up to #17) · Files you own:** `src/server/clients/composio.ts` (+ its test)

## Problem

Issue #17 made the app boot without a Composio key, but the stub only covers `create().tools()`. Every other
member of the client surface the app uses still crashes with a TypeError when the key is missing:

- `connectedAccounts.list / delete / update / link`
- `tools.execute` (Slack replies, channel messages)
- `triggers.create / delete / verifyWebhook` (Slack triggers, Composio webhooks)
- toolkit lookups (`toolkits`, `connect-app.ts`, `list-catalog.ts`, `custom-mcp-servers.ts`)

Call sites (do not edit them, this issue only changes the client):
`src/server/composio/{connect-app,toolkit-lookup,custom-mcp-servers,list-catalog,manage-account,owned-accounts}.ts`,
`src/modules/channels/slack/_utils/{send-slack-reply,read-slack-identity,newest-slack-connection,drop-slack-trigger}.ts`,
`src/modules/channels/slack/{start-slack-connection,finish-slack-connection,remove-slack-connection}.ts`,
`src/server/channels/read-composio-webhook.ts`, `src/server/bots/remove-bot.ts`.

## Steps

1. Extend the keyless stub so every member above exists and behaves sensibly:
   - list/read paths return empty results (match the shape the callers destructure — read them),
   - delete/update/link are no-ops,
   - paths that need Composio to actually work (`tools.execute`, toolkit lookups, `triggers.verifyWebhook`)
     throw one clear error, e.g. "Composio is not configured. Set COMPOSIO_API_KEY to enable tools.",
   - `triggers.verifyWebhook` must reject the webhook (it cannot be verified without Composio) — never return true.
2. Keep the keyed path exactly as it is today (cached real client with `VercelProvider`).
3. Tests: no key → every stub member behaves as above; key present → the real client is built.

## Check

```
pnpm vitest run src/server/clients && pnpm exec tsc --noEmit && echo OK
```
