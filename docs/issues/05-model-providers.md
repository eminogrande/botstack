# Support direct model providers (remove the AI Gateway requirement)

**Phase:** 3 (provider freedom) · **Estimate:** 0.5 day · **Labels:** de-vercel, phase-3, feature

## Context

Model calls go through `createGateway()` from the `ai` package, which expects a Vercel AI Gateway key. Off Vercel this forces an AI Gateway account — a third-party service in the "self-hosted" install.

## Current code

- `src/server/agent/agent-deps.ts` — `createGateway(env.AI_GATEWAY_API_KEY ? { apiKey: … } : {})`, `model: gateway(env.BOTSTACK_DEFAULT_MODEL)`
- `src/env.js` — `AI_GATEWAY_API_KEY` required unless `VERCEL_OIDC_TOKEN`/`VERCEL` is set
- `.env.example` — `BOTSTACK_DEFAULT_MODEL="anthropic/claude-opus-5.5"`

## Proposed change

1. New `src/server/agent/model-provider.ts` with a registry driven by `BOTSTACK_MODEL_PROVIDER`:
   - `gateway` (current behaviour), `anthropic`, `openai`, `openrouter`, `ollama`, `custom` (any OpenAI-compatible `baseURL`).
2. `AI_GATEWAY_API_KEY` becomes required only for provider `gateway`.
3. `BOTSTACK_DEFAULT_MODEL` semantics documented per provider; keep `provider/model` form.
4. Docs: provider matrix (cost, privacy, self-hostability) + example env files.

## Acceptance criteria

- [ ] A full chat turn completes with `BOTSTACK_MODEL_PROVIDER=ollama` and no Vercel/Gateway credentials
- [ ] `pnpm test` green (mock the provider registry)
- [ ] `docs/self-hosting.md` documents every provider option
