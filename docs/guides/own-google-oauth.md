# Own your Gmail and Calendar connections (n8n + your own Google OAuth app)

What you own: one Google Cloud project, one OAuth client, one n8n instance. n8n stores each person's tokens and refreshes them. No Composio account, no vendor in the middle.

What Composio saves you: it owns all of this (pre-registered, verified OAuth apps, per-user connection state, multi-tenant token storage). With n8n you do the one-time Google Cloud setup yourself, and the people you add only click "Sign in with Google".

Time: about 15 minutes the first time.

## 1. Google Cloud project (once)

1. <https://console.cloud.google.com/> -> create a project (or pick one).
2. **APIs & Services -> Library**: enable **Gmail API** and **Google Calendar API**.
3. **APIs & Services -> OAuth consent screen**: user type **External**, fill app name + your email, save.
4. Still on the consent screen: **Test users -> Add users** -> add the Gmail address of every person who will connect. Testing mode allows up to 100 test users and needs no Google verification. Do not publish the app unless you want Google's review.
5. **APIs & Services -> Credentials -> Create credentials -> OAuth client ID -> Web application**.
6. In n8n (below) the credential dialog shows an **OAuth Redirect URL**. Paste that exact URL into Google's **Authorized redirect URIs**. For this Pi it is usually `http://100.92.13.67:5678/rest/oauth2-credential/callback` (host and port must match what the browser uses).
7. Create the client, copy the **Client ID** and **Client Secret**.

## 2. n8n credentials (per person who connects)

Open n8n: <http://100.92.13.67:5678> (started with `sudo docker compose -f deploy/docker-compose.yml --profile tools up -d n8n`).

1. **Credentials -> + -> Gmail OAuth2 API**. Paste the Client ID and Client Secret. The dialog shows an **OAuth Redirect URL**; it must match the one you pasted into Google (step 1.6).
2. Click **Sign in with Google**, pick the account, allow. The scopes are preset by n8n (`gmail.modify`, `gmail.compose` and friends).
3. Repeat with **Google Calendar OAuth2 API** (same Client ID and Secret; preset scopes `calendar` and `calendar.events`).

If you prefer a single credential, the generic **Google OAuth2 API** type also works: paste the same Client ID/Secret and the space-separated scopes
`https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar`.

n8n keeps and refreshes the tokens. Each person with their own mailbox gets their own n8n user and runs these two sign-ins once with their own Google account (community edition credentials are private to the n8n user that created them).

## 3. One n8n workflow that exposes the tools over MCP

1. New workflow -> add an **MCP Server Trigger** node.
2. Authentication: **Header Auth**. Set the header name (for example `x-n8n-auth`) and a long random value (for example `openssl rand -hex 32`).
3. Attach the nodes you want the bot to be able to call, for example **Gmail -> Send a message** and **Google Calendar -> Get many events**. Each becomes one tool with its own parameters.
4. **Publish / activate** the workflow (the production MCP URL only exists while the workflow is active).
5. Copy the **Production URL** from the trigger node, for example `http://n8n:5678/mcp/<path>` (from the app container) or `http://100.92.13.67:5678/mcp/<path>`.

## 4. botstack env

In `deploy/.env`:

```
N8N_MCP_URL="http://n8n:5678/mcp/<path>"
N8N_MCP_AUTH_HEADER="<header-name>: <value>"
```

Then `sudo docker compose -f deploy/docker-compose.yml up -d app`. Tools are listed from n8n at chat time; restarting n8n or editing the workflow is picked up on the next cache refresh (about a minute).

## 5. Check it

Open the web chat and ask: _"What's on my calendar tomorrow?"_ or _"Email me a test message."_ The bot calls the n8n tool, n8n calls Google with the connected account's token.

## Limits to know

- **Google Testing mode** caps you at 100 test users and tokens expire after 7 days for external testing apps; a public app needs Google's OAuth verification. That review is what Composio's price buys.
- **Connection UI lives in n8n**, not in botstack's Settings. The MCP trigger exposes tools, not "is Gmail connected". A "connected apps" panel in botstack would be a later step.
- **One shared MCP endpoint** means one trusted group (you, or family). Per-person isolation needs one n8n user per person and a per-person endpoint.
- **Do not bundle n8n in a botstack image**; pointing at the official `n8nio/n8n` image, as `deploy/docker-compose.yml` does, is fine.
- **Slack** works the same way: create your own Slack app in <https://api.slack.com/apps>, install it to the workspace, put the bot token into an n8n Slack credential.
