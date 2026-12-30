# Existing open-source app-tool backends for botstack

Research worker with no prior knowledge, 2026-12-30. Sources were fetched with `gh api` and `curl`; repository statistics are point-in-time.

## Answer

No maintained open-source project does botstack end-to-end on n8n. n8n-based results are small recipes or workflow-ops tools, not chat products. The closest Composio-shaped candidate is **`oomol-lab/open-connector`**: one API, 988 provider directories, SDK/MCP/HTTP, Docker Compose, SQLite or Postgres.

Like n8n, self-hosted open-connector is **bring-your-own OAuth**: free, but each provider needs an OAuth app registered by the operator. Recommendation: keep Composio optional now; add one MCP adapter only when no-account app tools are actually requested. Point that adapter at open-connector first; n8n and Activepieces can use the same client.

## Candidates

| Project                                  | License                                                                                               | State              | Self-host cost                             | App connections free?             | Fit                                           |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------ | --------------------------------- | --------------------------------------------- |
| **oomol-lab/open-connector** 6,469 stars | Apache-2.0 plus no hosted-resale clause; embedding in a product whose value lies elsewhere is allowed | active, 2026-12-30 | one `connector` container, SQLite/Postgres | yes, BYO OAuth                    | **best tool layer**; SDK, MCP at `/mcp`, HTTP |
| n8n 216,005 stars                        | Sustainable Use, not OSI open source; `.ee` is paid                                                   | active             | one n8n container, optional DB             | yes, BYO OAuth                    | tool backend via MCP Server Trigger           |
| Activepieces 26,380 stars                | MIT community core, separate EE                                                                       | active             | app + worker + Postgres + Redis            | yes, BYO OAuth                    | tool backend via MCP pieces                   |
| LangBot 27,957 stars                     | Apache-2.0                                                                                            | active             | one app                                    | plugins                           | a different chat product, not a layer         |
| LibreChat 48,751 stars                   | MIT                                                                                                   | active             | five services                              | MCP per app                       | chat UI; possible MCP-client reference        |
| AnythingLLM 69,786 stars                 | MIT                                                                                                   | active             | one container                              | MCP per app                       | RAG chat, not a tool layer                    |
| Dify 163,964 stars                       | Apache-2.0                                                                                            | active             | **nine default services**                  | plugins, BYO OAuth                | heavy agent/workflow builder, wrong shape     |
| Open WebUI 162,491 stars                 | BSD-3 plus branding clause                                                                            | active             | two containers                             | tools via OpenAPI/MCP             | chat UI; branding clause affects forks        |
| LobeHub 87,014 stars                     | Apache-2.0 plus derivative-work commercial clause                                                     | active             | free self-host                             | plugins                           | rejected on license                           |
| ACI.dev 4,948 stars                      | Apache-2.0                                                                                            | **archived**       | Python/Node + Postgres                     | yes                               | rejected: archived                            |
| Flowise 55,633 stars                     | Apache-2.0 core plus commercial EE                                                                    | **archived**       | free self-host                             | per-tool credentials              | rejected: archived                            |
| ToolHive / mcp-context-forge             | Apache-2.0                                                                                            | active             | free                                       | **no apps included**              | MCP infrastructure, not a tool source         |
| Composio 31,824 stars                    | MIT SDK, hosted service                                                                               | active             | cloud free tier; self-host is Enterprise   | managed OAuth is the paid service | current optional backend                      |

## Top three

1. **open-connector via MCP**: one small MCP-client provider in botstack plus a `connector` service in `deploy/`; not 988 integrations. Young project, so pin a version. License permits embedding in botstack but not reselling it as a connector service.
2. **n8n via MCP Server Trigger**: same MCP client, plus one n8n workflow per tool. More workflow authoring and maintenance; Sustainable Use License.
3. **Activepieces via MCP pieces**: same MCP client; smaller app coverage and separate EE features.

One MCP client covers all three. That is the only abstraction the research earns.

## The gap no free self-hosted option closes

No option matches Composio's "one API, many apps, OAuth handled for you" for free. Every self-hosted option pushes OAuth app registration onto the operator:

- open-connector README: "OAuth providers require OAuth client credentials from apps you register with those providers."
- n8n docs: "Managed OAuth2 ... It isn't available on self-hosted."
- Dify Gmail plugin: "Configure the plugin with your Client ID and your Client Secret."

The gap is pre-registered OAuth apps, not an app catalogue.

## Decision

**Decided (shipped):** the n8n path from "Top three" item 2, not open-connector. The owner runs n8n with their own Google OAuth app; Composio stays optional.

1. Do not adopt another project and do not replace botstack. Unchanged.
2. Keep Composio optional as shipped. Unchanged.
3. **Built:** one MCP client for n8n's MCP Server Trigger, `src/server/agent/n8n-tools.ts` (`decb7d4`, hardened in `59e67b2`), env `N8N_MCP_URL` + `N8N_MCP_AUTH_HEADER`; optional `n8n` compose service under profile `tools` (`01a11c3`); `docs/guides/own-google-oauth.md` (`c45e1d9`).
4. **Not built:** the open-connector adapter and the generic "one MCP client covers all three" provider. The shipped client is a single-endpoint n8n adapter, not a provider abstraction; no provider registry was added.

Why n8n over open-connector: the owner wanted n8n's editor and Gmail/Calendar nodes with credentials managed in n8n, not a second project to learn. open-connector remains the fallback if n8n's Sustainable Use License or per-tool workflow authoring becomes a problem; reaching it would mean widening the adapter to a second endpoint, roughly half a day.

## Open questions (still unanswered)

- **Multi-tenant credential isolation.** One `N8N_MCP_URL` per botstack deployment; per-person isolation needs one n8n user per person and a per-person endpoint. No mapping exists in botstack.
- **Google OAuth verification for public apps.** The operator's Google app is unverified (Testing mode, 100 test users, 7-day tokens). A public app needs Google's review.

## Proof

Repository state:
`gh api repos/<owner>/<repo>` and `gh api repos/<repo>/commits?per_page=1` returned the stars, licenses, dates and archived flags in the table. Notable output: `oomol-lab/open-connector | 6469 | 2026-12-30 | archived=false`; `aipotheosis-labs/aci | archived=true`; `FlowiseAI/Flowise | archived=true`; `n8n-io/n8n | NOASSERTION`; `langgenius/dify | Apache-2.0`; `LibreChat-AI/LibreChat | MIT`.

Licenses:
`curl -sL https://raw.githubusercontent.com/<repo>/HEAD/LICENSE[.md|.txt]`.
open-connector: "may not provide OpenConnector ... as a hosted or managed service whose primary value is OpenConnector's functionality" and "Embedding OpenConnector in a product whose primary value lies elsewhere ... is not a hosted connector service." Releases through v1.9.4 were unmodified Apache-2.0.
Open WebUI: rebranding requires no more than 50 end users or an enterprise license. LobeHub: commercial license required to develop and distribute a derivative work.

Provider counts:
`gh api repos/oomol-lab/open-connector/contents/src/providers --jq '[.[]|select(.type=="dir")]|length'` -> **988**, including gmail, googlecalendar, googledrive, github, notion and slack. Activepieces `packages/pieces/community` -> **751** directories; its README says 280+ are available as MCP.

Stack weight:
`curl -sL .../docker-compose.y*ml | grep -E '^  [a-z-]+:$'` -> Dify api/worker/web/redis/sandbox/plugin_daemon/ssrf_proxy/nginx/weaviate; LibreChat api/admin-panel/mongodb/meilisearch/vectordb; open-connector connector plus a data volume.

Unverified: Activepieces compose layout; open-connector's README claim of 1800+ providers versus 988 directories; per-provider environment variables beyond OAuth client id/secret.

## Reasoning

Searching for "n8n chat agent" found recipes and workflow tooling, not a product-scale base worth adopting. LangBot is product-scale but replaces botstack rather than supplying a layer. Pivoting to "open source Composio" found open-connector and archived ACI. Chat UIs were rejected for shape and, in two cases, license clauses. Dify was rejected for nine-service weight. Composio's SDK is MIT; the lock-in is the hosted catalogue and managed OAuth. A thin MCP provider is therefore the single useful integration and serves open-connector, n8n and Activepieces without a provider registry.
