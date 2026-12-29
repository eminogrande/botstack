# Botstack vs Hermes, Grok Bot, Muse

Facts pulled from GitHub/READMEs on 2026-12-29. Stars are point-in-time and volatile.

## Snapshot

|               | **Botstack** (ComposioHQ/botstack)                                | **Hermes Agent** (NousResearch/hermes-agent)                                        | **Grok Bot** (xAI/SpaceXAI + Cursor, beta 2026-08-11)        | **Muse** (Meta) / Muse4AI (community)                                   |
| ------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| What it is    | Multi-user web app: every person who signs in gets their own bots | Self-hosted personal agent runtime (CLI/TUI/desktop/mobile)                         | Always-on AI teammate with its own persistent cloud computer | Meta's personal AI employees; Muse4AI is an open-source desktop wrapper |
| License       | MIT                                                               | MIT                                                                                 | Closed source (product); community list CC0                  | Meta product closed source; Muse4AI MIT                                 |
| Stars         | 334 (repo created 2026-12-22)                                     | 277,052                                                                             | n/a (product)                                                | Muse4AI: 2,926                                                          |
| Self-host     | **Only after this fork's work** — today it deploys to Vercel      | Yes, first-class ("run it on your laptop or a server", $5 VPS or cluster)           | No (hosted cloud computer)                                   | No (Meta cloud; Muse4AI is a local desktop client)                      |
| Multi-user    | Yes — accounts, per-user bots                                     | Single-user                                                                         | Single teammate per bot                                      | Per-Muse-account employees                                              |
| Channels      | Web, Slack, Telegram, iMessage                                    | Telegram, Discord, Slack, WhatsApp, Signal, CLI                                     | Its own chat surface + cloud computer                        | Meta surfaces                                                           |
| Tools         | 1,000+ apps via Composio (SaaS), plus custom MCP servers          | Terminal backends (local, Docker, SSH, Modal, Daytona, Vercel Sandbox), skills, MCP | Browser + files + terminal in its cloud computer             | MCP / REST / CLI briefing (Muse4AI)                                     |
| Memory        | Postgres + pgvector via BetterMemory (MIT)                        | Agent-curated memory, FTS5 session search, self-improving skills                    | Product-level (not documented as OSS)                        | Per-employee identity/memory/skills (Muse4AI)                           |
| Scheduling    | Routines (cron) + triggers (webhooks)                             | Built-in cron scheduler with per-platform delivery                                  | Product-level                                                | Product-level                                                           |
| Model freedom | AI Gateway (`provider/model`), Vercel-coupled today               | Any provider: Nous Portal, OpenRouter, OpenAI, own endpoint                         | Grok (proprietary)                                           | Meta models                                                             |
| Runs on a Pi  | Not today (Vercel-only deploy)                                    | Yes (server, $5 VPS)                                                                | No                                                           | No (desktop x64/arm64; Linux x64 experimental for Muse4AI)              |

## What each is actually good at

**Botstack** — the only one of the four that is a _multi-tenant, self-hostable, shareable_ product: real accounts, per-user bot identity, memory in your own Postgres, and a product surface (web UI) rather than a terminal. That is the gap Hermes/Grok Bot/Muse leave: they are single-operator tools; Botstack is a platform you deploy for a group of people. Its weakness is everything else: Vercel-only deployment, Composio/Vercel AI Gateway as required vendors, and a young codebase (334 stars, five open issues).

**Hermes** — the closest thing to a mature self-hosted agent runtime. It already proves the bits Botstack lacks: a first-class "run it on your own box" story, model freedom (own endpoint, OpenRouter, anything), skills that improve themselves, FTS5 session recall, a built-in cron scheduler, and subagent delegation. It is not a server product: one operator, terminal-first, no accounts, no per-user isolation, no web UI.

**Grok Bot** — different axis: the agent gets its _own cloud computer_ (browser, files, terminal) and keeps working after the laptop is closed. That is a genuinely useful idea Botstack does not have at all: Botstack bots run inside your server process with no persistent workspace of their own. The downside is everything is hosted, proprietary, and beta — and the community's own alternatives (suparagent, Codync) are positioned as BYO-agent on your own machine.

**Muse** — the "AI employees" framing: each bot is a named employee with its own identity, memory and skills, briefed by other agents over MCP/REST/CLI. Botstack already has per-bot identity and memory, but not the "brief an employee" ergonomics, and Muse itself is closed source; Muse4AI is the open-source part people can actually run (desktop app, MIT).

## Where this fork's plan lines up with the gaps

| Gap seen in the comparison                                | Fix in `PLAN.md`                                                                          |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Botstack can't be self-hosted at all (Vercel-only deploy) | Issues #2, #3, #5: Postgres queue + in-process background loops, Docker Compose stack     |
| Hermes runs anywhere but Botstack doesn't                 | Issue #3: one `docker compose up` on a Pi or VPS                                          |
| Botstack's model layer is Vercel AI Gateway               | Issue #6: any OpenAI-compatible endpoint (Ollama, vLLM, OpenRouter), gateway optional     |
| Composio as a hard vendor                                 | Issue #7: app boots with no Composio key, tools empty (direct MCP tools later, if needed) |
| Grok Bot's persistent per-bot computer                    | Out of scope — a new feature, not de-Vercel work                                          |
| Muse's "brief an employee" ergonomics                     | Out of scope — same reason                                                                |
| Every one of the four is single-operator                  | Botstack stays the multi-user one — that is its moat, keep it                             |

## Honest assessment

- If the goal is _one personal agent that gets better over time on your own machine_, Hermes already wins today and Botstack should not chase it.
- If the goal is _a hosted product for a team/company where each person has their own bots, memory, and integrations_, Botstack is the only open option, and de-Verceling it is the single highest-value change it can make.
- The comparison's practical takeaway for this fork: **de-Vercel + provider freedom (issues #1-#6) are non-negotiable for credibility; booting with zero vendor accounts (#7) is the differentiator nobody else has** — a fully open-source, multi-user, vendor-free bot platform. Hermes/Grok Bot/Muse all keep at least one proprietary cloud in the loop; a Botstack that runs with Postgres + Redis + your own model endpoint does not.
